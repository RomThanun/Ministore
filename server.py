"""
Tubstore Backend Server (Static Assets + Direct Bakong Open API MD5 Verification)
---------------------------------------------------------------------------------
Serves d:\\MiniStore on port 8000 and verifies KHQR payments directly via NBC Bakong Open API:
  - POST /api/orders/create   -> generates Dynamic KHQR (exact product price, no cent offset) + 32-char MD5
  - POST /api/orders/verify   -> calls https://api-bakong.nbc.gov.kh/v1/check_transaction_by_md5
                                 and sends "NEW SALE ALERT" receipt PNG to Telegram Admin Chat ID
  - POST /api/config/telegram -> updates runtime bot_token / chat_id / bakong_token
  - GET  /api/debug/payments  -> live diagnostic view of orders, MD5 hashes, and Bakong token state
"""

import hashlib
import hmac
import html
import json
import os
import random
import re
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List, Optional, Tuple

import khqr_generator
import receipt_bot

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def _load_dotenv(env_path: str) -> None:
    """Load key=value pairs from local .env without overriding real environment variables."""
    if not os.path.isfile(env_path):
        return
    try:
        with open(env_path, "r", encoding="utf-8") as fh:
            for raw_line in fh:
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                k = k.strip()
                v = v.strip().strip('"').strip("'")
                if k and k not in os.environ:
                    os.environ[k] = v
    except OSError:
        pass


_load_dotenv(os.path.join(BASE_DIR, ".env"))

DB_PATH = os.environ.get("DB_PATH", "").strip() or os.path.join(BASE_DIR, "tubstore.db")
PORT = int(os.environ.get("PORT", "8000"))
EXCHANGE_RATE = 4100
ORDER_WINDOW_SECONDS = 30 * 60
CAMBODIA_TZ = timezone(timedelta(hours=7))
DEFAULT_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
DEFAULT_ADMIN_CHAT_ID = os.environ.get("TELEGRAM_ADMIN_CHAT_ID", "").strip()
DEFAULT_BAKONG_TOKEN = os.environ.get("BAKONG_API_TOKEN", "").strip()
DEFAULT_ADMIN_PIN = os.environ.get("ADMIN_PIN", "1234").strip() or "1234"
_QR_ENV_RAW = os.environ.get("QR_ENABLED", "").strip().lower()
if _QR_ENV_RAW in ("0", "false", "off", "no"):
    DEFAULT_QR_ENABLED = "0"
elif _QR_ENV_RAW in ("1", "true", "on", "yes"):
    DEFAULT_QR_ENABLED = "1"
else:
    # Safe fallback: if Bakong Open API token is not configured, keep QR closed by default
    DEFAULT_QR_ENABLED = "1" if DEFAULT_BAKONG_TOKEN else "0"
DEFAULT_ABA_PAY_LINK = os.environ.get(
    "ABA_PAY_LINK", "https://link.payway.com.kh/ABAPAYDy588735V"
).strip()
PUBLIC_BASE_URL = (
    os.environ.get("PUBLIC_BASE_URL", "").strip()
    or os.environ.get("RENDER_EXTERNAL_URL", "").strip()
).rstrip("/")
ALLOWED_ORIGIN = os.environ.get("ALLOWED_ORIGIN", "*").strip() or "*"
DEFAULT_EXT_API_URL = os.environ.get("EXT_API_URL", "").strip()
DEFAULT_EXT_API_KEY = os.environ.get("EXT_API_KEY", "").strip()
DEFAULT_EXT_API_AUTH = (os.environ.get("EXT_API_AUTH", "x-api-key").strip().lower() or "x-api-key")
try:
    DEFAULT_GLOBAL_PROFIT_USD = round(max(0.0, float(os.environ.get("GLOBAL_PROFIT_USD", "0.75") or "0.75")), 2)
except (ValueError, TypeError):
    DEFAULT_GLOBAL_PROFIT_USD = 0.75

DB_LOCK = threading.Lock()
_CONN: Optional[sqlite3.Connection] = None


def fmt_kh_ts(ts: Optional[int]) -> str:
    """Format a UTC unix timestamp into Cambodia local time (UTC+7)."""
    if not ts:
        return "-"
    return datetime.fromtimestamp(int(ts), tz=CAMBODIA_TZ).strftime("%Y-%m-%d %H:%M:%S UTC+7")


def log_event(message: str) -> None:
    """Print timestamped backend diagnostic event immediately to stdout."""
    now_str = datetime.now(CAMBODIA_TZ).strftime("%Y-%m-%d %H:%M:%S")
    print(f"[{now_str} UTC+7] {message}", flush=True)


def get_db() -> sqlite3.Connection:
    """Return a shared SQLite connection configured for threaded access."""
    global _CONN
    if _CONN is None:
        _CONN = sqlite3.connect(DB_PATH, check_same_thread=False, timeout=15.0)
        _CONN.row_factory = sqlite3.Row
        _CONN.execute("PRAGMA journal_mode=WAL;")
    return _CONN


