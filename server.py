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
import html
import json
import os
import random
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, Optional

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
PUBLIC_BASE_URL = os.environ.get("PUBLIC_BASE_URL", "").strip().rstrip("/")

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
        }
        for k, v in defaults.items():
            conn.execute(
                "INSERT OR IGNORE INTO app_config (key, value) VALUES (?, ?)",
                (k, v),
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


class TubstoreHandler(SimpleHTTPRequestHandler):
    """Serve static Mini App files alongside Bakong KHQR verification API routes."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def end_headers(self) -> None:
        if self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
            self.send_header("Pragma", "no-cache")
        super().end_headers()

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
        if self.path.startswith("/api/config/public"):
            self._send_json(
                200,
                {
                    "ok": True,
                    "qr_enabled": is_qr_enabled(),
                    "qr_env_configured": bool(_QR_ENV_RAW),
                    "bakong_configured": bool(get_config("bakong_token", "").strip()),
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

        if self.path.startswith("/api/debug/payments"):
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

        if path == "/api/orders/clear":
            with DB_LOCK:
                conn = get_db()
                cur = conn.execute("DELETE FROM pending_orders")
                conn.commit()
            log_event(f"[ORDERS CLEARED] deleted={cur.rowcount}")
            self._send_json(200, {"ok": True, "deleted": cur.rowcount})
            return

        if path == "/api/orders/delete":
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

        if path in ("/api/config/telegram", "/api/config/payment"):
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
                log_event(f"[KHQR STATUS] qr_enabled={enabled}")
            self._send_json(200, {"ok": True, "qr_enabled": get_config("qr_enabled", DEFAULT_QR_ENABLED) != "0"})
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
