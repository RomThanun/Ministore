#!/usr/bin/env python3
"""
Tubstore Telegram BotFather Auto-Setup Script
---------------------------------------------
Reads TELEGRAM_BOT_TOKEN and PUBLIC_BASE_URL from .env (or environment) and:
  1. Verifies the Bot token (getMe) and prints @username
  2. Sets the persistent Mini App Menu Button (setChatMenuButton)
  3. Registers Bot commands (/start, /store, /support) via setMyCommands
  4. Checks getWebhookInfo so you can confirm polling mode is clean

Usage:
  python deploy/setup_bot.py
  python deploy/setup_bot.py --clear-webhook
"""

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from typing import Any, Dict, Optional

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
if hasattr(sys.stderr, "reconfigure"):
    try:
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_dotenv(env_path: str) -> None:
    """Load key=value pairs from .env without overriding existing environment variables."""
    if not os.path.isfile(env_path):
        return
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


def telegram_api(bot_token: str, method: str, payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Call a Telegram Bot API method using stdlib urllib.request."""
    url = f"https://api.telegram.org/bot{bot_token}/{method}"
    data = json.dumps(payload or {}).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"} if data is not None else {},
        method="POST" if data is not None else "GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"Telegram API {method} failed (HTTP {exc.code}): {body}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Network error calling Telegram API {method}: {exc.reason}") from exc


def main() -> int:
    parser = argparse.ArgumentParser(description="Configure Tubstore Telegram Bot Menu Button & commands.")
    parser.add_argument(
        "--env",
        default=os.path.join(ROOT_DIR, ".env"),
        help="Path to .env file (default: project root .env)",
    )
    parser.add_argument(
        "--menu-text",
        default=None,
        help="Custom Menu Button label (default: '🛒 Open Store' or BOT_MENU_TEXT env var)",
    )
    parser.add_argument(
        "--clear-webhook",
        action="store_true",
        help="Delete any existing webhook so server.py polling works cleanly",
    )
    args = parser.parse_args()

    load_dotenv(args.env)

    bot_token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    public_url = (
        os.environ.get("PUBLIC_BASE_URL", "").strip()
        or os.environ.get("RENDER_EXTERNAL_URL", "").strip()
    ).rstrip("/")
    menu_text = (
        args.menu_text
        or os.environ.get("BOT_MENU_TEXT", "").strip()
        or "🛒 Open Store"
    )

    if not bot_token or ":" not in bot_token:
        print("❌ Missing or invalid TELEGRAM_BOT_TOKEN in .env")
        return 1

    if not public_url or not public_url.startswith("https://"):
        print("❌ Missing or invalid PUBLIC_BASE_URL in .env (Telegram Mini App requires https://yourdomain.com)")
        return 1

    print("============================================================")
    print("🤖 Tubstore Telegram Bot Auto-Setup")
    print(f"   Mini App URL : {public_url}")
    print(f"   Menu Button  : {menu_text}")
    print("============================================================")

    # 1. Verify Bot identity
    me = telegram_api(bot_token, "getMe")
    if not me.get("ok"):
        print(f"❌ getMe failed: {me}")
        return 1
    bot_info = me.get("result") or {}
    username = bot_info.get("username", "")
    first_name = bot_info.get("first_name", "")
    bot_id = bot_info.get("id", "")
    print(f"✅ Connected Bot : @{username} ({first_name}, ID: {bot_id})")

    # 2. Set persistent Mini App Menu Button
    menu_res = telegram_api(
        bot_token,
        "setChatMenuButton",
        {
            "menu_button": {
                "type": "web_app",
                "text": menu_text,
                "web_app": {"url": public_url},
            }
        },
    )
    if menu_res.get("ok"):
        print(f"✅ Menu Button   : Set to {public_url}")
    else:
        print(f"⚠️  setChatMenuButton returned: {menu_res}")

    # 3. Set Bot slash commands
    commands = [
        {"command": "start", "description": "បើកហាង Tubstore Mini App / Open Store"},
        {"command": "store", "description": "មើលបញ្ជីផលិតផល និងតម្លៃ / Browse Digital Catalog"},
        {"command": "support", "description": "ទាក់ទង Admin 24/7 / Contact Support"},
    ]
    cmd_res = telegram_api(bot_token, "setMyCommands", {"commands": commands})
    if cmd_res.get("ok"):
        print("✅ Bot Commands  : /start, /store, /support registered")
    else:
        print(f"⚠️  setMyCommands returned: {cmd_res}")

    # 4. Check (and optionally clear) Webhook status for server.py polling
    if args.clear_webhook:
        del_res = telegram_api(bot_token, "deleteWebhook", {"drop_pending_updates": False})
        print(f"🧹 deleteWebhook : ok={del_res.get('ok')}")

    wh = telegram_api(bot_token, "getWebhookInfo")
    wh_info = wh.get("result") or {}
    wh_url = wh_info.get("url") or ""
    pending = wh_info.get("pending_update_count", 0)
    if wh_url:
        print(f"⚠️  Webhook Status: Active ({wh_url}, pending={pending})")
        print("    Note: server.py uses getUpdates polling. Run with --clear-webhook if you want polling mode.")
    else:
        print(f"✅ Polling Mode  : Clean (no conflicting webhook, pending_updates={pending})")

    print("============================================================")
    print(f"🎉 Done! Open https://t.me/{username} and tap the Menu Button.")
    print("============================================================")
    return 0


if __name__ == "__main__":
    sys.exit(main())