def init_db() -> None:
    """Initialize SQLite schema and seed default Telegram + Bakong configuration."""
    with DB_LOCK:
        conn = get_db()
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS app_config (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS pending_orders (
                order_id TEXT PRIMARY KEY,
                base_amount_cents INTEGER NOT NULL,
                offset_cents INTEGER NOT NULL DEFAULT 0,
                payable_cents INTEGER NOT NULL,
                currency TEXT NOT NULL DEFAULT 'USD',
                customer_contact TEXT DEFAULT '',
                product_name TEXT DEFAULT '',
                verify_hash TEXT NOT NULL,
                khqr_usd TEXT DEFAULT '',
                khqr_khr TEXT DEFAULT '',
                md5_usd TEXT DEFAULT '',
                md5_khr TEXT DEFAULT '',
                status TEXT NOT NULL DEFAULT 'PENDING',
                matched_trx_id TEXT DEFAULT '',
                bakong_data TEXT DEFAULT '',
                created_at INTEGER NOT NULL,
                expires_at INTEGER NOT NULL,
                paid_at INTEGER
            );

            CREATE INDEX IF NOT EXISTS idx_pending_status_exp
                ON pending_orders(status, expires_at);

            CREATE TABLE IF NOT EXISTS telegram_users (
                username_lower TEXT PRIMARY KEY,
                chat_id TEXT NOT NULL,
                first_name TEXT DEFAULT '',
                updated_at INTEGER NOT NULL
            );
            """
        )

        # Safe column migration for existing databases
        cols = {
            r["name"]
            for r in conn.execute("PRAGMA table_info(pending_orders)").fetchall()
        }
        if "bakong_data" not in cols:
            conn.execute(
                "ALTER TABLE pending_orders ADD COLUMN bakong_data TEXT DEFAULT ''"
            )
        if "buyer_tg_id" not in cols:
            conn.execute(
                "ALTER TABLE pending_orders ADD COLUMN buyer_tg_id TEXT DEFAULT ''"
            )
        if "qr_file_id" not in cols:
            conn.execute(
                "ALTER TABLE pending_orders ADD COLUMN qr_file_id TEXT DEFAULT ''"
            )

        defaults = {
            "bot_token": DEFAULT_BOT_TOKEN,
            "chat_id": DEFAULT_ADMIN_CHAT_ID,
            "bakong_token": DEFAULT_BAKONG_TOKEN,
            "qr_enabled": DEFAULT_QR_ENABLED,
            "last_cb_update_id": "0",
            "aba_pay_link": DEFAULT_ABA_PAY_LINK,
            "admin_pin": DEFAULT_ADMIN_PIN,
            "ext_api_url": DEFAULT_EXT_API_URL,
            "ext_api_key": DEFAULT_EXT_API_KEY,
            "ext_api_auth": DEFAULT_EXT_API_AUTH,
            "global_profit_usd": f"{DEFAULT_GLOBAL_PROFIT_USD:.2f}",
        }
        for k, v in defaults.items():
            conn.execute(
                "INSERT OR IGNORE INTO app_config (key, value) VALUES (?, ?)",
                (k, v),
            )
        if DEFAULT_EXT_API_URL:
            conn.execute(
                "UPDATE app_config SET value = ? WHERE key = 'ext_api_url' AND TRIM(value) = ''",
                (DEFAULT_EXT_API_URL,),
            )
        if DEFAULT_EXT_API_KEY:
            conn.execute(
                "UPDATE app_config SET value = ? WHERE key = 'ext_api_key' AND TRIM(value) = ''",
                (DEFAULT_EXT_API_KEY,),
            )
        # Migrate legacy store_admin_pin into admin_pin if previously customized
        legacy_pin_row = conn.execute(
            "SELECT value FROM app_config WHERE key = 'store_admin_pin'"
        ).fetchone()
        if legacy_pin_row and str(legacy_pin_row["value"] or "").strip():
            conn.execute(
                "UPDATE app_config SET value = ? WHERE key = 'admin_pin' AND value = ?",
                (str(legacy_pin_row["value"]).strip(), DEFAULT_ADMIN_PIN),
            )
        # Seed empty DB config entries from environment when available
        if DEFAULT_BOT_TOKEN:
            conn.execute(
                "UPDATE app_config SET value = ? WHERE key = 'bot_token' AND TRIM(value) = ''",
                (DEFAULT_BOT_TOKEN,),
            )
        if DEFAULT_ADMIN_CHAT_ID:
            conn.execute(
                "UPDATE app_config SET value = ? WHERE key = 'chat_id' AND TRIM(value) = ''",
                (DEFAULT_ADMIN_CHAT_ID,),
            )
        if DEFAULT_BAKONG_TOKEN:
            conn.execute(
                "UPDATE app_config SET value = ? WHERE key = 'bakong_token' AND TRIM(value) = ''",
                (DEFAULT_BAKONG_TOKEN,),
            )
        conn.commit()


def get_config(key: str, default: str = "") -> str:
    """Read a config value from app_config."""
    with DB_LOCK:
        row = get_db().execute(
            "SELECT value FROM app_config WHERE key = ?", (key,)
        ).fetchone()
        return row["value"] if row else default


def set_config(key: str, value: str) -> None:
    """Upsert a config value into app_config."""
    with DB_LOCK:
        conn = get_db()
        conn.execute(
            "INSERT INTO app_config (key, value) VALUES (?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, str(value)),
        )
        conn.commit()


def is_qr_enabled() -> bool:
    """Return True when KHQR / Bakong automatic payment mode is enabled."""
    return get_config("qr_enabled", DEFAULT_QR_ENABLED) != "0"


def extract_khqr_account_name(khqr_str: str) -> str:
    """Extract Tag 59 merchant/account holder name from a KHQR TLV string."""
    s = str(khqr_str or "").strip()
    idx = 0
    while idx + 4 <= len(s):
        tag = s[idx : idx + 2]
        len_str = s[idx + 2 : idx + 4]
        if not len_str.isdigit():
            break
        length = int(len_str)
        val = s[idx + 4 : idx + 4 + length]
        if tag == "59" and val.strip():
            return val.strip()
        idx += 4 + length
    return "THANUN ROM"


def handle_create_order(payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Create a pending KHQR order at the exact product price (no cent offset),
    generate Dynamic KHQR strings with Tag 62-01 Bill Number, and store lowercase MD5 hashes.
    """
    if not is_qr_enabled():
        raise ValueError("KHQR is closed (Catalog Mode). Please order directly via Admin @RomThanun.")

    base_amount = float(payload.get("base_amount") or payload.get("amount") or 0)
    if base_amount <= 0:
        raise ValueError("Invalid base_amount")

    currency = str(payload.get("currency") or "USD").upper()
    customer_contact = str(payload.get("customer_contact") or "").strip()
    product_name = str(payload.get("product_name") or "Digital Plan").strip()
    base_khqr = str(payload.get("base_khqr") or "").strip()
    if not base_khqr.startswith("000201"):
        base_khqr = khqr_generator.BASE_STATIC_KHQR

    order_id = str(payload.get("order_id") or "").strip()
    if not order_id:
        order_id = f"ORD-{random.randint(100000, 999999)}"

    now_ts = int(time.time())
    expires_at = now_ts + ORDER_WINDOW_SECONDS

    # Customer pays exact product price (no cent offset)
    base_cents = max(1, int(round(base_amount * 100)))
    offset_cents = 0
    payable_cents = base_cents
    payable_amount = round(payable_cents / 100.0, 2)
    payable_khr = int(round(payable_amount * EXCHANGE_RATE))

    khqr_usd = khqr_generator.generate_dynamic_khqr(
        payable_amount, currency="USD", base_qr=base_khqr, bill_number=order_id
    )
    khqr_khr = khqr_generator.generate_dynamic_khqr(
        payable_khr, currency="KHR", base_qr=base_khqr, bill_number=order_id
    )
    md5_usd = khqr_generator.get_khqr_md5(khqr_usd)
    md5_khr = khqr_generator.get_khqr_md5(khqr_khr)
    try:
        khqr_usd_img = khqr_generator.render_khqr_string_to_base64(khqr_usd)
        khqr_khr_img = khqr_generator.render_khqr_string_to_base64(khqr_khr)
    except Exception as exc:
        log_event(f"[KHQR IMG WARN] order={order_id} err={exc}")
        khqr_usd_img = ""
        khqr_khr_img = ""

    verify_hash = (
        "SEC-"
        + hashlib.md5(
            f"{order_id}|{customer_contact}|{payable_amount:.2f}".encode("utf-8")
        )
        .hexdigest()[:8]
        .upper()
    )

    with DB_LOCK:
        conn = get_db()
        conn.execute(
            "UPDATE pending_orders SET status = 'EXPIRED' "
            "WHERE status = 'PENDING' AND expires_at <= ?",
            (now_ts,),
        )
        conn.execute(
            """
            INSERT OR REPLACE INTO pending_orders (
                order_id, base_amount_cents, offset_cents, payable_cents,
                currency, customer_contact, product_name, verify_hash,
                khqr_usd, khqr_khr, md5_usd, md5_khr,
                status, created_at, expires_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)
            """,
            (
                order_id,
                base_cents,
                offset_cents,
                payable_cents,
                currency,
                customer_contact,
                product_name,
                verify_hash,
                khqr_usd,
                khqr_khr,
                md5_usd,
                md5_khr,
                now_ts,
                expires_at,
            ),
        )
        conn.commit()

    log_event(
        f"[ORDER CREATED] order={order_id} amount=${payable_amount:.2f} "
        f"md5_usd={md5_usd} md5_khr={md5_khr}"
    )

    return {
        "ok": True,
        "order_id": order_id,
        "base_amount": payable_amount,
        "offset_cents": 0,
        "payable_amount": payable_amount,
        "payable_cents": payable_cents,
        "payable_khr": payable_khr,
        "khqr_usd": khqr_usd,
        "khqr_khr": khqr_khr,
        "khqr_usd_img": khqr_usd_img,
        "khqr_khr_img": khqr_khr_img,
        "md5": md5_usd,
        "md5_usd": md5_usd,
        "md5_khr": md5_khr,
        "verify_hash": verify_hash,
        "expires_at": expires_at,
        "to_account": f"{extract_khqr_account_name(base_khqr)} (ABA Bank)",
    }


def _extract_bakong_fields(
    tx: Dict[str, Any], order_row: Dict[str, Any]
) -> Dict[str, Any]:
    """Normalize sender, Trx ID, currency, and formatted timestamp from Bakong response data."""
    sender_name = str(
        tx.get("senderName")
        or tx.get("fromAccountId")
        or order_row.get("customer_contact")
        or "Bakong Customer"
    ).strip()
    trx_id = str(
        tx.get("externalRef")
        or (str(tx.get("hash") or "")[:16].upper())
        or order_row["order_id"]
    ).strip()
    ts_ms = tx.get("acknowledgedDateMs") or tx.get("createdDateMs")
    if ts_ms:
        try:
            dt = datetime.fromtimestamp(float(ts_ms) / 1000.0, tz=CAMBODIA_TZ)
            tx_time_str = dt.strftime("%d/%m/%Y, %H:%M:%S")
        except Exception:
            tx_time_str = datetime.now(CAMBODIA_TZ).strftime("%d/%m/%Y, %H:%M:%S")
    else:
        tx_time_str = datetime.now(CAMBODIA_TZ).strftime("%d/%m/%Y, %H:%M:%S")

    paid_currency = str(tx.get("currency") or order_row.get("currency") or "USD").upper()
    return {
        "sender_name": sender_name,
        "trx_id": trx_id,
        "tx_time_str": tx_time_str,
        "paid_currency": paid_currency,
    }


def handle_verify_order(payload: Dict[str, Any]) -> tuple[int, Dict[str, Any]]:
    """
    Directly query NBC Bakong Open API (`check_transaction_by_md5`) using the order's
    stored 32-char lowercase MD5 hash. Marks PAID atomically & sends Telegram receipt PNG.
    """
    if not is_qr_enabled():
        return 400, {
            "ok": False,
            "paid": False,
            "qr_closed": True,
            "error": "KHQR is closed (Catalog Mode). Bakong API verification is disabled.",
        }

    order_id = str(payload.get("order_id") or "").strip()
    if not order_id:
        return 400, {"ok": False, "paid": False, "error": "Missing order_id"}

    incoming_contact = str(payload.get("customer_contact") or "").strip()
    active_currency = str(payload.get("currency") or "USD").upper()
    source = str(payload.get("source") or "Web Browser").strip()
    client_bot_token = str(payload.get("bot_token") or "").strip()
    client_chat_id = str(payload.get("chat_id") or "").strip()
    client_bakong_token = str(payload.get("bakong_token") or "").strip()

    now_ts = int(time.time())
    with DB_LOCK:
        row = get_db().execute(
            "SELECT * FROM pending_orders WHERE order_id = ?", (order_id,)
        ).fetchone()

    if not row:
        return 404, {
            "ok": False,
            "paid": False,
            "error": "❌ រកមិនឃើញលេខបញ្ជាទិញនេះក្នុងប្រព័ន្ធទេ! សូមបង្កើត KHQR ថ្មីម្តងទៀត។",
        }

    order_row = dict(row)
    payable_amount = order_row["payable_cents"] / 100.0
    payable_khr = int(round(payable_amount * EXCHANGE_RATE))

    if order_row["status"] == "PAID":
        saved_tx: Dict[str, Any] = {}
        try:
            saved_tx = json.loads(order_row.get("bakong_data") or "{}")
        except Exception:
            saved_tx = {}
        fields = _extract_bakong_fields(saved_tx, order_row)
        return 200, {
            "ok": True,
            "paid": True,
            "already_confirmed": True,
            "order_id": order_id,
            "payable_amount": payable_amount,
            "sender_name": fields["sender_name"],
            "trx_id": order_row["matched_trx_id"] or fields["trx_id"],
            "tx_time_str": fields["tx_time_str"],
            "verify_hash": order_row["verify_hash"],
            "md5": order_row["md5_usd"],
            "bakong_data": saved_tx,
            "telegram_sent": True,
        }

    if now_ts > int(order_row["expires_at"]):
        with DB_LOCK:
            conn = get_db()
            conn.execute(
                "UPDATE pending_orders SET status = 'EXPIRED' WHERE order_id = ?",
                (order_id,),
            )
            conn.commit()
        return 400, {
            "ok": False,
            "paid": False,
            "expired": True,
            "error": "⏰ កូដ KHQR នេះបានផុតកំណត់ (30 នាទី)! សូមបង្កើតការបញ្ជាទិញថ្មី។",
        }

    bakong_token = client_bakong_token or get_config("bakong_token", "").strip()
    if not bakong_token:
        return 400, {
            "ok": False,
            "paid": False,
            "config_missing": True,
            "error": (
                "⚠️ មិនទាន់បានកំណត់ Bakong Open API Token ទេ! "
                "សូមបញ្ចូល Token ក្នុង Admin Panel → Alert Config ជាមុនសិន។"
            ),
        }

    # Check active currency MD5 first, then fallback to alternate currency MD5
    checks = [
        ("KHR", order_row.get("md5_khr", ""), payable_khr),
        ("USD", order_row.get("md5_usd", ""), payable_amount),
    ]
    if active_currency != "KHR":
        checks.reverse()

    matched_check: Optional[Dict[str, Any]] = None
    last_check: Dict[str, Any] = {}
    used_md5 = checks[0][1]

    for curr, md5_val, exp_amt in checks:
        if not md5_val:
            continue
        res = khqr_generator.check_bakong_payment_by_md5(
            khqr_md5=md5_val,
            bakong_token=bakong_token,
            expected_amount=exp_amt,
            expected_currency=curr,
        )
        last_check = res
        used_md5 = md5_val
        if res.get("auth_error"):
            log_event(f"[BAKONG AUTH ERR] order={order_id} http={res.get('http_status')} reason={res.get('reason')}")
            return 401, {
                "ok": False,
                "paid": False,
                "auth_error": True,
                "error": (
                    "❌ Bakong Open API Token មិនត្រឹមត្រូវ ឬផុតកំណត់! "
                    "សូមបញ្ចូល Token ថ្មីក្នុង Admin Panel → Alert Config។"
                ),
            }
        if res.get("paid") and res.get("data"):
            matched_check = res
            break

    if not matched_check:
        log_event(
            f"[BAKONG CHECK] order={order_id} amount=${payable_amount:.2f} "
            f"md5={used_md5} unpaid reason={last_check.get('reason')}"
        )
        return 402, {
            "ok": False,
            "paid": False,
            "payable_amount": payable_amount,
            "md5": used_md5,
            "reason": last_check.get("reason", ""),
            "error": (
                f"❌ មិនទាន់រកឃើញប្រតិបត្តិការបង់ប្រាក់ចំនួន ${payable_amount:.2f} នៅឡើយទេ! "
                f"សូមស្កេន QR បង់ប្រាក់ជាមុនសិន។"
            ),
        }

    tx = matched_check["data"]
    fields = _extract_bakong_fields(tx, order_row)
    final_contact = incoming_contact or order_row["customer_contact"] or fields["sender_name"]

    # Atomically claim PENDING -> PAID so concurrent 3s polling & manual click never send duplicate alerts
    just_claimed = False
    with DB_LOCK:
        conn = get_db()
        conn.execute("BEGIN IMMEDIATE")
        try:
            cur = conn.execute(
                """
                UPDATE pending_orders
                SET status = 'PAID', paid_at = ?, matched_trx_id = ?, customer_contact = ?, bakong_data = ?
                WHERE order_id = ? AND status = 'PENDING'
                """,
                (
                    now_ts,
                    fields["trx_id"],
                    final_contact,
                    json.dumps(tx, ensure_ascii=False),
                    order_id,
                ),
            )
            conn.commit()
            just_claimed = cur.rowcount == 1
        except Exception:
            conn.rollback()
            raise

    telegram_sent = True
    if just_claimed:
        bot_token = client_bot_token or get_config("bot_token", "").strip()
        chat_id = client_chat_id or get_config("chat_id", "").strip() or DEFAULT_ADMIN_CHAT_ID
        telegram_sent = False
        if bot_token and chat_id:
            try:
                tg_res = receipt_bot.send_telegram_receipt_alert(
                    bot_token=bot_token,
                    chat_id=chat_id,
                    order_id=order_id,
                    amount_usd=payable_amount,
                    currency=fields["paid_currency"],
                    customer_contact=final_contact,
                    product_name=order_row["product_name"] or "Digital Plan",
                    timestamp=fields["tx_time_str"],
                    source=source,
                    verify_hash=order_row["verify_hash"],
                    to_account=f"{extract_khqr_account_name(order_row.get('khqr_usd', ''))} (ABA Bank)",
                    trx_id=fields["trx_id"],
                    real_sender_name=fields["sender_name"],
                )
                telegram_sent = bool(tg_res and tg_res.get("ok"))
            except Exception as exc:
                log_event(f"[TG SEND ERR] order={order_id} err={exc}")
                telegram_sent = False

        log_event(
            f"[BAKONG PAID] order={order_id} amount=${payable_amount:.2f} "
            f"sender={fields['sender_name']!r} trx={fields['trx_id']} tg_sent={telegram_sent}"
        )

    return 200, {
        "ok": True,
        "paid": True,
        "order_id": order_id,
        "payable_amount": payable_amount,
        "sender_name": fields["sender_name"],
        "trx_id": fields["trx_id"],
        "tx_time_str": fields["tx_time_str"],
        "verify_hash": order_row["verify_hash"],
        "md5": used_md5,
        "bakong_data": tx,
        "telegram_sent": telegram_sent,
    }


def build_debug_snapshot() -> Dict[str, Any]:
    """Return Bakong Open API config status and recent pending/paid orders."""
    now_ts = int(time.time())
    bot_token = get_config("bot_token", "").strip()
    bakong_token = get_config("bakong_token", "").strip()
    masked_bot = (bot_token[:10] + "..." + bot_token[-6:]) if len(bot_token) > 16 else ""
    masked_bakong = (
        (bakong_token[:8] + "..." + bakong_token[-6:])
        if len(bakong_token) > 14
        else ("configured" if bakong_token else "")
    )

    with DB_LOCK:
        orders = [
            dict(r)
            for r in get_db().execute(
                "SELECT order_id, base_amount_cents, payable_cents, currency, customer_contact, "
                "product_name, md5_usd, md5_khr, status, matched_trx_id, created_at, expires_at, paid_at "
                "FROM pending_orders ORDER BY created_at DESC LIMIT 15"
            ).fetchall()
        ]

    for o in orders:
        o["payable_usd"] = round(o["payable_cents"] / 100.0, 2)
        o["created_at_kh"] = fmt_kh_ts(o["created_at"])
        o["expires_at_kh"] = fmt_kh_ts(o["expires_at"])
        o["expires_in_sec"] = max(0, int(o["expires_at"]) - now_ts)

    return {
        "ok": True,
        "verification_mode": "bakong_open_api_md5",
        "server_time_utc": datetime.fromtimestamp(now_ts, tz=timezone.utc).isoformat(),
        "server_time_cambodia": fmt_kh_ts(now_ts),
        "config": {
            "bot_token_masked": masked_bot,
            "chat_id": get_config("chat_id", DEFAULT_ADMIN_CHAT_ID),
            "bakong_token_configured": bool(bakong_token),
            "bakong_token_masked": masked_bakong,
        },
        "pending_orders": orders,
    }


_INLINE_CACHE: Optional[bool] = None
_INLINE_CACHE_TS: float = 0.0
_BOT_USERNAME_CACHE: Optional[str] = None


def bot_supports_inline() -> bool:
    """Check with a 30s TTL cache whether the Telegram bot has inline mode enabled (/setinline)."""
    global _INLINE_CACHE, _INLINE_CACHE_TS, _BOT_USERNAME_CACHE
    now = time.time()
    if _INLINE_CACHE is not None and (now - _INLINE_CACHE_TS) < 30.0:
        return _INLINE_CACHE
    bot_token = get_config("bot_token", "").strip()
    if not bot_token or ":" not in bot_token:
        return False
    try:
        req = urllib.request.Request(
            f"https://api.telegram.org/bot{bot_token}/getMe", method="GET"
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        if data.get("ok") and isinstance(data.get("result"), dict):
            _INLINE_CACHE = bool(data["result"].get("supports_inline_queries", False))
            uname = str(data["result"].get("username") or "").strip()
            if uname:
                _BOT_USERNAME_CACHE = uname
            _INLINE_CACHE_TS = now
            return _INLINE_CACHE
    except Exception:
        pass
    return bool(_INLINE_CACHE) if _INLINE_CACHE is not None else False


def get_bot_username() -> str:
    """Return the cached Telegram bot username from getMe, falling back to MiniStoreKH_bot."""
    if not _BOT_USERNAME_CACHE:
        bot_supports_inline()
    return _BOT_USERNAME_CACHE or "MiniStoreKH_bot"


def upsert_telegram_user(username: str, chat_id: str, first_name: str = "") -> None:
    """Record or update a Telegram @username -> private chat_id mapping."""
    uname = str(username or "").strip().lstrip("@").lower()
    cid = str(chat_id or "").strip()
    if not uname or not cid:
        return
    now_ts = int(time.time())
    with DB_LOCK:
        conn = get_db()
        conn.execute(
            """
            INSERT OR REPLACE INTO telegram_users (username_lower, chat_id, first_name, updated_at)
            VALUES (?, ?, ?, ?)
            """,
            (uname, cid, str(first_name or "").strip(), now_ts),
        )
        conn.commit()


def lookup_buyer_chat_id(customer_contact: str) -> str:
    """Look up a known numeric Telegram chat_id from customer_contact (@handle or numeric ID)."""
    raw = str(customer_contact or "").strip()
    if not raw:
        return ""
    if raw.isdigit():
        return raw
    token = raw.split()[0].lstrip("@").lower()
    if not token:
        return ""
    with DB_LOCK:
        row = get_db().execute(
            "SELECT chat_id FROM telegram_users WHERE username_lower = ?",
            (token,),
        ).fetchone()
    return str(row["chat_id"] or "") if row else ""


def _resolve_auto_pay_url(order_id: str, khqr_string: str) -> str:
    """
    Build an HTTPS Auto-Pay link compatible across all Cambodian banks:
    prefers universal NBC Bakong deep link first, falling back to PUBLIC_BASE_URL/pay-aba.
    """
    bakong_link = khqr_generator.generate_bakong_deeplink(khqr_string)
    if bakong_link:
        return bakong_link
    if PUBLIC_BASE_URL.startswith("https://"):
        return f"{PUBLIC_BASE_URL}/pay-aba?order_id={urllib.parse.quote(str(order_id), safe='')}"
    return ""


def handle_create_manual_order(payload: Dict[str, Any]) -> Dict[str, Any]:
    """
    Create an AWAITING_PAYMENT manual order (Catalog Mode / Close QR) and send Admin
    a clean text-only order notification — NEVER generating KHQR images, NEVER sending
    ABA PayWay links, and NEVER calling Bakong API.
    """
    base_amount = float(payload.get("base_amount") or payload.get("amount") or 0)
    if base_amount <= 0:
        raise ValueError("Invalid base_amount")

    buyer_name = str(payload.get("buyer_name") or "").strip()
    buyer_username = str(payload.get("buyer_username") or "").strip()
    buyer_tg_id = str(payload.get("buyer_tg_id") or "").strip()
    raw_contact = str(payload.get("customer_contact") or "").strip()
    if not buyer_username and raw_contact.startswith("@"):
        buyer_username = raw_contact.split()[0]
    if not buyer_name:
        buyer_name = raw_contact if (raw_contact and not raw_contact.startswith("@")) else "Web Guest"
    customer_contact = buyer_username or raw_contact or buyer_name

    product_name = str(payload.get("product_name") or "Digital Plan").strip()
    plan_name = str(payload.get("plan_name") or "").strip()
    order_note = str(payload.get("order_note") or "").strip()
    source = str(payload.get("source") or ("Telegram Mini App" if buyer_tg_id else "Web Browser")).strip()
    resolved_buyer_id = buyer_tg_id or lookup_buyer_chat_id(customer_contact)
    client_bot_token = str(payload.get("bot_token") or "").strip()
    client_chat_id = str(payload.get("chat_id") or "").strip()

    order_id = str(payload.get("order_id") or "").strip() or f"ORD-{random.randint(100000, 999999)}"
    now_ts = int(time.time())
    expires_at = now_ts + ORDER_WINDOW_SECONDS
    payable_cents = max(1, int(round(base_amount * 100)))
    payable_amount = round(payable_cents / 100.0, 2)
    payable_khr = int(round(payable_amount * EXCHANGE_RATE))
    verify_hash = (
        "SEC-"
        + hashlib.md5(
            f"{order_id}|{customer_contact}|{payable_amount:.2f}".encode("utf-8")
        )
        .hexdigest()[:8]
        .upper()
    )

    with DB_LOCK:
        conn = get_db()
        conn.execute(
            """
            INSERT OR REPLACE INTO pending_orders (
                order_id, base_amount_cents, offset_cents, payable_cents,
                currency, customer_contact, product_name, verify_hash,
                khqr_usd, khqr_khr, md5_usd, md5_khr,
                status, buyer_tg_id, created_at, expires_at
            ) VALUES (?, ?, 0, ?, 'USD', ?, ?, ?, '', '', '', '', 'AWAITING_PAYMENT', ?, ?, ?)
            """,
            (
                order_id,
                payable_cents,
                payable_cents,
                customer_contact,
                product_name,
                verify_hash,
                resolved_buyer_id,
                now_ts,
                expires_at,
            ),
        )
        conn.commit()

    bot_token = client_bot_token or get_config("bot_token", "").strip()
    chat_id = client_chat_id or get_config("chat_id", "").strip() or DEFAULT_ADMIN_CHAT_ID

    telegram_sent = False
    if bot_token and chat_id:
        try:
            tg_res = receipt_bot.send_manual_unpaid_order_alert(
                bot_token=bot_token,
                chat_id=chat_id,
                order_id=order_id,
                amount_usd=payable_amount,
                customer_contact=customer_contact,
                buyer_name=buyer_name,
                buyer_username=buyer_username,
                buyer_tg_id=resolved_buyer_id,
                product_name=product_name,
                plan_name=plan_name,
                verify_hash=verify_hash,
                order_note=order_note,
                source=source,
                exchange_rate=EXCHANGE_RATE,
            )
            telegram_sent = bool(tg_res and tg_res.get("ok"))
        except Exception as exc:
            log_event(f"[MANUAL TG ERR] order={order_id} err={exc}")
            telegram_sent = False

    log_event(
        f"[MANUAL ORDER TEXT-ONLY] order={order_id} amount=${payable_amount:.2f} "
        f"status=AWAITING_PAYMENT tg_sent={telegram_sent}"
    )

    return {
        "ok": True,
        "order_id": order_id,
        "payable_amount": payable_amount,
        "payable_khr": payable_khr,
        "verify_hash": verify_hash,
        "status": "AWAITING_PAYMENT",
        "mode": "catalog_manual",
        "telegram_sent": telegram_sent,
    }


def handle_telegram_callback_query(cb: Dict[str, Any]) -> Dict[str, Any]:
    """
    Handle Admin inline button clicks (`confirm_paid:<order_id>` / `cancel_order:<order_id>`).
    Strictly verifies Admin chat ID and atomically prevents duplicate approvals.
    """
    cb_id = str(cb.get("id") or "")
    data = str(cb.get("data") or "").strip()
    msg = cb.get("message") if isinstance(cb.get("message"), dict) else {}
    msg_chat_id = str((msg.get("chat") or {}).get("id") or "")
    msg_id = msg.get("message_id")

    bot_token = get_config("bot_token", "").strip()
    admin_chat_id = get_config("chat_id", "").strip() or DEFAULT_ADMIN_CHAT_ID

    def _safe_answer(txt: str, show_alert: bool = False) -> None:
        if bot_token and cb_id:
            try:
                receipt_bot.answer_callback_query(bot_token, cb_id, txt, show_alert=show_alert)
            except Exception:
                pass

    if not msg_chat_id or msg_chat_id != str(admin_chat_id):
        _safe_answer("⛔ Unauthorized chat!", show_alert=True)
        return {"ok": False, "authorized": False, "reason": "unauthorized_chat"}

    if ":" not in data:
        _safe_answer("Invalid action")
        return {"ok": False, "authorized": True, "reason": "invalid_callback"}

    action, order_id = data.split(":", 1)
    order_id = order_id.strip()
    if action not in ("confirm_paid", "cancel_order", "gen_pay_qr", "send_qr_buyer") or not order_id:
        _safe_answer("Unknown action")
        return {"ok": False, "authorized": True, "reason": "unknown_action"}

    if action == "send_qr_buyer":
        if not is_qr_enabled():
            _safe_answer("🔴 Catalog Mode: KHQR ត្រូវបានបិទ — សូមផ្ញើ QR ផ្ទាល់ខ្លួនរបស់អ្នកទៅភ្ញៀវ!", show_alert=True)
            return {"ok": False, "authorized": True, "reason": "qr_disabled"}
        with DB_LOCK:
            row = get_db().execute(
                "SELECT * FROM pending_orders WHERE order_id = ?", (order_id,)
            ).fetchone()
        if not row:
            _safe_answer("❌ រកមិនឃើញលេខបញ្ជាទិញនេះទេ!", show_alert=True)
            return {"ok": False, "authorized": True, "reason": "order_not_found"}

        order_row = dict(row)
        buyer_tg_id = str(order_row.get("buyer_tg_id") or "").strip()
        if not buyer_tg_id:
            _safe_answer("⚠️ ភ្ញៀវមិនបានបើកតាម Telegram Mini App ទេ — សូម Forward រូប QR ទៅភ្ញៀវផ្ទាល់!", show_alert=True)
            return {"ok": False, "authorized": True, "reason": "missing_buyer_tg_id"}

        payable_amount = order_row["payable_cents"] / 100.0
        khqr_usd = str(order_row.get("khqr_usd") or "").strip()
        if not khqr_usd.startswith("000201"):
            khqr_usd = khqr_generator.generate_dynamic_khqr(
                payable_amount, currency="USD", bill_number=order_id, expire_seconds=7200
            )
        aba_pay_link = get_config("aba_pay_link", DEFAULT_ABA_PAY_LINK).strip() or DEFAULT_ABA_PAY_LINK
        auto_pay_url = _resolve_auto_pay_url(order_id, khqr_usd)
        sent_buyer = False
        if bot_token:
            try:
                res_b = receipt_bot.send_buyer_qr_payment_card(
                    bot_token=bot_token,
                    buyer_chat_id=buyer_tg_id,
                    order_id=order_id,
                    amount_usd=payable_amount,
                    product_name=order_row.get("product_name") or "Digital Plan",
                    khqr_string=khqr_usd,
                    aba_pay_link=aba_pay_link,
                    to_account=f"{extract_khqr_account_name(khqr_usd)} • KHQR (All Banks)",
                    exchange_rate=EXCHANGE_RATE,
                    auto_pay_url=auto_pay_url,
                )
                sent_buyer = bool(res_b and res_b.get("ok"))
            except Exception as exc:
                log_event(f"[BUYER QR ERR] order={order_id} err={exc}")

        _safe_answer(
            f"✅ បានផ្ញើរូប QR (${payable_amount:.2f}) ទៅភ្ញៀវរួចរាល់!"
            if sent_buyer
            else "⚠️ មិនអាចផ្ញើចូល DM ភ្ញៀវបានទេ (ភ្ញៀវមិនទាន់ចុច /start Bot)",
            show_alert=not sent_buyer,
        )
        return {
            "ok": sent_buyer,
            "authorized": True,
            "action": "send_qr_buyer",
            "order_id": order_id,
            "buyer_tg_id": buyer_tg_id,
            "telegram_sent": sent_buyer,
        }

    if action == "gen_pay_qr":
        if not is_qr_enabled():
            _safe_answer("🔴 Catalog Mode: KHQR ត្រូវបានបិទ — សូមផ្ញើ QR ផ្ទាល់ខ្លួនរបស់អ្នកទៅភ្ញៀវ!", show_alert=True)
            return {"ok": False, "authorized": True, "reason": "qr_disabled"}
        with DB_LOCK:
            row = get_db().execute(
                "SELECT * FROM pending_orders WHERE order_id = ?", (order_id,)
            ).fetchone()
        if not row:
            _safe_answer("❌ រកមិនឃើញលេខបញ្ជាទិញនេះទេ!", show_alert=True)
            return {"ok": False, "authorized": True, "reason": "order_not_found"}

        order_row = dict(row)
        payable_amount = order_row["payable_cents"] / 100.0
        khqr_usd = str(order_row.get("khqr_usd") or "").strip()
        if not khqr_usd.startswith("000201"):
            khqr_usd = khqr_generator.generate_dynamic_khqr(
                payable_amount, currency="USD", bill_number=order_id
            )
        aba_pay_link = get_config("aba_pay_link", DEFAULT_ABA_PAY_LINK).strip() or DEFAULT_ABA_PAY_LINK
        auto_pay_url = _resolve_auto_pay_url(order_id, khqr_usd)
        _safe_answer(f"💳 កំពុងបង្កើត QR & តំណ ABA ចំនួន ${payable_amount:.2f} ស្វ័យប្រវត្តិ...")
        telegram_sent = False
        if bot_token and admin_chat_id:
            try:
                tg_res = receipt_bot.send_admin_auto_price_payment_card(
                    bot_token=bot_token,
                    chat_id=admin_chat_id,
                    order_id=order_id,
                    amount_usd=payable_amount,
                    customer_contact=order_row.get("customer_contact") or "Customer",
                    product_name=order_row.get("product_name") or "Digital Plan",
                    khqr_string=khqr_usd,
                    aba_pay_link=aba_pay_link,
                    to_account=f"{extract_khqr_account_name(khqr_usd)} • KHQR (All Banks)",
                    exchange_rate=EXCHANGE_RATE,
                    auto_pay_url=auto_pay_url,
                )
                telegram_sent = bool(tg_res and tg_res.get("ok"))
            except Exception as exc:
                log_event(f"[GEN PAY QR ERR] order={order_id} err={exc}")

        log_event(f"[GEN PAY QR] order={order_id} amount=${payable_amount:.2f} tg_sent={telegram_sent}")
        return {
            "ok": True,
            "authorized": True,
            "action": "gen_pay_qr",
            "order_id": order_id,
            "payable_amount": payable_amount,
            "telegram_sent": telegram_sent,
        }

    now_ts = int(time.time())
    digits = "".join(ch for ch in order_id if ch.isdigit()) or "000000"
    adm_trx_id = f"ADM-{digits}"
    order_row: Optional[Dict[str, Any]] = None
    transitioned = False

    with DB_LOCK:
        conn = get_db()
        conn.execute("BEGIN IMMEDIATE")
        try:
            row = conn.execute(
                "SELECT * FROM pending_orders WHERE order_id = ?", (order_id,)
            ).fetchone()
            if not row:
                conn.rollback()
                _safe_answer("❌ រកមិនឃើញលេខបញ្ជាទិញនេះទេ!", show_alert=True)
                return {"ok": False, "authorized": True, "reason": "order_not_found"}

            order_row = dict(row)
            if order_row["status"] not in ("AWAITING_PAYMENT", "PENDING"):
                conn.rollback()
                _safe_answer("⚠️ ការបញ្ជាទិញនេះត្រូវបានដំណើរការរួចហើយ!", show_alert=True)
                return {
                    "ok": False,
                    "authorized": True,
                    "already_processed": True,
                    "status": order_row["status"],
                }

            if action == "confirm_paid":
                cur = conn.execute(
                    """
                    UPDATE pending_orders
                    SET status = 'PAID', paid_at = ?, matched_trx_id = ?
                    WHERE order_id = ? AND status IN ('AWAITING_PAYMENT', 'PENDING')
                    """,
                    (now_ts, adm_trx_id, order_id),
                )
            else:
                cur = conn.execute(
                    """
                    UPDATE pending_orders
                    SET status = 'CANCELLED'
                    WHERE order_id = ? AND status IN ('AWAITING_PAYMENT', 'PENDING')
                    """,
                    (order_id,),
                )
            conn.commit()
            transitioned = cur.rowcount == 1
        except Exception:
            conn.rollback()
            raise

    if not transitioned or not order_row:
        _safe_answer("⚠️ ការបញ្ជាទិញនេះត្រូវបានដំណើរការរួចហើយ!", show_alert=True)
        return {"ok": False, "authorized": True, "already_processed": True}

    payable_amount = order_row["payable_cents"] / 100.0
    khr_str = f"{int(round(payable_amount * EXCHANGE_RATE)):,}"
    contact = str(order_row.get("customer_contact") or "Customer").strip()
    now_str = datetime.now(CAMBODIA_TZ).strftime("%d/%m/%Y, %H:%M:%S")

    contact_keyboard = {
        "inline_keyboard": [[{"text": "💬 ទាក់ទងបន្ថែម @RomThanun", "url": "https://t.me/RomThanun"}]]
    }

    is_photo_msg = bool(msg.get("photo"))
    if action == "confirm_paid":
        _safe_answer("✅ បញ្ជាក់បង់ប្រាក់ជោគជ័យ! កំពុងផ្ញើវិក្កយបត្រ...")
        if bot_token and msg_id:
            edited_text = (
                f"✅ <b>PAID &amp; APPROVED BY ADMIN</b>\n"
                f"━━━━━━━━━━━━━━\n"
                f"🆔 <b>Order ID:</b> <code>{order_id}</code>\n"
                f"👤 <b>Customer:</b> <code>{contact}</code>\n"
                f"📦 <b>Product:</b> {order_row.get('product_name', '')}\n"
                f"💰 <b>Paid:</b> <b>${payable_amount:.2f}</b> ({khr_str} ៛)\n"
                f"🧾 <b>Admin Trx ID:</b> <code>{adm_trx_id}</code>\n"
                f"🕒 <b>Confirmed:</b> {now_str}"
            )
            try:
                if is_photo_msg:
                    receipt_bot.edit_telegram_caption(
                        bot_token, admin_chat_id, int(msg_id), edited_text, reply_markup=contact_keyboard
                    )
                else:
                    receipt_bot.edit_telegram_message(
                        bot_token, admin_chat_id, int(msg_id), edited_text, reply_markup=contact_keyboard
                    )
            except Exception:
                pass

        telegram_sent = False
        if bot_token and admin_chat_id:
            try:
                if is_qr_enabled():
                    tg_res = receipt_bot.send_telegram_receipt_alert(
                        bot_token=bot_token,
                        chat_id=admin_chat_id,
                        order_id=order_id,
                        amount_usd=payable_amount,
                        currency="USD",
                        customer_contact=contact,
                        product_name=order_row.get("product_name") or "Digital Plan",
                        timestamp=now_str,
                        source="Manual Admin Verified",
                        verify_hash=order_row["verify_hash"],
                        trx_id=adm_trx_id,
                        real_sender_name=f"{contact} (Admin Verified)",
                    )
                else:
                    tg_res = receipt_bot.send_text_only_order_confirmed(
                        bot_token=bot_token,
                        chat_id=admin_chat_id,
                        order_id=order_id,
                        amount_usd=payable_amount,
                        customer_contact=contact,
                        product_name=order_row.get("product_name") or "Digital Plan",
                        trx_id=adm_trx_id,
                        timestamp=now_str,
                        exchange_rate=EXCHANGE_RATE,
                    )
                telegram_sent = bool(tg_res and tg_res.get("ok"))
            except Exception as exc:
                log_event(f"[ADMIN CONFIRM TG ERR] order={order_id} err={exc}")

        # Also notify Mini App buyer directly in Telegram DM if buyer_tg_id was recorded
        buyer_tg_id = str(order_row.get("buyer_tg_id") or "").strip()
        if bot_token and buyer_tg_id and buyer_tg_id != str(admin_chat_id):
            try:
                if is_qr_enabled():
                    receipt_bot.send_telegram_receipt_alert(
                        bot_token=bot_token,
                        chat_id=buyer_tg_id,
                        order_id=order_id,
                        amount_usd=payable_amount,
                        currency="USD",
                        customer_contact=contact,
                        product_name=order_row.get("product_name") or "Digital Plan",
                        timestamp=now_str,
                        source="Admin Confirmed",
                        verify_hash=order_row["verify_hash"],
                        trx_id=adm_trx_id,
                        real_sender_name=f"{contact} (Admin Verified)",
                    )
                else:
                    receipt_bot.send_text_only_order_confirmed(
                        bot_token=bot_token,
                        chat_id=buyer_tg_id,
                        order_id=order_id,
                        amount_usd=payable_amount,
                        customer_contact=contact,
                        product_name=order_row.get("product_name") or "Digital Plan",
                        trx_id=adm_trx_id,
                        timestamp=now_str,
                        exchange_rate=EXCHANGE_RATE,
                    )
            except Exception:
                pass

        log_event(f"[ADMIN CONFIRMED] order={order_id} amount=${payable_amount:.2f} trx={adm_trx_id} tg_sent={telegram_sent}")
        return {
            "ok": True,
            "authorized": True,
            "status": "PAID",
            "order_id": order_id,
            "trx_id": adm_trx_id,
            "telegram_sent": telegram_sent,
        }

    # Cancel flow
    _safe_answer("❌ បានបោះបង់ការបញ្ជាទិញ!")
    if bot_token and msg_id:
        edited_text = (
            f"❌ <b>CANCELLED BY ADMIN (បានបោះបង់)</b>\n"
            f"━━━━━━━━━━━━━━\n"
            f"🆔 <b>Order ID:</b> <code>{order_id}</code>\n"
            f"👤 <b>Customer:</b> <code>{contact}</code>\n"
            f"📦 <b>Product:</b> {order_row.get('product_name', '')}\n"
            f"💰 <b>Amount:</b> ${payable_amount:.2f} ({khr_str} ៛)\n"
            f"🕒 <b>Cancelled:</b> {now_str}"
        )
        try:
            if is_photo_msg:
                receipt_bot.edit_telegram_caption(
                    bot_token, admin_chat_id, int(msg_id), edited_text, reply_markup=None
                )
            else:
                receipt_bot.edit_telegram_message(
                    bot_token, admin_chat_id, int(msg_id), edited_text, reply_markup=None
                )
        except Exception:
            pass

    log_event(f"[ADMIN CANCELLED] order={order_id} amount=${payable_amount:.2f}")
    return {"ok": True, "authorized": True, "status": "CANCELLED", "order_id": order_id}


def handle_telegram_inline_query(iq: Dict[str, Any]) -> Dict[str, Any]:
    """Serve cached Auto-Price KHQR photos via Telegram Inline Mode (disabled in Catalog Mode)."""
    iq_id = str(iq.get("id") or "")
    query = str(iq.get("query") or "").strip()
    bot_token = get_config("bot_token", "").strip()
    if not iq_id or not bot_token:
        return {"ok": False, "count": 0}
    if not is_qr_enabled():
        try:
            receipt_bot.answer_inline_query(bot_token, iq_id, [])
        except Exception:
            pass
        return {"ok": True, "count": 0, "qr_disabled": True}
    aba_pay_link = get_config("aba_pay_link", DEFAULT_ABA_PAY_LINK).strip() or DEFAULT_ABA_PAY_LINK

    with DB_LOCK:
        if query.startswith("qr_"):
            oid = query[3:].strip()
            rows = get_db().execute(
                "SELECT order_id, payable_cents, product_name, qr_file_id "
                "FROM pending_orders WHERE order_id = ? AND TRIM(qr_file_id) != ''",
                (oid,),
            ).fetchall()
        else:
            rows = get_db().execute(
                "SELECT order_id, payable_cents, product_name, qr_file_id "
                "FROM pending_orders WHERE TRIM(qr_file_id) != '' ORDER BY created_at DESC LIMIT 8"
            ).fetchall()

    results = []
    for r in rows:
        d = dict(r)
        oid = d["order_id"]
        amt = d["payable_cents"] / 100.0
        prod = d.get("product_name") or "Digital Plan"
        caption = receipt_bot.build_buyer_payment_message(
            order_id=oid,
            amount_usd=amt,
            product_name=prod,
            aba_pay_link=aba_pay_link,
            exchange_rate=EXCHANGE_RATE,
        )
        results.append(
            {
                "type": "photo",
                "id": oid,
                "photo_file_id": d["qr_file_id"],
                "title": f"KHQR {oid} (${amt:.2f})",
                "description": prod[:100],
                "caption": caption,
            }
        )

    try:
        resp = receipt_bot.answer_inline_query(bot_token, iq_id, results)
        return {"ok": bool(resp and resp.get("ok")), "count": len(results), "results": results}
    except Exception:
        return {"ok": False, "count": len(results), "results": results}


def handle_telegram_private_message(msg: Dict[str, Any]) -> Dict[str, Any]:
    """
    Register buyer @username -> chat_id from private bot DMs and handle
    `/start pay_<order_id>` deep links by immediately sending the Red KHQR Card PNG.
    """
    chat = msg.get("chat") or {}
    if chat.get("type") != "private":
        return {"ok": False, "ignored": True}

    chat_id = str(chat.get("id") or "").strip()
    from_user = msg.get("from") or {}
    username = str(from_user.get("username") or "").strip()
    first_name = str(from_user.get("first_name") or "").strip()
    text = str(msg.get("text") or "").strip()

    if username and chat_id:
        upsert_telegram_user(username, chat_id, first_name)

    bot_token = get_config("bot_token", "").strip()
    if not bot_token or not chat_id:
        return {"ok": False}

    if text.lower().startswith("/start"):
        parts = text.split(None, 1)
        start_arg = parts[1].strip() if len(parts) > 1 else ""
        if start_arg.lower().startswith("pay_"):
            order_id = start_arg[4:].strip()
            with DB_LOCK:
                row = get_db().execute(
                    "SELECT * FROM pending_orders WHERE order_id = ?",
                    (order_id,),
                ).fetchone()

            if not row:
                receipt_bot._telegram_json_post(
                    bot_token,
                    "sendMessage",
                    {"chat_id": chat_id, "text": f"❌ រកមិនឃើញលេខបញ្ជាទិញ {order_id} ទេ!"},
                )
                return {"ok": False, "reason": "not_found"}

            status = str(row["status"] or "")
            if status == "PAID":
                receipt_bot._telegram_json_post(
                    bot_token,
                    "sendMessage",
                    {"chat_id": chat_id, "text": f"✅ ការបញ្ជាទិញ {order_id} ត្រូវបានបង់ប្រាក់ជោគជ័យរួចហើយ!"},
                )
                return {"ok": True, "status": "PAID"}

            if status == "CANCELLED":
                receipt_bot._telegram_json_post(
                    bot_token,
                    "sendMessage",
                    {"chat_id": chat_id, "text": f"❌ ការបញ្ជាទិញ {order_id} ត្រូវបានបោះបង់រួចហើយ!"},
                )
                return {"ok": True, "status": "CANCELLED"}

            with DB_LOCK:
                conn = get_db()
                conn.execute(
                    "UPDATE pending_orders SET buyer_tg_id = ? WHERE order_id = ?",
                    (chat_id, order_id),
                )
                conn.commit()

            if not is_qr_enabled():
                payable_amount = row["payable_cents"] / 100.0
                khr_str = f"{int(round(payable_amount * EXCHANGE_RATE)):,}"
                receipt_bot._telegram_json_post(
                    bot_token,
                    "sendMessage",
                    {
                        "chat_id": chat_id,
                        "text": (
                            f"🛒 ការបញ្ជាទិញ {order_id}\n"
                            f"📦 {row['product_name'] or 'Digital Plan'}\n"
                            f"💰 សរុប៖ ${payable_amount:.2f} ({khr_str} ៛)\n\n"
                            f"💬 សូមទាក់ទង Admin @RomThanun ផ្ទាល់ដើម្បីទទួល QR បង់ប្រាក់ 🙏"
                        ),
                    },
                )
                return {"ok": True, "order_id": order_id, "mode": "catalog_manual"}

            payable_amount = row["payable_cents"] / 100.0
            product_name = str(row["product_name"] or "Digital Plan")
            khqr_usd = str(row["khqr_usd"] or "").strip()
            if not khqr_usd.startswith("000201"):
                khqr_usd = khqr_generator.generate_dynamic_khqr(
                    payable_amount, currency="USD", bill_number=order_id, expire_seconds=7200
                )
            aba_pay_link = get_config("aba_pay_link", DEFAULT_ABA_PAY_LINK).strip() or DEFAULT_ABA_PAY_LINK
            auto_pay_url = _resolve_auto_pay_url(order_id, khqr_usd)

            res = receipt_bot.send_buyer_qr_payment_card(
                bot_token=bot_token,
                buyer_chat_id=chat_id,
                order_id=order_id,
                amount_usd=payable_amount,
                product_name=product_name,
                khqr_string=khqr_usd,
                aba_pay_link=aba_pay_link,
                to_account=f"{extract_khqr_account_name(khqr_usd)} • KHQR (All Banks)",
                exchange_rate=EXCHANGE_RATE,
                auto_pay_url=auto_pay_url,
            )
            ok = bool(res and res.get("ok"))
            log_event(f"[BUYER START AUTO-QR] order={order_id} chat_id={chat_id} ok={ok}")
            return {"ok": ok, "order_id": order_id, "buyer_chat_id": chat_id}

        bot_username = get_bot_username()
        welcome_text = (
            f"👋 សួស្តី! អ្នកបានភ្ជាប់ជាមួយ @{bot_username} ជោគជ័យ — "
            f"រាល់ការបញ្ជាទិញរបស់អ្នកនឹងទទួលបានរូប QR បង់ប្រាក់ និងវិក្កយបត្រដោយស្វ័យប្រវត្តិនៅទីនេះ!"
            if is_qr_enabled()
            else (
                f"👋 សួស្តី! ស្វាគមន៍មកកាន់ Tubstore (@{bot_username})។\n"
                f"🛒 សូមជ្រើសរើសផលិតផលក្នុង Mini App ឬទាក់ទង Admin @RomThanun ផ្ទាល់ដើម្បីបញ្ជាទិញ!"
            )
        )
        msg_payload: Dict[str, Any] = {
            "chat_id": chat_id,
            "text": welcome_text,
        }
        if PUBLIC_BASE_URL.startswith("https://"):
            msg_payload["reply_markup"] = {
                "inline_keyboard": [
                    [
                        {
                            "text": "🛒 បើកហាង Tubstore (Open Store)",
                            "web_app": {"url": PUBLIC_BASE_URL},
                        }
                    ]
                ]
            }
        receipt_bot._telegram_json_post(
            bot_token,
            "sendMessage",
            msg_payload,
        )
        return {"ok": True, "registered": bool(username), "chat_id": chat_id}

    return {"ok": True, "registered": bool(username), "chat_id": chat_id}


def telegram_callback_poll_loop() -> None:
    """Poll Telegram callback_query, inline_query, and private message updates."""
    while True:
        try:
            bot_token = get_config("bot_token", "").strip()
            if bot_token and ":" in bot_token:
                last_uid = int(get_config("last_cb_update_id", "0") or "0")
                offset_param = f"&offset={last_uid + 1}" if last_uid > 0 else ""
                allowed = urllib.parse.quote(json.dumps(["callback_query", "inline_query", "message"]))
                url = (
                    f"https://api.telegram.org/bot{bot_token}/getUpdates"
                    f"?limit=20&timeout=0&allowed_updates={allowed}{offset_param}"
                )
                req = urllib.request.Request(url, method="GET")
                with urllib.request.urlopen(req, timeout=5) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))
                if payload.get("ok"):
                    max_uid = last_uid
                    for upd in payload.get("result", []):
                        uid = int(upd.get("update_id", 0))
                        if uid > max_uid:
                            max_uid = uid
                        cb = upd.get("callback_query")
                        if isinstance(cb, dict):
                            handle_telegram_callback_query(cb)
                        iq = upd.get("inline_query")
                        if isinstance(iq, dict):
                            handle_telegram_inline_query(iq)
                        msg = upd.get("message")
                        if isinstance(msg, dict):
                            handle_telegram_private_message(msg)
                    if max_uid > last_uid:
                        set_config("last_cb_update_id", str(max_uid))
        except Exception:
            pass
        time.sleep(2.5)


# =============================================================================
# EXTERNAL PRODUCT API PROXY & SMART JSON NORMALIZER
# =============================================================================
_EXT_CATEGORY_META: Dict[str, Dict[str, str]] = {
    "ai": {
        "tag": "AI TOOL",
        "accent": "from-blue-500 to-indigo-500",
        "badgeClass": "bg-sky-50 text-sky-700 border-sky-200",
        "tileBg": "bg-slate-50/80",
    },
    "creative": {
        "tag": "CREATIVE",
        "accent": "from-violet-500 to-indigo-500",
        "badgeClass": "bg-violet-50 text-violet-700 border-violet-200",
        "tileBg": "bg-slate-50/80",
    },
    "entertainment": {
        "tag": "ENTERTAINMENT",
        "accent": "from-rose-500 to-pink-500",
        "badgeClass": "bg-rose-50 text-rose-700 border-rose-200",
        "tileBg": "bg-slate-50/80",
    },
    "account": {
        "tag": "ACCOUNT",
        "accent": "from-amber-500 to-orange-500",
        "badgeClass": "bg-amber-50 text-amber-700 border-amber-200",
        "tileBg": "bg-slate-50/80",
    },
    "vpn": {
        "tag": "VPN",
        "accent": "from-emerald-500 to-teal-500",
        "badgeClass": "bg-emerald-50 text-emerald-700 border-emerald-200",
        "tileBg": "bg-slate-50/80",
    },
    "key": {
        "tag": "SOFTWARE KEY",
        "accent": "from-amber-500 to-orange-500",
        "badgeClass": "bg-amber-50 text-amber-700 border-amber-200",
        "tileBg": "bg-slate-50/80",
    },
}

_BRAND_LOGO_RULES: List[Tuple[Tuple[str, ...], str, str, str]] = [
    (("chatgpt", "gpt"), "assets/logos/chatgpt.svg", "ai", "CHATGPT"),
    (("capcut",), "assets/capcut-pro.png", "creative", "CAPCUT"),
    (("claude",), "assets/claude.png", "ai", "CLAUDE"),
    (("codex",), "assets/codex.png", "ai", "CODEX"),
    (("antigravity",), "assets/antigravity.png", "ai", "ANTIGRAVITY"),
    (("gemini",), "assets/gemini-pro.jpg", "ai", "GEMINI"),
    (("veo3", "veo 3"), "assets/logos/veo3.svg", "ai", "VEO3"),
    (("grok",), "assets/logos/grok.svg", "ai", "GROK"),
    (("kimi", "deepseek"), "assets/kimi-deepseek.png", "ai", "KIMI/DS"),
    (("muse ai", "muse"), "assets/logos/muse-ai.svg", "ai", "MUSE AI"),
    (("copilot",), "assets/logos/copilot.svg", "ai", "COPILOT"),
    (("elevenreader", "elevenlabs"), "assets/logos/elevenreader.svg", "ai", "ELEVEN"),
    (("cursor",), "assets/cursor.png", "ai", "CURSOR"),
    (("canva",), "assets/logos/canva.svg", "creative", "CANVA"),
    (("adobe express", "adobe"), "assets/logos/adobe-express.svg", "creative", "ADOBE"),
    (("figma",), "assets/logos/figma.svg", "creative", "FIGMA"),
    (("picsart",), "assets/logos/picsart.svg", "creative", "PICSART"),
    (("alight motion",), "assets/logos/alight-motion.svg", "creative", "ALIGHT"),
    (("spotify",), "assets/logos/spotify.svg", "entertainment", "SPOTIFY"),
    (("netflix",), "assets/logos/netflix.svg", "entertainment", "NETFLIX"),
    (("youtube",), "assets/logos/youtube.svg", "entertainment", "YOUTUBE"),
    (("amazon prime", "prime video"), "assets/logos/amazon-prime.svg", "entertainment", "PRIME"),
    (("crunchyroll",), "assets/logos/crunchyroll.svg", "entertainment", "CRUNCHY"),
    (("nordvpn",), "assets/logos/nordvpn.svg", "vpn", "NORDVPN"),
    (("expressvpn",), "assets/logos/expressvpn.svg", "vpn", "EXPRESSVPN"),
    (("proton vpn", "protonvpn"), "assets/logos/proton-vpn.svg", "vpn", "PROTONVPN"),
    (("surfshark",), "assets/logos/surfshark.svg", "vpn", "SURFSHARK"),
    (("hma",), "assets/logos/hma-vpn.svg", "vpn", "HMA VPN"),
    (("v2ray",), "assets/logos/v2ray.svg", "vpn", "V2RAY"),
    (("windows",), "assets/logos/windows.svg", "key", "WINDOWS"),
    (("microsoft 365", "office"), "assets/logos/microsoft-365.svg", "key", "MS 365"),
    (("jetbrains",), "assets/logos/jetbrains.svg", "key", "JETBRAINS"),
    (("telegram",), "assets/logos/telegram.svg", "account", "TELEGRAM"),
    (("ilovepdf",), "assets/logos/ilovepdf.svg", "account", "ILOVEPDF"),
    (("notion",), "assets/logos/notion.svg", "account", "NOTION"),
    (("edx",), "assets/logos/edx.svg", "account", "EDX"),
    (("udemy",), "assets/logos/udemy.svg", "account", "UDEMY"),
    (("coursera",), "assets/logos/coursera.svg", "account", "COURSERA"),
    (("duolingo",), "assets/logos/duolingo.svg", "account", "DUOLINGO"),
    (("scribd",), "assets/logos/scribd.svg", "account", "SCRIBD"),
    (("zoom",), "assets/logos/zoom.svg", "account", "ZOOM"),
    (("gmail",), "assets/logos/gmail.svg", "account", "GMAIL"),
    (("tradingview",), "assets/logos/tradingview.svg", "account", "TRADINGVIEW"),
    (("car parking",), "assets/logos/car-parking.svg", "account", "CAR PARKING"),
]


def _match_brand_asset(product_name: str) -> Tuple[str, str, str]:
    """Return (local_logo_path, inferred_category, short_label) for a product name."""
    low = str(product_name or "").strip().lower()
    for keywords, logo_path, cat, label in _BRAND_LOGO_RULES:
        if any(k in low for k in keywords):
            return logo_path, cat, label
    first_tok = re.sub(r"[^A-Za-z0-9]+", "", str(product_name or "ITEM").split()[0] if str(product_name or "").split() else "ITEM")
    return "", "account", (first_tok or "ITEM").upper()[:12]


def _parse_reseller_description(desc: str, fallback_name: str) -> Tuple[str, List[str], List[str], str, str]:
    """Split bilingual reseller descriptions into (summary, features, how_to_use, warranty_full, warranty_tag)."""
    lines = [ln.strip() for ln in str(desc or "").splitlines() if ln.strip()]
    summary = fallback_name
    features: List[str] = []
    how_to: List[str] = []
    warranty_lines: List[str] = []
    section = "intro"

    for ln in lines:
        low = ln.lower()
        if "how to" in low or "របៀប" in ln or ln.startswith("📖"):
            section = "howto"
            continue
        if "warranty" in low or "ការធានា" in ln or ln.startswith("🛡️"):
            if ln.startswith("🛡️") and ":" in ln and len(ln.split(":", 1)[1].strip()) > 2:
                warranty_lines.append(ln.split(":", 1)[1].strip())
            section = "warranty"
            continue
        if "features" in low or "អត្ថប្រយោជន៍" in ln or "លក្ខណៈពិសេស" in ln:
            section = "features"
            continue

        clean = ln.lstrip("•-*✦ \t").strip()
        if not clean:
            continue
        if section == "intro":
            if summary == fallback_name:
                summary = clean
            else:
                features.append(clean)
        elif section == "features":
            features.append(clean)
        elif section == "howto":
            how_to.append(re.sub(r"^\d+\.\s*", "", clean))
        elif section == "warranty":
            warranty_lines.append(clean)

    warranty_full = " • ".join(warranty_lines[:2]) if warranty_lines else "Full Warranty"
    w_tag = "Full Warranty"
    low_all = (fallback_name + " " + warranty_full).lower()
    if "no warranty" in low_all or "គ្មានការធានា" in low_all:
        w_tag = "No Warranty"
    elif "1 hour" in low_all or "1 ម៉ោង" in low_all:
        w_tag = "1H Login Check"
    elif "24" in low_all and ("hour" in low_all or "ម៉ោង" in low_all) or "1-day" in low_all or "1 day" in low_all:
        w_tag = "24H Warranty"
    elif "2-day" in low_all or "2 day" in low_all:
        w_tag = "2D Warranty"
    elif "3-day" in low_all or "3 day" in low_all or "72 hour" in low_all or "3 ថ្ងៃ" in low_all:
        w_tag = "3D Warranty"
    elif "5 day" in low_all or "5d" in low_all:
        w_tag = "5D Warranty"
    elif "7 day" in low_all or "7d" in low_all:
        w_tag = "7D Warranty"
    elif "25d" in low_all or "25 day" in low_all:
        w_tag = "25D Warranty"
    elif "30-day" in low_all or "30 day" in low_all or "1m" in low_all or "1 month" in low_all or "1 ខែ" in low_all:
        w_tag = "1M Warranty"
    elif "1 year" in low_all or "12 month" in low_all or "1y" in low_all:
        w_tag = "1Y Warranty"

    return summary, features[:6], how_to[:6], warranty_full, w_tag


def _parse_price_number(val: Any) -> Optional[float]:
    """Parse a float price from numbers or strings like '$4.50' or '4.50 USD'."""
    if val is None or isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        return float(val) if val >= 0 else None
    s = str(val).strip()
    if not s:
        return None
    cleaned = re.sub(r"[^0-9.\-]", "", s.replace(",", ""))
    if not cleaned:
        return None
    try:
        num = float(cleaned)
        return num if num >= 0 else None
    except ValueError:
        return None


def get_saved_admin_pin() -> str:
    """Return the active Admin PIN stored in SQLite app_config."""
    pin = get_config("admin_pin", "").strip()
    if pin:
        return pin
    legacy = get_config("store_admin_pin", "").strip()
    return legacy or DEFAULT_ADMIN_PIN


def verify_admin_pin_value(candidate: Any) -> bool:
    """Timing-safe comparison of a candidate Admin PIN against SQLite app_config."""
    if candidate is None:
        return False
    supplied = str(candidate).strip()
    expected = get_saved_admin_pin()
    if not supplied or not expected:
        return False
    return hmac.compare_digest(supplied, expected)


def require_admin_pin(
    handler: "TubstoreHandler",
    payload: Optional[Dict[str, Any]] = None,
) -> bool:
    """
    Enforce Admin PIN via X-Admin-Pin header or payload['admin_pin'].
    Returns True if authorized; otherwise sends HTTP 401 and returns False.
    """
    header_pin = (handler.headers.get("X-Admin-Pin") or "").strip() if handler.headers else ""
    body_pin = ""
    if isinstance(payload, dict) and payload.get("admin_pin") is not None:
        body_pin = str(payload.get("admin_pin") or "").strip()
    candidate = header_pin or body_pin
    if verify_admin_pin_value(candidate):
        return True
    handler._send_json(401, {"ok": False, "error": "Invalid Admin PIN"})
    return False


_SENSITIVE_PATH_PATTERNS = (
    ".env",
    ".db",
    ".py",
    ".git",
    "export_for_gemini",
    ".sqlite",
    "gemini_project_context",
    "/deploy/",
    ".service",
    ".sh",
)


def _is_blocked_sensitive_path(raw_path: str) -> bool:
    """Block direct HTTP access to sensitive repo/config/database/source files."""
    decoded = urllib.parse.unquote(str(raw_path or "").split("?", 1)[0]).lower()
    return any(tok in decoded for tok in _SENSITIVE_PATH_PATTERNS)


def _get_global_profit_usd() -> float:
    """Read persisted global fixed profit markup (+ $ USD) from SQLite app_config."""
    try:
        raw = get_config("global_profit_usd", "")
        val = float(raw) if raw != "" else DEFAULT_GLOBAL_PROFIT_USD
        return round(max(0.0, min(10000.0, val)), 2)
    except (ValueError, TypeError):
        return DEFAULT_GLOBAL_PROFIT_USD


def _get_store_version() -> int:
    """Return current global store version timestamp (ms) stored in SQLite app_config."""
    try:
        return max(0, int(get_config("store_version", "0") or "0"))
    except (ValueError, TypeError):
        return 0


def _bump_store_version() -> int:
    """Advance global store_version monotonically to current epoch milliseconds."""
    prev = _get_store_version()
    now_ms = int(time.time() * 1000)
    nxt = now_ms if now_ms > prev else prev + 1
    set_config("store_version", str(nxt))
    return nxt


def _apply_markup(price: float, markup_pct: float, profit_usd: float = 0.0) -> float:
    """Apply optional percentage profit markup and fixed USD profit to a base price."""
    base = max(0.0, float(price))
    pct = max(0.0, float(markup_pct))
    add_usd = max(0.0, float(profit_usd))
    after_pct = base * (1.0 + pct / 100.0) if pct > 0 else base
    return round(after_pct + add_usd, 2)


def _apply_profit_to_products_list(products: List[Dict[str, Any]], profit_usd: float) -> List[Dict[str, Any]]:
    """Recalculate every plan's price from its preserved basePrice without compounding."""
    add_usd = round(max(0.0, float(profit_usd or 0.0)), 2)
    for prod in products:
        if not isinstance(prod, dict):
            continue
        plans = prod.get("plans")
        if not isinstance(plans, list):
            continue
        for pl in plans:
            if not isinstance(pl, dict):
                continue
            cur_price = _parse_price_number(pl.get("price"))
            base_price = _parse_price_number(pl.get("basePrice"))
            if base_price is None:
                base_price = round(cur_price if cur_price is not None else 0.0, 2)
                pl["basePrice"] = base_price
            else:
                base_price = round(base_price, 2)
                pl["basePrice"] = base_price
            pl["price"] = round(base_price + add_usd, 2)

            raw_orig = pl.get("origPrice") if pl.get("origPrice") is not None else pl.get("originalPrice")
            base_orig = _parse_price_number(pl.get("baseOrigPrice"))
            if base_orig is None and raw_orig is not None:
                parsed_orig = _parse_price_number(raw_orig)
                if parsed_orig is not None and parsed_orig > 0:
                    base_orig = round(parsed_orig, 2)
                    pl["baseOrigPrice"] = base_orig
            if base_orig is not None and base_orig > 0:
                new_orig = round(base_orig + add_usd, 2)
                pl["origPrice"] = new_orig
                if "originalPrice" in pl:
                    pl["originalPrice"] = new_orig
    return products


def _normalize_ext_category(raw_cat: Any, fallback_cat: str = "ai") -> str:
    """Map external category/type strings into Tubstore's 6 store tabs."""
    s = str(raw_cat or "").strip().lower()
    if not s:
        return fallback_cat or "ai"
    if any(k in s for k in ("vpn", "proxy", "v2ray", "tunnel", "network")):
        return "vpn"
    if any(k in s for k in ("key", "license", "cdkey", "windows", "office", "software", "serial")):
        return "key"
    if any(k in s for k in ("creative", "design", "video", "edit", "canva", "capcut", "adobe", "figma", "picsart")):
        return "creative"
    if any(k in s for k in ("entertain", "stream", "music", "movie", "netflix", "spotify", "youtube", "prime", "crunchy")):
        return "entertainment"
    if any(k in s for k in ("account", "acc", "edu", "game", "social", "telegram")):
        return "account"
    if any(k in s for k in ("ai", "gpt", "gemini", "claude", "llm", "bot", "tool")):
        return "ai"
    return fallback_cat or "ai"


def _extract_raw_product_list(raw_data: Any) -> List[Dict[str, Any]]:
    """Detect and extract a list of product dicts from common API envelope shapes."""
    if isinstance(raw_data, list):
        return [item for item in raw_data if isinstance(item, dict)]
    if isinstance(raw_data, dict):
        for key in ("products", "data", "items", "results", "records", "catalog", "list"):
            val = raw_data.get(key)
            if isinstance(val, list):
                return [item for item in val if isinstance(item, dict)]
            if isinstance(val, dict):
                for sub_key in ("products", "items", "data", "results", "list"):
                    sub_val = val.get(sub_key)
                    if isinstance(sub_val, list):
                        return [item for item in sub_val if isinstance(item, dict)]
    return []


def _build_ext_icon_svg(image_url: str, product_name: str) -> str:
    """Build a safe HTML img/SVG tile for a synced external product."""
    clean_url = str(image_url or "").strip()
    if clean_url and (
        clean_url.startswith("https://")
        or clean_url.startswith("http://")
        or (clean_url.startswith("/") and not clean_url.startswith("//"))
        or clean_url.startswith("assets/")
    ):
        safe_src = html.escape(clean_url, quote=True)
        safe_alt = html.escape(product_name or "Product", quote=True)
        return (
            f'<img src="{safe_src}" alt="{safe_alt}" loading="lazy" '
            f'class="w-full h-full rounded-2xl object-cover shadow-sm" />'
        )
    return (
        '<svg class="w-9 h-9 text-sky-500" viewBox="0 0 24 24" fill="none" '
        'stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">'
        '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>'
        '<polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>'
        '</svg>'
    )


def _extract_string_list(raw_val: Any) -> List[str]:
    """Convert list or newline-delimited string into a clean list of strings."""
    if isinstance(raw_val, list):
        return [str(x).strip() for x in raw_val if str(x).strip()]
    if isinstance(raw_val, str) and raw_val.strip():
        return [ln.strip("•-* \t") for ln in raw_val.splitlines() if ln.strip()]
    return []


def normalize_external_products(
    raw_data: Any,
    markup_pct: float = 0.0,
    profit_usd: float = 0.0,
) -> List[Dict[str, Any]]:
    """Normalize arbitrary external store API payloads into Tubstore's product schema."""
    raw_items = _extract_raw_product_list(raw_data)
    normalized: List[Dict[str, Any]] = []

    for idx, item in enumerate(raw_items):
        raw_id = item.get("id") or item.get("_id") or item.get("sku") or item.get("slug") or item.get("code")
        prod_id = str(raw_id).strip() if raw_id is not None and str(raw_id).strip() else f"ext-{idx + 1}"

        raw_name = item.get("name") or item.get("title") or item.get("product_name") or item.get("label") or ""
        name = str(raw_name).strip()
        if not name:
            continue

        raw_desc_km = (
            item.get("descKm")
            or item.get("description_km")
            or item.get("description")
            or item.get("detail")
            or item.get("details")
            or item.get("summary")
            or item.get("desc")
            or name
        )
        raw_desc_en = (
            item.get("descEn")
            or item.get("description_en")
            or item.get("description")
            or item.get("detail")
            or item.get("details")
            or item.get("summary")
            or item.get("desc")
            or name
        )
        parsed_summary, parsed_feats, parsed_howto, parsed_warranty_full, parsed_w_tag = _parse_reseller_description(
            str(raw_desc_km), name
        )
        desc_km = parsed_summary if len(str(raw_desc_km)) > 180 else str(raw_desc_km).strip()
        desc_en = parsed_summary if len(str(raw_desc_en)) > 180 else str(raw_desc_en).strip()

        matched_logo, matched_cat, matched_short = _match_brand_asset(name)

        raw_image = (
            item.get("image")
            or item.get("image_url")
            or item.get("icon")
            or item.get("logo")
            or item.get("thumbnail")
            or item.get("photo")
            or item.get("img")
            or matched_logo
            or ""
        )
        image_url = str(raw_image).strip()

        category = _normalize_ext_category(
            item.get("category") or item.get("type") or item.get("group"),
            fallback_cat=matched_cat,
        )
        cat_meta = _EXT_CATEGORY_META.get(category, _EXT_CATEGORY_META["ai"])

        # Stock / availability normalization (supports reseller API is_in_stock + manual delivery)
        raw_stock = item.get("stockCount")
        if raw_stock is None:
            raw_stock = item.get("stock")
        if raw_stock is None:
            raw_stock = item.get("quantity")
        if raw_stock is None:
            raw_stock = item.get("qty")
        if raw_stock is None:
            raw_stock = item.get("stock_count")

        raw_in_stock = item.get("inStock")
        if raw_in_stock is None:
            raw_in_stock = item.get("is_in_stock")
        if raw_in_stock is None:
            raw_in_stock = item.get("in_stock")
        if raw_in_stock is None:
            raw_in_stock = item.get("available")

        delivery_type = str(item.get("delivery_type") or "").strip().lower()

        if isinstance(raw_stock, bool):
            stock_count = 99 if raw_stock else 0
        elif raw_stock is not None:
            try:
                stock_count = max(0, int(float(raw_stock)))
            except (ValueError, TypeError):
                stock_count = 10
        elif isinstance(raw_in_stock, bool):
            stock_count = 99 if raw_in_stock else 0
        else:
            stock_count = 99

        if isinstance(raw_in_stock, bool):
            if raw_in_stock and stock_count == 0 and delivery_type == "manual":
                # Manual on-demand reseller items have stock=0 while is_in_stock=true
                in_stock = True
                stock_count = 10
            else:
                in_stock = raw_in_stock and stock_count > 0
        else:
            in_stock = stock_count > 0

        features_km = _extract_string_list(item.get("featuresKm") or item.get("features") or item.get("highlights")) or parsed_feats
        features_en = _extract_string_list(item.get("featuresEn") or item.get("features") or item.get("highlights")) or parsed_feats
        if not features_km:
            features_km = [desc_km]
        if not features_en:
            features_en = [desc_en]

        how_to_km = _extract_string_list(item.get("howToUseKm") or item.get("howToUse") or item.get("instructions")) or parsed_howto
        how_to_en = _extract_string_list(item.get("howToUseEn") or item.get("howToUse") or item.get("instructions")) or parsed_howto
        if not how_to_km:
            how_to_km = [
                "ជ្រើសរើសកញ្ចប់ដែលអ្នកចង់ទិញ រួចចុចបញ្ជាទិញ",
                "Admin នឹងពិនិត្យ និងប្រគល់គណនីជូនអ្នកតាម Telegram ភ្លាមៗ",
            ]
        if not how_to_en:
            how_to_en = [
                "Select your preferred plan and place the order",
                "Admin will verify and deliver your account via Telegram promptly",
            ]

        # Plans / Variants / Single Price normalization
        raw_plans = (
            item.get("plans")
            or item.get("variants")
            or item.get("packages")
            or item.get("options")
            or item.get("tiers")
            or item.get("durations")
        )
        plans: List[Dict[str, Any]] = []
        if isinstance(raw_plans, list) and len(raw_plans) > 0:
            for p_idx, pl in enumerate(raw_plans):
                if not isinstance(pl, dict):
                    continue
                p_price = _parse_price_number(
                    pl.get("reseller_price")
                    if pl.get("reseller_price") is not None
                    else (
                        pl.get("price")
                        if pl.get("price") is not None
                        else (
                            pl.get("price_usd")
                            if pl.get("price_usd") is not None
                            else (pl.get("sale_price") if pl.get("sale_price") is not None else pl.get("amount"))
                        )
                    )
                )
                if p_price is None:
                    continue
                base_after_pct = _apply_markup(p_price, markup_pct, 0.0)
                final_price = _apply_markup(p_price, markup_pct, profit_usd)
                p_orig_raw = _parse_price_number(
                    pl.get("origPrice")
                    if pl.get("origPrice") is not None
                    else (
                        pl.get("originalPrice")
                        if pl.get("originalPrice") is not None
                        else (pl.get("original_price") if pl.get("original_price") is not None else pl.get("retail_price"))
                    )
                )
                p_label_km = str(
                    pl.get("labelKm") or pl.get("label") or pl.get("name") or pl.get("title") or pl.get("duration") or f"Plan {p_idx + 1}"
                ).strip()
                p_label_en = str(
                    pl.get("labelEn") or pl.get("label") or pl.get("name") or pl.get("title") or pl.get("duration") or p_label_km
                ).strip()
                p_short_km = str(pl.get("shortKm") or p_label_km).strip()[:28]
                p_short_en = str(pl.get("shortEn") or p_label_en).strip()[:28]
                p_stock_raw = pl.get("stock") if pl.get("stock") is not None else pl.get("quantity")
                try:
                    p_stock = max(0, int(float(p_stock_raw))) if p_stock_raw is not None else stock_count
                except (ValueError, TypeError):
                    p_stock = stock_count

                plan_obj: Dict[str, Any] = {
                    "id": str(pl.get("id") or pl.get("sku") or f"{prod_id}-p{p_idx + 1}"),
                    "shortKm": p_short_km,
                    "shortEn": p_short_en,
                    "labelKm": p_label_km,
                    "labelEn": p_label_en,
                    "basePrice": base_after_pct,
                    "price": final_price,
                    "stock": p_stock,
                    "features": _extract_string_list(pl.get("features")) or features_km,
                    "howToUse": _extract_string_list(pl.get("howToUse")) or how_to_km,
                }
                if p_orig_raw is not None and p_orig_raw > final_price:
                    plan_obj["baseOrigPrice"] = round(max(base_after_pct + 0.01, p_orig_raw - profit_usd), 2)
                    plan_obj["origPrice"] = round(p_orig_raw, 2)
                plans.append(plan_obj)

        if not plans:
            retail_p = _parse_price_number(item.get("retail_price"))
            reseller_p = _parse_price_number(item.get("reseller_price"))
            # Guard against supplier $999 out-of-stock sentinel when retail_price is normal
            if reseller_p is not None and reseller_p >= 500 and retail_p is not None and 0 < retail_p < reseller_p:
                reseller_p = retail_p

            # Use retail_price as base price (matches storefront prices), falling back to reseller_price / price
            single_price = (
                retail_p
                if (retail_p is not None and retail_p > 0)
                else (
                    reseller_p
                    if reseller_p is not None
                    else _parse_price_number(
                        item.get("price")
                        if item.get("price") is not None
                        else (
                            item.get("price_usd")
                            if item.get("price_usd") is not None
                            else (
                                item.get("sale_price")
                                if item.get("sale_price") is not None
                                else (item.get("amount") if item.get("amount") is not None else item.get("cost"))
                            )
                        )
                    )
                )
            )
            if single_price is None:
                continue
            base_after_pct = _apply_markup(single_price, markup_pct, 0.0)
            final_price = _apply_markup(single_price, markup_pct, profit_usd)
            s_orig_raw = _parse_price_number(
                item.get("origPrice")
                if item.get("origPrice") is not None
                else (
                    item.get("originalPrice")
                    if item.get("originalPrice") is not None
                    else item.get("original_price")
                )
            )
            duration_lbl = str(item.get("duration") or item.get("period") or "").strip()
            if not duration_lbl:
                dm = re.search(r"(\d+\s*(?:Months?|Month|Years?|Year|Days?|Day|M|Y|D|ខែ|ឆ្នាំ|ថ្ងៃ)|Lifetime|100M|50M|10M|31B|2B|1B)", name, re.I)
                duration_lbl = dm.group(1) if dm else ("Instant" if delivery_type == "instant" else "Standard")
            single_plan: Dict[str, Any] = {
                "id": f"{prod_id}-p1",
                "shortKm": duration_lbl[:28],
                "shortEn": duration_lbl[:28],
                "labelKm": name,
                "labelEn": name,
                "basePrice": base_after_pct,
                "price": final_price,
                "stock": stock_count,
                "warranty": parsed_w_tag,
                "features": features_km,
                "howToUse": how_to_km,
            }
            if reseller_p is not None:
                single_plan["resellerCost"] = round(reseller_p, 2)
            if s_orig_raw is not None and s_orig_raw > single_price:
                base_orig_after_pct = _apply_markup(s_orig_raw, markup_pct, 0.0)
                single_plan["baseOrigPrice"] = base_orig_after_pct
                single_plan["origPrice"] = _apply_markup(s_orig_raw, markup_pct, profit_usd)
            plans = [single_plan]

        default_badge = "⚡ ភ្លាមៗ" if (in_stock and delivery_type == "instant") else ("✨ ស្តុកថ្មី" if in_stock else "អស់ស្តុក")
        badge_text = str(item.get("badge") or default_badge).strip()
        warranty_tag = str(item.get("warrantyTag") or item.get("warranty") or parsed_w_tag).strip()
        short_label = str(item.get("shortLabel") or matched_short).strip().upper()[:14]

        normalized.append(
            {
                "id": f"r1-{prod_id}" if str(prod_id).isdigit() else prod_id,
                "resellerId": item.get("id"),
                "source": "external_api",
                "shortLabel": short_label,
                "categoryTag": cat_meta["tag"],
                "name": name,
                "category": category,
                "stockCount": stock_count,
                "inStock": in_stock,
                "deliveryType": delivery_type or "instant",
                "warrantyTag": warranty_tag,
                "badge": badge_text,
                "badgeEn": str(item.get("badgeEn") or ("⚡ Instant" if delivery_type == "instant" else ("In Stock" if in_stock else "Out of Stock"))).strip(),
                "badgeClass": cat_meta["badgeClass"],
                "tileBg": cat_meta["tileBg"],
                "iconColor": "",
                "accent": cat_meta["accent"],
                "descKm": desc_km,
                "descEn": desc_en,
                "featuresKm": features_km,
                "featuresEn": features_en,
                "howToUseKm": how_to_km,
                "howToUseEn": how_to_en,
                "warrantyKm": f"ការធានា (WARRANTY): {parsed_warranty_full}",
                "warrantyEn": f"WARRANTY: {parsed_warranty_full}",
                "contactLabelKm": "Telegram @Username ឬ Email (Required):",
                "contactLabelEn": "Telegram @Username or Email (Required):",
                "contactHintKm": "Admin នឹងផ្ញើគណនី / ទំនិញជូនទៅកាន់ទំនាក់ទំនងនេះភ្លាមៗ!",
                "contactHintEn": "Admin will deliver your account / product right to this contact!",
                "image": image_url,
                "iconSvg": _build_ext_icon_svg(image_url, name),
                "plans": plans,
            }
        )

    return normalized


def fetch_external_api_products(
    api_url: str,
    api_key: str = "",
    auth_type: str = "bearer",
    markup_pct: float = 0.0,
    profit_usd: float = 0.0,
) -> List[Dict[str, Any]]:
    """Server-side proxy call to an external Mini App product API using urllib.request."""
    clean_url = str(api_url or "").strip()
    parsed = urllib.parse.urlsplit(clean_url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("External API URL must start with http:// or https://")

    auth_mode = str(auth_type or "bearer").strip().lower()
    if auth_mode not in ("bearer", "x-api-key", "query"):
        auth_mode = "bearer"

    headers = {
        "Accept": "application/json",
        "User-Agent": "Tubstore-ProductSync/1.0",
    }
    target_url = clean_url
    clean_key = str(api_key or "").strip()
    if clean_key:
        if auth_mode == "bearer":
            headers["Authorization"] = f"Bearer {clean_key}"
        elif auth_mode == "x-api-key":
            headers["X-API-Key"] = clean_key
        elif auth_mode == "query":
            q_pairs = urllib.parse.parse_qsl(parsed.query, keep_blank_values=True)
            q_pairs = [(k, v) for k, v in q_pairs if k != "api_key"]
            q_pairs.append(("api_key", clean_key))
            new_query = urllib.parse.urlencode(q_pairs)
            target_url = urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, parsed.path, new_query, parsed.fragment))

    req = urllib.request.Request(target_url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw_bytes = resp.read()
    except urllib.error.HTTPError as exc:
        err_snippet = ""
        try:
            err_snippet = exc.read().decode("utf-8", errors="ignore")[:180].strip()
        except Exception:
            pass
        raise RuntimeError(f"External API returned HTTP {exc.code}" + (f": {err_snippet}" if err_snippet else ""))
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Could not connect to External API: {exc.reason}")

    try:
        raw_json = json.loads(raw_bytes.decode("utf-8"))
    except Exception:
        raise RuntimeError("External API did not return valid JSON")

    products = normalize_external_products(raw_json, markup_pct=markup_pct, profit_usd=profit_usd)
    if not products:
        raise RuntimeError("API responded with JSON, but no valid products (with name & price) were found")
    return products


def get_external_products_snapshot() -> Dict[str, Any]:
    """Return cached synced external products and non-secret metadata for GET /api/products/external."""
    enabled = get_config("ext_api_enabled", "0") == "1"
    raw_json = get_config("ext_products_json", "[]")
    try:
        products = json.loads(raw_json) if raw_json else []
        if not isinstance(products, list):
            products = []
    except Exception:
        products = []
    try:
        markup_pct = float(get_config("ext_markup_pct", "0") or "0")
    except ValueError:
        markup_pct = 0.0
    profit_usd = _get_global_profit_usd()

    return {
        "ok": True,
        "enabled": bool(enabled and len(products) > 0),
        "count": len(products) if enabled else 0,
        "products": products if enabled else [],
        "last_sync": get_config("ext_last_sync", ""),
        "url": get_config("ext_api_url", ""),
        "auth_type": get_config("ext_api_auth", "bearer") or "bearer",
        "markup_pct": markup_pct,
        "global_profit_usd": profit_usd,
        "has_api_key": bool(get_config("ext_api_key", "").strip()),
    }


def handle_sync_external_api(payload: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
    """Save External API config into SQLite app_config and immediately fetch/normalize products."""
    if payload.get("reset") is True or payload.get("enabled") is False:
        set_config("ext_api_enabled", "0")
        set_config("ext_products_json", "[]")
        set_config("ext_last_sync", "")
        version = _bump_store_version()
        log_event(f"[EXT API] Reset to local catalog version={version}")
        return 200, {
            "ok": True,
            "enabled": False,
            "count": 0,
            "products": [],
            "last_sync": "",
            "version": version,
        }

    api_url = str(payload.get("url") or payload.get("ext_api_url") or get_config("ext_api_url", "")).strip()
    incoming_key = payload.get("api_key") if "api_key" in payload else payload.get("ext_api_key")
    if incoming_key is not None and str(incoming_key).strip() != "":
        api_key = str(incoming_key).strip()
    else:
        api_key = get_config("ext_api_key", "").strip()

    auth_type = str(payload.get("auth_type") or payload.get("ext_api_auth") or get_config("ext_api_auth", "bearer")).strip().lower()
    if auth_type not in ("bearer", "x-api-key", "query"):
        auth_type = "bearer"

    raw_markup = payload.get("markup_pct") if "markup_pct" in payload else payload.get("ext_markup_pct", get_config("ext_markup_pct", "0"))
    try:
        markup_pct = max(0.0, min(500.0, float(raw_markup or 0)))
    except (ValueError, TypeError):
        markup_pct = 0.0

    if "global_profit_usd" in payload or "profit_usd" in payload:
        raw_profit = payload.get("global_profit_usd") if "global_profit_usd" in payload else payload.get("profit_usd")
        try:
            profit_usd = round(max(0.0, min(10000.0, float(raw_profit or 0))), 2)
        except (ValueError, TypeError):
            profit_usd = _get_global_profit_usd()
        set_config("global_profit_usd", f"{profit_usd:.2f}")
    else:
        profit_usd = _get_global_profit_usd()

    if not api_url:
        return 400, {"ok": False, "error": "Please enter a valid External API URL (https://...)"}

    # Persist settings first (API key stays strictly server-side in SQLite app_config)
    set_config("ext_api_url", api_url)
    if incoming_key is not None and str(incoming_key).strip() != "":
        set_config("ext_api_key", api_key)
    set_config("ext_api_auth", auth_type)
    set_config("ext_markup_pct", str(markup_pct))

    try:
        products = fetch_external_api_products(
            api_url=api_url,
            api_key=api_key,
            auth_type=auth_type,
            markup_pct=markup_pct,
            profit_usd=profit_usd,
        )
    except Exception as exc:
        log_event(f"[EXT API SYNC FAILED] url={api_url} err={exc}")
        return 502, {"ok": False, "error": str(exc)}

    last_sync = fmt_kh_ts(int(time.time()))
    set_config("ext_products_json", json.dumps(products, ensure_ascii=False))
    set_config("ext_last_sync", last_sync)
    set_config("ext_api_enabled", "1")
    version = _bump_store_version()
    log_event(f"[EXT API SYNC OK] url={api_url} count={len(products)} markup={markup_pct}% profit_usd=+${profit_usd:.2f} version={version}")

    return 200, {
        "ok": True,
        "enabled": True,
        "count": len(products),
        "products": products,
        "last_sync": last_sync,
        "url": api_url,
        "auth_type": auth_type,
        "markup_pct": markup_pct,
        "global_profit_usd": profit_usd,
        "has_api_key": bool(api_key),
        "version": version,
    }


def handle_save_global_profit(payload: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
    """Save global fixed profit (+ $ USD) to SQLite app_config and recalculate stored catalogs."""
    raw_val = payload.get("global_profit_usd") if "global_profit_usd" in payload else payload.get("profit_usd")
    if raw_val is None:
        return 400, {"ok": False, "error": "Missing global_profit_usd"}
    try:
        profit_usd = float(raw_val)
    except (ValueError, TypeError):
        return 400, {"ok": False, "error": "Invalid global_profit_usd number"}
    if profit_usd < 0:
        return 400, {"ok": False, "error": "global_profit_usd must be >= 0"}

    profit_usd = round(min(10000.0, profit_usd), 2)
    set_config("global_profit_usd", f"{profit_usd:.2f}")

    updated_ext = False
    raw_ext = get_config("ext_products_json", "")
    if raw_ext:
        try:
            ext_prods = json.loads(raw_ext)
            if isinstance(ext_prods, list) and len(ext_prods) > 0:
                _apply_profit_to_products_list(ext_prods, profit_usd)
                set_config("ext_products_json", json.dumps(ext_prods, ensure_ascii=False))
                updated_ext = True
        except Exception:
            pass

    updated_store = False
    if "products" in payload and isinstance(payload.get("products"), list):
        prods = payload["products"]
        _apply_profit_to_products_list(prods, profit_usd)
        encoded = json.dumps(prods, ensure_ascii=False)
        set_config("products_json", encoded)
        set_config("store_products_json", encoded)
        updated_store = True
    else:
        raw_store = get_config("products_json", "") or get_config("store_products_json", "")
        if raw_store:
            try:
                store_prods = json.loads(raw_store)
                if isinstance(store_prods, list) and len(store_prods) > 0:
                    _apply_profit_to_products_list(store_prods, profit_usd)
                    encoded = json.dumps(store_prods, ensure_ascii=False)
                    set_config("products_json", encoded)
                    set_config("store_products_json", encoded)
                    updated_store = True
            except Exception:
                pass

    updated_at = fmt_kh_ts(int(time.time()))
    set_config("store_updated_at", updated_at)
    version = _bump_store_version()
    log_event(f"[GLOBAL PROFIT SAVED] profit_usd=+${profit_usd:.2f} updated_store={updated_store} updated_ext={updated_ext} version={version}")
    return 200, {
        "ok": True,
        "global_profit_usd": profit_usd,
        "updated_store": updated_store,
        "updated_ext": updated_ext,
        "updated_at": updated_at,
        "version": version,
    }


# =============================================================================
# PERSISTENT STORE DATA & ADMIN SETTINGS (SQLITE app_config)
# =============================================================================
def get_store_data_snapshot() -> Dict[str, Any]:
    """Return persisted store settings & custom product catalog (NEVER exposing admin_pin)."""
    raw_prods = get_config("products_json", "") or get_config("store_products_json", "")
    has_custom_products = False
    products: List[Dict[str, Any]] = []
    if raw_prods:
        try:
            parsed = json.loads(raw_prods)
            if isinstance(parsed, list):
                has_custom_products = True
                products = parsed
        except Exception:
            pass

    wallet_cfg: Optional[Dict[str, Any]] = None
    raw_wallet = get_config("wallet_cfg_json", "") or get_config("store_wallet_cfg_json", "")
    if raw_wallet:
        try:
            parsed_w = json.loads(raw_wallet)
            if isinstance(parsed_w, dict):
                wallet_cfg = parsed_w
        except Exception:
            pass

    khqr_cfg: Optional[Dict[str, Any]] = None
    raw_khqr = get_config("khqr_config_json", "") or get_config("store_khqr_public_json", "")
    if raw_khqr:
        try:
            parsed_k = json.loads(raw_khqr)
            if isinstance(parsed_k, dict):
                khqr_cfg = parsed_k
        except Exception:
            pass

    if khqr_cfg is not None:
        khqr_cfg["qrEnabled"] = get_config("qr_enabled", DEFAULT_QR_ENABLED) != "0"

    ext_snap = get_external_products_snapshot()
    return {
        "ok": True,
        "version": _get_store_version(),
        "has_custom_products": has_custom_products,
        "products": products,
        "wallet_cfg": wallet_cfg,
        "khqr_cfg": khqr_cfg,
        "qr_enabled": get_config("qr_enabled", DEFAULT_QR_ENABLED) != "0",
        "global_profit_usd": _get_global_profit_usd(),
        "external_sync": {
            "enabled": ext_snap["enabled"],
            "count": ext_snap["count"],
            "last_sync": ext_snap["last_sync"],
            "url": ext_snap["url"],
            "auth_type": ext_snap["auth_type"],
            "markup_pct": ext_snap["markup_pct"],
            "global_profit_usd": ext_snap["global_profit_usd"],
            "has_api_key": ext_snap["has_api_key"],
        },
        "updated_at": get_config("store_updated_at", ""),
    }


def get_public_store_snapshot() -> Dict[str, Any]:
    """
    Live public store snapshot for GET /api/store/public (all users pull from here, no PIN required).
    Returns products=None if Admin has not yet saved custom products and external sync is off.
    """
    ext_snap = get_external_products_snapshot()
    products: Optional[List[Dict[str, Any]]] = None
    if ext_snap["enabled"] and isinstance(ext_snap["products"], list) and len(ext_snap["products"]) > 0:
        products = ext_snap["products"]
    else:
        raw_prods = get_config("products_json", "") or get_config("store_products_json", "")
        if raw_prods:
            try:
                parsed = json.loads(raw_prods)
                if isinstance(parsed, list):
                    products = parsed
            except Exception:
                products = None

    wallet_cfg: Optional[Dict[str, Any]] = None
    raw_wallet = get_config("wallet_cfg_json", "") or get_config("store_wallet_cfg_json", "")
    if raw_wallet:
        try:
            parsed_w = json.loads(raw_wallet)
            if isinstance(parsed_w, dict):
                wallet_cfg = parsed_w
        except Exception:
            pass

    khqr_cfg: Dict[str, Any] = {"qrEnabled": is_qr_enabled()}
    raw_khqr = get_config("khqr_config_json", "") or get_config("store_khqr_public_json", "")
    if raw_khqr:
        try:
            parsed_k = json.loads(raw_khqr)
            if isinstance(parsed_k, dict):
                khqr_cfg = {**parsed_k, "qrEnabled": is_qr_enabled()}
        except Exception:
            pass

    return {
        "ok": True,
        "version": _get_store_version(),
        "products": products,
        "globalProfitUsd": _get_global_profit_usd(),
        "khqrConfig": khqr_cfg,
        "walletCfg": wallet_cfg,
        "externalSyncEnabled": bool(ext_snap["enabled"]),
        "updatedAt": get_config("store_updated_at", ""),
    }


def handle_store_admin_save(payload: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
    """
    Save global Admin store data (products_json, global_profit_usd, khqr_config_json, wallet_cfg_json)
    into SQLite app_config, commit immediately, bump store_version, and log [ADMIN SAVE] to terminal.
    """
    if payload.get("reset") is True:
        prev = _get_store_version()
        now_ms = int(time.time() * 1000)
        version = now_ms if now_ms > prev else prev + 1
        with DB_LOCK:
            conn = get_db()
            conn.executemany(
                "DELETE FROM app_config WHERE key = ?",
                [
                    ("products_json",),
                    ("store_products_json",),
                    ("wallet_cfg_json",),
                    ("store_wallet_cfg_json",),
                    ("khqr_config_json",),
                    ("store_khqr_public_json",),
                    ("store_updated_at",),
                    ("global_profit_usd",),
                    ("ext_api_enabled",),
                    ("ext_products_json",),
                    ("ext_last_sync",),
                ],
            )
            conn.execute(
                "INSERT INTO app_config (key, value) VALUES ('qr_enabled', ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (DEFAULT_QR_ENABLED,),
            )
            conn.execute(
                "INSERT INTO app_config (key, value) VALUES ('store_version', ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (str(version),),
            )
            conn.commit()
        print(f"[ADMIN SAVE] version={version} products=0 (factory_reset)", flush=True)
        log_event(f"[ADMIN SAVE] version={version} products=0 (factory_reset)")
        return 200, {"ok": True, "reset": True, "version": version}

    saved_keys: List[str] = []
    kv_updates: List[Tuple[str, str]] = []
    delete_keys: List[str] = []
    products_count = -1

    raw_profit = payload.get("globalProfitUsd") if "globalProfitUsd" in payload else payload.get("global_profit_usd")
    if raw_profit is not None:
        try:
            p_usd = round(max(0.0, min(10000.0, float(raw_profit))), 2)
            kv_updates.append(("global_profit_usd", f"{p_usd:.2f}"))
            saved_keys.append("global_profit_usd")
        except (ValueError, TypeError):
            return 400, {"ok": False, "error": "Invalid globalProfitUsd"}

    if "products" in payload:
        prods = payload.get("products")
        if prods is None:
            delete_keys.extend(["products_json", "store_products_json"])
            products_count = 0
            saved_keys.append("products_cleared")
        elif isinstance(prods, list):
            encoded_prods = json.dumps(prods, ensure_ascii=False)
            kv_updates.append(("products_json", encoded_prods))
            kv_updates.append(("store_products_json", encoded_prods))
            if get_config("ext_api_enabled", "0") == "1":
                kv_updates.append(("ext_products_json", encoded_prods))
            products_count = len(prods)
            saved_keys.append("products_json")
        else:
            return 400, {"ok": False, "error": "products must be a JSON array or null"}

    raw_khqr = payload.get("khqrConfig") if "khqrConfig" in payload else payload.get("khqr_cfg")
    if isinstance(raw_khqr, dict):
        clean_k = {
            "baseKhqr": str(raw_khqr.get("baseKhqr") or "").strip(),
            "merchantName": str(raw_khqr.get("merchantName") or "Tubstore").strip(),
            "qrEnabled": bool(raw_khqr.get("qrEnabled", False)),
        }
        encoded_k = json.dumps(clean_k, ensure_ascii=False)
        kv_updates.append(("khqr_config_json", encoded_k))
        kv_updates.append(("store_khqr_public_json", encoded_k))
        kv_updates.append(("qr_enabled", "1" if clean_k["qrEnabled"] else "0"))
        saved_keys.append("khqr_config_json")

    raw_wallet = payload.get("walletCfg") if "walletCfg" in payload else payload.get("wallet_cfg")
    if isinstance(raw_wallet, dict):
        clean_w = {
            "binanceId": str(raw_wallet.get("binanceId") or "").strip(),
            "usdtAddress": str(raw_wallet.get("usdtAddress") or "").strip(),
            "supportHandle": str(raw_wallet.get("supportHandle") or "@RomThanun").strip(),
            "channelHandle": str(raw_wallet.get("channelHandle") or "@RomThanun").strip(),
        }
        encoded_w = json.dumps(clean_w, ensure_ascii=False)
        kv_updates.append(("wallet_cfg_json", encoded_w))
        kv_updates.append(("store_wallet_cfg_json", encoded_w))
        saved_keys.append("wallet_cfg_json")

    updated_at = fmt_kh_ts(int(time.time()))
    prev = _get_store_version()
    now_ms = int(time.time() * 1000)
    version = now_ms if now_ms > prev else prev + 1
    kv_updates.append(("store_updated_at", updated_at))
    kv_updates.append(("store_version", str(version)))

    with DB_LOCK:
        conn = get_db()
        for dk in delete_keys:
            conn.execute("DELETE FROM app_config WHERE key = ?", (dk,))
        for k, v in kv_updates:
            conn.execute(
                "INSERT INTO app_config (key, value) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (k, v),
            )
        conn.commit()

    if products_count < 0:
        existing_raw = get_config("products_json", "") or get_config("store_products_json", "")
        try:
            products_count = len(json.loads(existing_raw)) if existing_raw else 0
        except Exception:
            products_count = 0

    print(f"[ADMIN SAVE] version={version} products={products_count}", flush=True)
    log_event(f"[ADMIN SAVE] version={version} products={products_count} keys={','.join(saved_keys) or 'none'}")
    return 200, {
        "ok": True,
        "version": version,
        "products_count": products_count,
        "saved_keys": saved_keys,
        "updated_at": updated_at,
    }


def handle_save_store_data(payload: Dict[str, Any]) -> Tuple[int, Dict[str, Any]]:
    """Persist Admin edits (products, PIN, support/wallet/KHQR config, profit markup) to SQLite app_config."""
    if payload.get("reset") is True:
        with DB_LOCK:
            conn = get_db()
            conn.executemany(
                "DELETE FROM app_config WHERE key = ?",
                [
                    ("store_products_json",),
                    ("store_admin_pin",),
                    ("store_wallet_cfg_json",),
                    ("store_khqr_public_json",),
                    ("store_updated_at",),
                    ("global_profit_usd",),
                    ("ext_api_enabled",),
                    ("ext_products_json",),
                    ("ext_last_sync",),
                ],
            )
            conn.commit()
        set_config("qr_enabled", DEFAULT_QR_ENABLED)
        version = _bump_store_version()
        log_event(f"[STORE DATA RESET] Restored factory defaults in SQLite app_config version={version}")
        return 200, {"ok": True, "reset": True, "version": version}

    saved_keys: List[str] = []

    if "products" in payload:
        prods = payload.get("products")
        if not isinstance(prods, list):
            return 400, {"ok": False, "error": "products must be a JSON array"}
        set_config("store_products_json", json.dumps(prods, ensure_ascii=False))
        saved_keys.append("products")

    if "admin_pin" in payload:
        pin = str(payload.get("admin_pin") or "").strip()
        if len(pin) < 4 or len(pin) > 12:
            return 400, {"ok": False, "error": "admin_pin must be 4-12 characters"}
        set_config("store_admin_pin", pin)
        saved_keys.append("admin_pin")

    if "wallet_cfg" in payload and isinstance(payload.get("wallet_cfg"), dict):
        w = payload["wallet_cfg"]
        clean_w = {
            "binanceId": str(w.get("binanceId") or "").strip(),
            "usdtAddress": str(w.get("usdtAddress") or "").strip(),
            "supportHandle": str(w.get("supportHandle") or "@RomThanun").strip(),
            "channelHandle": str(w.get("channelHandle") or "@RomThanun").strip(),
        }
        set_config("store_wallet_cfg_json", json.dumps(clean_w, ensure_ascii=False))
        saved_keys.append("wallet_cfg")

    if "khqr_cfg" in payload and isinstance(payload.get("khqr_cfg"), dict):
        k = payload["khqr_cfg"]
        clean_k = {
            "baseKhqr": str(k.get("baseKhqr") or "").strip(),
            "merchantName": str(k.get("merchantName") or "Tubstore").strip(),
            "qrEnabled": bool(k.get("qrEnabled", False)),
        }
        set_config("store_khqr_public_json", json.dumps(clean_k, ensure_ascii=False))
        set_config("qr_enabled", "1" if clean_k["qrEnabled"] else "0")
        saved_keys.append("khqr_cfg")

    if "global_profit_usd" in payload:
        try:
            p_usd = round(max(0.0, min(10000.0, float(payload.get("global_profit_usd") or 0))), 2)
            set_config("global_profit_usd", f"{p_usd:.2f}")
            saved_keys.append("global_profit_usd")
        except (ValueError, TypeError):
            pass

    updated_at = fmt_kh_ts(int(time.time()))
    set_config("store_updated_at", updated_at)
    version = _bump_store_version()
    log_event(f"[STORE DATA SAVED] keys={','.join(saved_keys) or 'none'} version={version}")
    return 200, {"ok": True, "saved_keys": saved_keys, "updated_at": updated_at, "version": version}


class TubstoreHandler(SimpleHTTPRequestHandler):
    """Serve static Mini App files alongside Bakong KHQR verification API routes."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def _resolve_cors_origin(self) -> str:
        """Resolve Access-Control-Allow-Origin from ALLOWED_ORIGIN env var (* or comma-separated origins)."""
        cfg = (ALLOWED_ORIGIN or "*").strip()
        if cfg == "*":
            return "*"
        allowed_list = [o.strip().rstrip("/") for o in cfg.split(",") if o.strip()]
        if not allowed_list:
            return "*"
        req_origin = (self.headers.get("Origin") or "").strip().rstrip("/") if self.headers else ""
        if req_origin and req_origin in allowed_list:
            return req_origin
        return allowed_list[0]

    def end_headers(self) -> None:
        if self.path.startswith("/api/"):
            cors_origin = self._resolve_cors_origin()
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
            self.send_header("Pragma", "no-cache")
            self.send_header("Access-Control-Allow-Origin", cors_origin)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS, HEAD")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Admin-Pin")
            self.send_header("Access-Control-Max-Age", "86400")
            if cors_origin != "*":
                self.send_header("Vary", "Origin")
        super().end_headers()

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_HEAD(self) -> None:
        if _is_blocked_sensitive_path(self.path):
            self.send_response(403)
            self.end_headers()
            return
        if self.path.startswith("/api/health") or self.path.startswith("/api/store/public"):
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            return
        super().do_HEAD()

    def _send_json(self, status: int, body: Dict[str, Any]) -> None:
        raw = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self) -> None:
        if _is_blocked_sensitive_path(self.path):
            self._send_json(403, {"ok": False, "error": "Forbidden"})
            return

        if self.path.startswith("/api/store/public"):
            self._send_json(200, get_public_store_snapshot())
            return

        if self.path.startswith("/api/config/public"):
            self._send_json(
                200,
                {
                    "ok": True,
                    "qr_enabled": is_qr_enabled(),
                    "qr_env_configured": bool(_QR_ENV_RAW),
                    "bakong_configured": bool(get_config("bakong_token", "").strip()),
                    "global_profit_usd": _get_global_profit_usd(),
                },
            )
            return

        if self.path.startswith("/pay-aba"):
            if not is_qr_enabled():
                self._send_json(403, {"ok": False, "error": "KHQR is closed (Catalog Mode). Orders go directly to Admin @RomThanun."})
                return
            qs = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            order_id = str((qs.get("order_id") or [""])[0]).strip()
            if not order_id:
                self._send_json(400, {"ok": False, "error": "Missing order_id"})
                return
            with DB_LOCK:
                row = get_db().execute(
                    "SELECT order_id, payable_cents, product_name, khqr_usd FROM pending_orders WHERE order_id = ?",
                    (order_id,),
                ).fetchone()
            if not row:
                self._send_json(404, {"ok": False, "error": "Order not found"})
                return
            r = dict(row)
            payable_amount = r["payable_cents"] / 100.0
            khqr_usd = str(r.get("khqr_usd") or "").strip()
            if not khqr_usd.startswith("000201"):
                khqr_usd = khqr_generator.generate_dynamic_khqr(
                    payable_amount, currency="USD", bill_number=order_id
                )
            aba_deeplink = khqr_generator.build_aba_mobile_deeplink(khqr_usd)
            aba_pay_link = get_config("aba_pay_link", DEFAULT_ABA_PAY_LINK).strip() or DEFAULT_ABA_PAY_LINK
            prod_safe = html.escape(str(r.get("product_name") or "Digital Plan"))
            oid_safe = html.escape(order_id)
            dl_safe = html.escape(aba_deeplink, quote=True)
            pw_safe = html.escape(aba_pay_link, quote=True)
            qr_img_url = f"/api/orders/qr-card?order_id={urllib.parse.quote(order_id, safe='')}"
            html_page = f"""<!DOCTYPE html>
<html lang="km">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ABA Auto Pay — {oid_safe}</title>
  <style>
    body {{ font-family: Arial, sans-serif; background:#0f172a; color:#fff; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0; padding:16px; }}
    .card {{ background:#ffffff; color:#0f172a; max-width:420px; width:100%; border-radius:24px; padding:20px; text-align:center; box-shadow:0 20px 50px rgba(0,0,0,.35); }}
    .btn-aba {{ display:block; background:#005D7C; color:#fff; text-decoration:none; font-weight:800; padding:14px 18px; border-radius:14px; margin-top:14px; font-size:15px; }}
    .btn-pw {{ display:block; background:#E1232E; color:#fff; text-decoration:none; font-weight:700; padding:12px 16px; border-radius:14px; margin-top:10px; font-size:13px; }}
    img {{ width:240px; max-width:100%; border-radius:14px; border:1px solid #e2e8f0; margin-top:14px; }}
  </style>
  <script>
    window.addEventListener('DOMContentLoaded', function() {{
      window.location.href = {json.dumps(aba_deeplink)};
    }});
  </script>
</head>
<body>
  <div class="card">
    <h2 style="margin:0 0 6px;font-size:18px;">💳 ABA Mobile Auto Pay</h2>
    <div style="font-size:13px;color:#475569;">{oid_safe} • {prod_safe}</div>
    <div style="font-size:28px;font-weight:900;color:#0f172a;margin:10px 0;">${payable_amount:.2f} USD</div>
    <a class="btn-aba" href="{dl_safe}">📱 បើក ABA Mobile បង់ប្រាក់ភ្លាម (${payable_amount:.2f})</a>
    <a class="btn-pw" href="{pw_safe}" target="_blank" rel="noopener noreferrer">🔗 បើកតាម ABA PayWay Link</a>
    <img src="{html.escape(qr_img_url, quote=True)}" alt="KHQR {oid_safe}" />
  </div>
</body>
</html>"""
            raw = html_page.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)
            return

        if self.path.startswith("/api/orders/qr-card"):
            if not is_qr_enabled():
                self._send_json(403, {"ok": False, "error": "KHQR is closed (Catalog Mode). Orders go directly to Admin @RomThanun."})
                return
            qs = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            order_id = str((qs.get("order_id") or [""])[0]).strip()
            if not order_id:
                self._send_json(400, {"ok": False, "error": "Missing order_id"})
                return
            with DB_LOCK:
                row = get_db().execute(
                    "SELECT order_id, payable_cents, product_name, khqr_usd FROM pending_orders WHERE order_id = ?",
                    (order_id,),
                ).fetchone()
            if not row:
                self._send_json(404, {"ok": False, "error": "Order not found"})
                return
            r = dict(row)
            payable_amount = r["payable_cents"] / 100.0
            khqr_usd = str(r.get("khqr_usd") or "").strip()
            if not khqr_usd.startswith("000201"):
                khqr_usd = khqr_generator.generate_dynamic_khqr(
                    payable_amount, currency="USD", bill_number=order_id
                )
            png_bytes = receipt_bot.generate_aba_payment_card_png(
                order_id=order_id,
                amount_usd=payable_amount,
                product_name=r.get("product_name") or "Digital Plan",
                khqr_string=khqr_usd,
                to_account=f"{extract_khqr_account_name(khqr_usd)} • ABA Bank",
                exchange_rate=EXCHANGE_RATE,
            )
            self.send_response(200)
            self.send_header("Content-Type", "image/png")
            self.send_header("Content-Length", str(len(png_bytes)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(png_bytes)
            return

        if self.path.startswith("/api/orders/status"):
            qs = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
            order_id = str((qs.get("order_id") or [""])[0]).strip()
            if not order_id:
                self._send_json(400, {"ok": False, "error": "Missing order_id"})
                return
            with DB_LOCK:
                row = get_db().execute(
                    "SELECT order_id, payable_cents, status, matched_trx_id, paid_at "
                    "FROM pending_orders WHERE order_id = ?",
                    (order_id,),
                ).fetchone()
            if not row:
                self._send_json(404, {"ok": False, "error": "Order not found"})
                return
            r = dict(row)
            r["payable_amount"] = round(r["payable_cents"] / 100.0, 2)
            r["ok"] = True
            self._send_json(200, r)
            return

        if self.path.startswith("/api/config/store-data"):
            self._send_json(200, get_store_data_snapshot())
            return

        if self.path.startswith("/api/products/external"):
            self._send_json(200, get_external_products_snapshot())
            return

        if self.path.startswith("/api/debug/payments"):
            if not require_admin_pin(self):
                return
            self._send_json(200, build_debug_snapshot())
            return

        if self.path.startswith("/api/health"):
            self._send_json(
                200,
                {
                    "ok": True,
                    "service": "tubstore-bakong-verification",
                    "bakong_configured": bool(get_config("bakong_token", "").strip()),
                },
            )
            return

        super().do_GET()

    def do_POST(self) -> None:
        try:
            payload = self._read_json()
        except Exception:
            self._send_json(400, {"ok": False, "error": "Invalid JSON body"})
            return

        path = self.path.split("?", 1)[0]
        if path == "/api/orders/manual-create":
            try:
                res = handle_create_manual_order(payload)
                self._send_json(200, res)
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        if path == "/api/telegram/callback":
            cb = payload.get("callback_query") if isinstance(payload.get("callback_query"), dict) else payload
            res = handle_telegram_callback_query(cb)
            self._send_json(200, res)
            return

        if path == "/api/orders/create":
            try:
                res = handle_create_order(payload)
                self._send_json(200, res)
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return

        if path == "/api/orders/verify":
            try:
                status, res = handle_verify_order(payload)
                self._send_json(status, res)
            except Exception as exc:
                self._send_json(500, {"ok": False, "paid": False, "error": str(exc)})
            return

        if path == "/api/admin/verify-pin":
            header_pin = (self.headers.get("X-Admin-Pin") or "").strip() if self.headers else ""
            candidate = payload.get("pin") if "pin" in payload else (payload.get("admin_pin") if "admin_pin" in payload else header_pin)
            if verify_admin_pin_value(candidate):
                self._send_json(200, {"ok": True})
            else:
                self._send_json(401, {"ok": False, "error": "Invalid Admin PIN"})
            return

        if path == "/api/config/admin-pin":
            if not require_admin_pin(self, payload):
                return
            new_pin = str(payload.get("new_pin") or payload.get("newPin") or "").strip()
            if len(new_pin) < 4 or len(new_pin) > 12:
                self._send_json(400, {"ok": False, "error": "New Admin PIN must be 4-12 characters"})
                return
            set_config("admin_pin", new_pin)
            set_config("store_admin_pin", new_pin)
            log_event("[ADMIN PIN UPDATED] Admin security PIN updated in SQLite")
            self._send_json(200, {"ok": True})
            return

        if path == "/api/orders/clear":
            if not require_admin_pin(self, payload):
                return
            with DB_LOCK:
                conn = get_db()
                cur = conn.execute("DELETE FROM pending_orders")
                conn.commit()
            log_event(f"[ORDERS CLEARED] deleted={cur.rowcount}")
            self._send_json(200, {"ok": True, "deleted": cur.rowcount})
            return

        if path == "/api/orders/delete":
            if not require_admin_pin(self, payload):
                return
            order_id = str(payload.get("order_id") or "").strip()
            if not order_id:
                self._send_json(400, {"ok": False, "error": "Missing order_id"})
                return
            with DB_LOCK:
                conn = get_db()
                cur = conn.execute("DELETE FROM pending_orders WHERE order_id = ?", (order_id,))
                conn.commit()
            log_event(f"[ORDER DELETED] order={order_id} deleted={cur.rowcount}")
            self._send_json(200, {"ok": True, "deleted": cur.rowcount})
            return

        if path == "/api/store/admin-save":
            if not require_admin_pin(self, payload):
                return
            try:
                status, res = handle_store_admin_save(payload)
                self._send_json(status, res)
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        if path == "/api/config/store-data":
            if not require_admin_pin(self, payload):
                return
            try:
                status, res = handle_save_store_data(payload)
                self._send_json(status, res)
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        if path == "/api/config/profit":
            if not require_admin_pin(self, payload):
                return
            try:
                status, res = handle_save_global_profit(payload)
                self._send_json(status, res)
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        if path == "/api/config/external-api":
            if not require_admin_pin(self, payload):
                return
            try:
                status, res = handle_sync_external_api(payload)
                self._send_json(status, res)
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        if path in ("/api/config/telegram", "/api/config/payment"):
            if not require_admin_pin(self, payload):
                return
            if payload.get("bot_token"):
                set_config("bot_token", str(payload["bot_token"]).strip())
            if payload.get("chat_id") is not None:
                val = str(payload["chat_id"]).strip() or DEFAULT_ADMIN_CHAT_ID
                set_config("chat_id", val)
            if payload.get("bakong_token") is not None:
                set_config("bakong_token", str(payload["bakong_token"]).strip())
            if "qr_enabled" in payload:
                enabled = bool(payload.get("qr_enabled"))
                set_config("qr_enabled", "1" if enabled else "0")
                _bump_store_version()
                log_event(f"[KHQR STATUS] qr_enabled={enabled}")
            self._send_json(200, {"ok": True, "qr_enabled": get_config("qr_enabled", DEFAULT_QR_ENABLED) != "0", "version": _get_store_version()})
            return

        self._send_json(404, {"ok": False, "error": "Not found"})

    def log_message(self, format: str, *args: Any) -> None:
        return


def sync_telegram_mini_app_menu() -> None:
    """Automatically configure the Telegram Bot Menu Button when PUBLIC_BASE_URL is HTTPS."""
    bot_token = get_config("bot_token", "").strip()
    if not bot_token or not PUBLIC_BASE_URL.startswith("https://"):
        return
    try:
        resp = receipt_bot._telegram_json_post(
            bot_token,
            "setChatMenuButton",
            {
                "menu_button": {
                    "type": "web_app",
                    "text": "🛒 Open Store",
                    "web_app": {"url": PUBLIC_BASE_URL},
                }
            },
        )
        ok = bool(resp and resp.get("ok"))
        log_event(f"[TELEGRAM MINI APP MENU] url={PUBLIC_BASE_URL} ok={ok}")
    except Exception as exc:
        log_event(f"[TELEGRAM MINI APP MENU] failed: {exc}")


def run_server() -> None:
    """Initialize SQLite DB, start Telegram Admin callback poller, and launch HTTP server."""
    init_db()
    sync_telegram_mini_app_menu()
    cb_poller = threading.Thread(target=telegram_callback_poll_loop, daemon=True)
    cb_poller.start()
    bakong_ok = bool(get_config("bakong_token", "").strip())
    qr_on = get_config("qr_enabled", DEFAULT_QR_ENABLED) != "0"
    log_event(
        f"Tubstore Bakong MD5 verification server running on http://localhost:{PORT} "
        f"(bakong_token_configured={bakong_ok}, qr_enabled={qr_on}, admin_chat_id={get_config('chat_id', DEFAULT_ADMIN_CHAT_ID)})"
    )
    httpd = ThreadingHTTPServer(("0.0.0.0", PORT), TubstoreHandler)
    httpd.serve_forever()


if __name__ == "__main__":
    run_server()
