"""
Tubstore Auto-Receipt Image Generator & Telegram Bot Notification Module.
Generates a crisp, realistic digital ABA-style payment receipt PNG in memory using Pillow
and sends it to Telegram Admin via `sendPhoto` (optionally verified by NBC Bakong MD5 API).
"""

from __future__ import annotations

import hashlib
import html
import io
import json
import os
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from PIL import Image, ImageDraw, ImageFont

import khqr_generator

CAMBODIA_TZ = timezone(timedelta(hours=7))
DEFAULT_ABA_PAY_LINK = "https://link.payway.com.kh/ABAPAYDy588735V"


def _load_font(size: int, bold: bool = False) -> ImageFont.ImageFont:
    """Load a clean sans-serif TrueType font on Windows/Linux with safe fallback."""
    candidates = (
        ["C:/Windows/Fonts/arialbd.ttf", "C:/Windows/Fonts/segoeuib.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]
        if bold
        else ["C:/Windows/Fonts/arial.ttf", "C:/Windows/Fonts/segoeui.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
    )
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except OSError:
                pass
    return ImageFont.load_default()


def generate_aba_receipt_png(
    order_id: str,
    amount_usd: float,
    currency: str = "USD",
    sender_name: str = "Customer",
    product_name: str = "Digital Subscription",
    timestamp: Optional[str] = None,
    trx_id: Optional[str] = None,
    to_account: str = "THANUN ROM (ABA Bank)",
    verify_hash: Optional[str] = None,
    exchange_rate: int = 4100,
) -> bytes:
    """
    Dynamically generate a realistic white ABA-style payment receipt card image (PNG bytes in memory).
    """
    w, h = 720, 960
    img = Image.new("RGB", (w, h), "#EEF2F7")
    draw = ImageDraw.Draw(img)

    usd_val = float(amount_usd)
    khr_str = f"{int(round(usd_val * exchange_rate)):,}"
    now_str = timestamp or datetime.now(CAMBODIA_TZ).strftime("%d/%m/%Y, %H:%M:%S")
    digits_only = "".join(ch for ch in order_id if ch.isdigit()) or "000000"
    final_trx = trx_id or f"AB{digits_only}{datetime.now(CAMBODIA_TZ).strftime('%H%M')}"
    final_hash = verify_hash or (
        "SEC-" + hashlib.md5(f"{order_id}|{sender_name}|{usd_val:.2f}".encode("utf-8")).hexdigest()[:8].upper()
    )

    f_title = _load_font(22, bold=True)
    f_amount = _load_font(50, bold=True)
    f_sub = _load_font(20, bold=False)
    f_label = _load_font(16, bold=True)
    f_sender = _load_font(24, bold=True)
    f_row_k = _load_font(19, bold=True)
    f_row_v = _load_font(19, bold=False)
    f_footer = _load_font(15, bold=True)

    # White receipt card with soft border
    card = [48, 48, w - 48, h - 48]
    draw.rounded_rectangle(card, radius=28, fill="#FFFFFF", outline="#D8E1EB", width=2)

    # Green checkmark circle badge
    cx, cy, r = w // 2, 132, 42
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill="#10B981")
    draw.line([(cx - 18, cy), (cx - 4, cy + 14), (cx + 20, cy - 14)], fill="#FFFFFF", width=7)

    # Status + Amount
    draw.text((w // 2, 198), "PAYMENT CONFIRMED", fill="#059669", font=f_title, anchor="mm")
    amt_main = f"{khr_str} KHR" if currency.upper() == "KHR" else f"${usd_val:.2f} USD"
    amt_alt = f"≈ ${usd_val:.2f} USD" if currency.upper() == "KHR" else f"≈ {khr_str} KHR"
    draw.text((w // 2, 260), amt_main, fill="#0F172A", font=f_amount, anchor="mm")
    draw.text((w // 2, 304), amt_alt, fill="#64748B", font=f_sub, anchor="mm")

    # RECEIVED FROM highlight box
    draw.rounded_rectangle([80, 336, w - 80, 422], radius=14, fill="#F8FAFC", outline="#E2E8F0", width=1)
    draw.text((w // 2, 360), "RECEIVED FROM", fill="#64748B", font=f_label, anchor="mm")
    draw.text((w // 2, 394), str(sender_name or "Customer")[:34], fill="#0F172A", font=f_sender, anchor="mm")

    # Dashed divider
    y_div = 456
    for x in range(82, w - 82, 18):
        draw.line([(x, y_div), (min(x + 10, w - 82), y_div)], fill="#CBD5E1", width=2)

    # Transaction details table
    rows = [
        ("Trx. ID", final_trx),
        ("Reference #", order_id),
        ("To Account", to_account),
        ("Product", str(product_name or "Digital Plan")[:32]),
        ("Transaction Date", now_str),
        ("Verify Hash", final_hash),
    ]
    y = 508
    for key, val in rows:
        draw.text((84, y), key, fill="#64748B", font=f_row_k, anchor="lm")
        draw.text((w - 84, y), str(val), fill="#0F172A", font=f_row_v, anchor="rm")
        y += 58

    draw.text(
        (w // 2, h - 78),
        "Tubstore Official Digital Receipt • Support: @RomThanun",
        fill="#94A3B8",
        font=f_footer,
        anchor="mm",
    )

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def build_sale_alert_caption(
    order_id: str,
    timestamp: str,
    source: str,
    verify_hash: str,
    customer_contact: str = "",
    product_name: str = "",
    amount_usd: Optional[float] = None,
    exchange_rate: int = 4100,
    trx_id: str = "",
    real_sender_name: str = "",
) -> str:
    """Format the Telegram Admin sale alert caption."""
    lines = [
        "🛒 <b>NEW SALE ALERT — Tubstore</b>",
        "━━━━━━━━━━━━━━",
        f"🆔 <b>Order ID:</b> <code>{html.escape(str(order_id))}</code>",
        f"📅 <b>Time:</b> {html.escape(str(timestamp))}",
        f"📱 <b>Source:</b> {html.escape(str(source))}",
        f"🔒 <b>Verify Hash:</b> <code>{html.escape(str(verify_hash))}</code>",
    ]
    if real_sender_name:
        lines.append(f"🏦 <b>ABA Sender:</b> {html.escape(str(real_sender_name))}")
    if trx_id:
        lines.append(f"🧾 <b>Trx. ID:</b> <code>{html.escape(str(trx_id))}</code>")
    if customer_contact:
        lines.append(f"👤 <b>Customer:</b> <code>{html.escape(str(customer_contact))}</code>")
    if product_name:
        lines.append(f"📦 <b>Product:</b> {html.escape(str(product_name))}")
    if amount_usd is not None:
        khr = f"{int(round(float(amount_usd) * exchange_rate)):,}"
        lines.append(f"💰 <b>Total:</b> <b>${float(amount_usd):.2f}</b> ({khr} ៛)")
    return "\n".join(lines)


def send_telegram_receipt_alert(
    bot_token: str,
    chat_id: str,
    order_id: str,
    amount_usd: float,
    currency: str = "USD",
    customer_contact: str = "Customer",
    product_name: str = "Digital Plan",
    timestamp: Optional[str] = None,
    source: str = "Web Browser",
    verify_hash: Optional[str] = None,
    to_account: str = "THANUN ROM (ABA Bank)",
    trx_id: Optional[str] = None,
    real_sender_name: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Generate the digital ABA-style receipt PNG in memory and send it to Telegram Bot `sendPhoto`.
    """
    now_str = timestamp or datetime.now(CAMBODIA_TZ).strftime("%d/%m/%Y, %H:%M:%S")
    final_hash = verify_hash or (
        "SEC-" + hashlib.md5(f"{order_id}|{customer_contact}|{float(amount_usd):.2f}".encode("utf-8")).hexdigest()[:8].upper()
    )
    receipt_sender = (real_sender_name or "").strip() or customer_contact
    png_bytes = generate_aba_receipt_png(
        order_id=order_id,
        amount_usd=amount_usd,
        currency=currency,
        sender_name=receipt_sender,
        product_name=product_name,
        timestamp=now_str,
        trx_id=trx_id,
        to_account=to_account,
        verify_hash=final_hash,
    )
    caption = build_sale_alert_caption(
        order_id=order_id,
        timestamp=now_str,
        source=source,
        verify_hash=final_hash,
        customer_contact=customer_contact,
        product_name=product_name,
        amount_usd=amount_usd,
        trx_id=trx_id or "",
        real_sender_name=real_sender_name or "",
    )

    boundary = f"----TubstoreBoundary{uuid.uuid4().hex}"
    fields: Dict[str, str] = {
        "chat_id": str(chat_id),
        "caption": caption,
        "parse_mode": "HTML",
    }
    fields["reply_markup"] = json.dumps({
        "inline_keyboard": [[{"text": "💬 ទាក់ទងបន្ថែម @RomThanun", "url": "https://t.me/RomThanun"}]]
    })

    body = io.BytesIO()
    for name, value in fields.items():
        body.write(f"--{boundary}\r\n".encode("utf-8"))
        body.write(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode("utf-8"))
        body.write(f"{value}\r\n".encode("utf-8"))

    body.write(f"--{boundary}\r\n".encode("utf-8"))
    body.write(f'Content-Disposition: form-data; name="photo"; filename="{order_id}_receipt.png"\r\n'.encode("utf-8"))
    body.write(b"Content-Type: image/png\r\n\r\n")
    body.write(png_bytes)
    body.write(f"\r\n--{boundary}--\r\n".encode("utf-8"))

    req = urllib.request.Request(
        f"https://api.telegram.org/bot{bot_token.strip()}/sendPhoto",
        data=body.getvalue(),
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _telegram_json_post(bot_token: str, method: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    """Send a JSON POST request to the Telegram Bot API."""
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{bot_token.strip()}/{method}",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _send_telegram_multipart_photo(
    bot_token: str,
    fields: Dict[str, str],
    filename: str,
    png_bytes: bytes,
) -> Dict[str, Any]:
    """Upload an in-memory PNG photo to Telegram Bot `sendPhoto`."""
    boundary = f"----TubstoreBoundary{uuid.uuid4().hex}"
    body = io.BytesIO()
    for name, value in fields.items():
        body.write(f"--{boundary}\r\n".encode("utf-8"))
        body.write(f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode("utf-8"))
        body.write(f"{value}\r\n".encode("utf-8"))

    body.write(f"--{boundary}\r\n".encode("utf-8"))
    body.write(f'Content-Disposition: form-data; name="photo"; filename="{filename}"\r\n'.encode("utf-8"))
    body.write(b"Content-Type: image/png\r\n\r\n")
    body.write(png_bytes)
    body.write(f"\r\n--{boundary}--\r\n".encode("utf-8"))

    req = urllib.request.Request(
        f"https://api.telegram.org/bot{bot_token.strip()}/sendPhoto",
        data=body.getvalue(),
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


def generate_aba_payment_card_png(
    order_id: str,
    amount_usd: float,
    product_name: str,
    khqr_string: str,
    to_account: str = "THANUN ROM • KHQR (All Banks)",
    exchange_rate: int = 4100,
) -> bytes:
    """
    Generate an in-memory 640x860 KHQR Payment Card PNG embedding the exact product price
    compatible with ALL Cambodian banking apps (ABA, ACLEDA, Wing, Bakong, Canadia, etc.).
    """
    import qrcode

    w, h = 640, 860
    img = Image.new("RGB", (w, h), "#EFF3F8")
    draw = ImageDraw.Draw(img)

    usd_val = float(amount_usd)
    khr_str = f"{int(round(usd_val * exchange_rate)):,}"

    f_khqr = _load_font(34, bold=True)
    f_merch = _load_font(16, bold=True)
    f_acc = _load_font(20, bold=True)
    f_amt = _load_font(44, bold=True)
    f_khr = _load_font(19, bold=False)
    f_prod = _load_font(17, bold=True)
    f_foot = _load_font(15, bold=False)
    f_banks = _load_font(14, bold=True)
    f_emblem = _load_font(22, bold=True)

    # Outer white card
    draw.rounded_rectangle([36, 36, w - 36, h - 36], radius=28, fill="#FFFFFF", outline="#D8E1EB", width=2)

    # Red KHQR banner
    draw.rounded_rectangle([36, 36, w - 36, 126], radius=28, fill="#E1232E")
    draw.rectangle([36, 96, w - 36, 126], fill="#E1232E")
    draw.text((w // 2, 82), "KHQR", fill="#FFFFFF", font=f_khqr, anchor="mm")

    # Merchant + Account + Exact Auto Amount
    draw.text((72, 158), "TUBSTORE", fill="#64748B", font=f_merch, anchor="lm")
    draw.text((72, 188), str(to_account)[:40], fill="#0F172A", font=f_acc, anchor="lm")
    draw.text((72, 240), f"${usd_val:.2f} USD", fill="#0F172A", font=f_amt, anchor="lm")
    draw.text((72, 282), f"Approx. {khr_str} KHR", fill="#64748B", font=f_khr, anchor="lm")

    # Dashed divider
    y_div = 314
    for x in range(60, w - 60, 18):
        draw.line([(x, y_div), (min(x + 10, w - 60), y_div)], fill="#CBD5E1", width=2)

    # Crisp Dynamic KHQR code with full 4-module quiet zone for fast all-bank scanning
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=10,
        border=4,
    )
    qr.add_data(khqr_string)
    qr.make(fit=True)
    qr_img = qr.make_image(fill_color="#0F172A", back_color="#FFFFFF").convert("RGB")
    qr_size = 380
    resample = getattr(Image, "Resampling", Image).NEAREST
    qr_img = qr_img.resize((qr_size, qr_size), resample=resample)
    qr_x = (w - qr_size) // 2
    qr_y = 328
    img.paste(qr_img, (qr_x, qr_y))

    # Centered KHQR emblem overlay (compact so high-density readers scan effortlessly)
    cx, cy = w // 2, qr_y + qr_size // 2
    draw.ellipse([cx - 24, cy - 24, cx + 24, cy + 24], fill="#FFFFFF")
    draw.ellipse([cx - 19, cy - 19, cx + 19, cy + 19], fill="#E1232E")
    draw.text((cx, cy), "$", fill="#FFFFFF", font=f_emblem, anchor="mm")

    # Product summary, Reference, & Multi-bank compatibility footer
    safe_prod = "".join(ch if ord(ch) < 128 else " " for ch in str(product_name or "Digital Plan"))
    safe_prod = " ".join(safe_prod.split())[:46] or "Digital Order"
    draw.text((w // 2, 738), safe_prod, fill="#334155", font=f_prod, anchor="mm")
    draw.text((w // 2, 766), f"Ref: {order_id}  |  Auto Price: ${usd_val:.2f}", fill="#64748B", font=f_foot, anchor="mm")
    draw.text((w // 2, 794), "Scan with ABA • ACLEDA • Wing • Bakong & All Banks", fill="#E1232E", font=f_banks, anchor="mm")

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def send_admin_auto_price_payment_card(
    bot_token: str,
    chat_id: str,
    order_id: str,
    amount_usd: float,
    customer_contact: str,
    product_name: str,
    khqr_string: str,
    aba_pay_link: str = DEFAULT_ABA_PAY_LINK,
    to_account: str = "THANUN ROM • ABA Bank",
    exchange_rate: int = 4100,
    auto_pay_url: str = "",
) -> Dict[str, Any]:
    """
    Send the Auto-Priced KHQR Payment Card PNG + pre-filled ABA PayWay link to Admin Telegram.
    """
    usd_val = float(amount_usd)
    khr_str = f"{int(round(usd_val * exchange_rate)):,}"
    clean_contact = str(customer_contact or "Customer").strip()
    pay_link = (aba_pay_link or DEFAULT_ABA_PAY_LINK).strip()

    png_bytes = generate_aba_payment_card_png(
        order_id=order_id,
        amount_usd=usd_val,
        product_name=product_name,
        khqr_string=khqr_string,
        to_account=to_account,
        exchange_rate=exchange_rate,
    )

    caption_lines = [
        f"💳 <b>AUTO ABA QR &amp; LINK — ${usd_val:.2f}</b>",
        "━━━━━━━━━━━━━━",
        f"🆔 <b>Order ID:</b> <code>{html.escape(str(order_id))}</code>",
        f"👤 <b>Customer:</b> <code>{html.escape(clean_contact)}</code>",
        f"📦 <b>Product:</b> {html.escape(str(product_name))}",
        f"💰 <b>Auto Price:</b> <b>${usd_val:.2f}</b> ({khr_str} ៛)",
        f"🔗 <b>ABA Pay Link:</b> {html.escape(pay_link)}",
        "━━━━━━━━━━━━━━",
        "👉 Forward រូប QR ឬចុចប៊ូតុងខាងក្រោមដើម្បីផ្ញើតំណ &amp; តម្លៃទៅភ្ញៀវ រួចចុច <b>«✅ បង់ប្រាក់ជោគជ័យ»</b> ពេលលុយចូល!",
    ]

    auto_pay_link = (auto_pay_url or "").strip() if "auto_pay_url" in locals() else ""
    keyboard = []
    if clean_contact.startswith("@") and len(clean_contact) >= 5:
        handle = clean_contact.lstrip("@").split()[0]
        prefill = urllib.parse.quote(
            f"សួស្តី! សូមទូទាត់ការបញ្ជាទិញ {order_id}\n"
            f"📦 {product_name}\n"
            f"💰 តម្លៃសរុប៖ ${usd_val:.2f} ({khr_str} ៛)\n"
            f"🔗 តំណបង់ប្រាក់ ABA៖ {pay_link}\n"
            f"បង់រួចសូមផ្ញើវិក្កយបត្រមកវិញ 🙏"
        )
        keyboard.append([
            {"text": f"💬 ផ្ញើតំណ ABA & តម្លៃទៅ (@{handle})", "url": f"https://t.me/{handle}?text={prefill}"}
        ])
    if auto_pay_link:
        keyboard.append([
            {"text": f"⚡ បង់ប្រាក់ភ្លាម Auto (${usd_val:.2f})", "url": auto_pay_link}
        ])
    keyboard.append([
        {"text": "🔗 បើកតំណ ABA PayWay", "url": pay_link}
    ])
    keyboard.append([
        {"text": "✅ បង់ប្រាក់ជោគជ័យ (Confirm Paid)", "callback_data": f"confirm_paid:{order_id}"},
        {"text": "❌ បោះបង់ (Cancel)", "callback_data": f"cancel_order:{order_id}"},
    ])

    return _send_telegram_multipart_photo(
        bot_token=bot_token,
        fields={
            "chat_id": str(chat_id),
            "caption": "\n".join(caption_lines),
            "parse_mode": "HTML",
            "reply_markup": json.dumps({"inline_keyboard": keyboard}),
        },
        filename=f"{order_id}_aba_pay_qr.png",
        png_bytes=png_bytes,
    )


def build_buyer_payment_message(
    order_id: str,
    amount_usd: float,
    product_name: str,
    aba_pay_link: str = DEFAULT_ABA_PAY_LINK,
    exchange_rate: int = 4100,
) -> str:
    """Format the clean multi-bank buyer KHQR payment message."""
    usd_val = float(amount_usd)
    khr_str = f"{int(round(usd_val * exchange_rate)):,}"
    pay_link = (aba_pay_link or DEFAULT_ABA_PAY_LINK).strip()
    return (
        f"សួស្តី! សូមទូទាត់ការបញ្ជាទិញ {order_id}\n"
        f"📦 {product_name}\n"
        f"💰 តម្លៃសរុប៖ ${usd_val:.2f} ({khr_str} ៛)\n"
        f"🏦 ស្កេន KHQR បានគ្រប់ធនាគារ (ABA, ACLEDA, Wing, Bakong...)\n"
        f"🔗 តំណបង់ប្រាក់ ABA៖ {pay_link}\n"
        f"បង់រួចសូមផ្ញើវិក្កយបត្រមកវិញ 🙏"
    )


def send_buyer_qr_payment_card(
    bot_token: str,
    buyer_chat_id: str,
    order_id: str,
    amount_usd: float,
    product_name: str,
    khqr_string: str,
    aba_pay_link: str = DEFAULT_ABA_PAY_LINK,
    to_account: str = "THANUN ROM • KHQR (All Banks)",
    exchange_rate: int = 4100,
    auto_pay_url: str = "",
) -> Dict[str, Any]:
    """Send the clean buyer-facing KHQR Payment Card PNG + Auto-Pay link directly to the buyer's DM."""
    usd_val = float(amount_usd)
    pay_link = (aba_pay_link or DEFAULT_ABA_PAY_LINK).strip()
    resolved_auto_url = str(auto_pay_url or "").strip() or (
        khqr_generator.generate_bakong_deeplink(khqr_string) or ""
    )
    png_bytes = generate_aba_payment_card_png(
        order_id=order_id,
        amount_usd=usd_val,
        product_name=product_name,
        khqr_string=khqr_string,
        to_account=to_account,
        exchange_rate=exchange_rate,
    )
    caption = html.escape(
        build_buyer_payment_message(
            order_id=order_id,
            amount_usd=usd_val,
            product_name=product_name,
            aba_pay_link=pay_link,
            exchange_rate=exchange_rate,
        )
    )
    keyboard = []
    if resolved_auto_url:
        keyboard.append([{"text": f"⚡ បង់ប្រាក់ភ្លាម KHQR Auto (${usd_val:.2f}) — គ្រប់ធនាគារ", "url": resolved_auto_url}])
    keyboard.append([{"text": "🔗 បើកតំណ ABA PayWay", "url": pay_link}])
    keyboard.append([{"text": "💬 ទាក់ទងបន្ថែម @RomThanun", "url": "https://t.me/RomThanun"}])
    return _send_telegram_multipart_photo(
        bot_token=bot_token,
        fields={
            "chat_id": str(buyer_chat_id),
            "caption": caption,
            "parse_mode": "HTML",
            "reply_markup": json.dumps({"inline_keyboard": keyboard}),
        },
        filename=f"{order_id}_buyer_khqr.png",
        png_bytes=png_bytes,
    )


def send_manual_unpaid_order_alert(
    bot_token: str,
    chat_id: str,
    order_id: str,
    amount_usd: float,
    customer_contact: str = "",
    product_name: str = "Digital Plan",
    verify_hash: str = "",
    timestamp: Optional[str] = None,
    order_note: str = "",
    source: str = "Web Browser",
    exchange_rate: int = 4100,
    plan_name: str = "",
    buyer_name: str = "",
    buyer_username: str = "",
    buyer_tg_id: str = "",
    **_unused_kwargs: Any,
) -> Dict[str, Any]:
    """
    Send a clean, text-only order notification to Admin Bot for Catalog / Close QR mode.
    Includes auto-captured Telegram Name, @username, and Telegram ID (with 'Web Guest' fallback).
    Does NOT generate KHQR images, does NOT send ABA PayWay links, and does NOT call Bakong API.
    """
    now_str = timestamp or datetime.now(CAMBODIA_TZ).strftime("%d/%m/%Y, %H:%M:%S")
    usd_val = float(amount_usd)
    khr_str = f"{int(round(usd_val * exchange_rate)):,}"

    clean_contact = str(customer_contact or "").strip()
    clean_name = str(buyer_name or "").strip() or (clean_contact if clean_contact and not clean_contact.startswith("@") else "") or "Web Guest"
    raw_uname = str(buyer_username or "").strip()
    if not raw_uname and clean_contact.startswith("@"):
        raw_uname = clean_contact.split()[0]
    clean_handle = raw_uname.lstrip("@").strip()
    formatted_username = f"@{clean_handle}" if clean_handle else ""
    clean_tg_id = str(buyer_tg_id or "").strip()

    clean_product = str(product_name or "Digital Plan").strip()
    clean_plan = str(plan_name or "").strip()
    clean_note = str(order_note or "").strip()

    buyer_name_html = (
        f'<a href="tg://user?id={html.escape(clean_tg_id)}">{html.escape(clean_name)}</a>'
        if clean_tg_id
        else html.escape(clean_name)
    )

    lines = [
        "🛒 <b>NEW ORDER — CATALOG MODE (Direct to Admin)</b>",
        "━━━━━━━━━━━━━━",
        "💬 <i>សូមពិនិត្យការបញ្ជាទិញ និងផ្ញើ QR បង់ប្រាក់ផ្ទាល់ខ្លួនរបស់ Admin ទៅភ្ញៀវ។</i>",
        "━━━━━━━━━━━━━━",
        f"🆔 <b>Order ID:</b> <code>{html.escape(str(order_id))}</code>",
        f"📅 <b>Time:</b> {html.escape(now_str)}",
        f"📱 <b>Source:</b> {html.escape(str(source))}",
        f"👤 <b>Buyer Name:</b> {buyer_name_html}",
    ]
    if formatted_username:
        lines.append(f"✈️ <b>Username:</b> <code>{html.escape(formatted_username)}</code>")
    if clean_tg_id:
        lines.append(f"🔢 <b>Telegram ID:</b> <code>{html.escape(clean_tg_id)}</code>")
    lines.append(f"📦 <b>Product:</b> {html.escape(clean_product)}")
    if clean_plan and clean_plan.lower() not in clean_product.lower():
        lines.append(f"🏷️ <b>Plan:</b> {html.escape(clean_plan)}")
    lines.append(f"💰 <b>Total Price:</b> <b>${usd_val:.2f}</b> ({khr_str} ៛)")
    if clean_note and clean_note != "-":
        lines.append(f"📝 <b>Email / Note:</b> {html.escape(clean_note)}")

    keyboard = []
    if clean_handle and len(clean_handle) >= 4:
        keyboard.append([
            {"text": f"💬 ជជែកជាមួយភ្ញៀវ (@{clean_handle})", "url": f"https://t.me/{clean_handle}"}
        ])
    elif clean_tg_id:
        keyboard.append([
            {"text": f"💬 បើក Profile ភ្ញៀវ ({clean_name[:24]})", "url": f"tg://user?id={clean_tg_id}"}
        ])
    keyboard.append([
        {"text": "✅ បញ្ជាក់បង់ប្រាក់ (Confirm Paid)", "callback_data": f"confirm_paid:{order_id}"},
        {"text": "❌ បោះបង់ (Cancel)", "callback_data": f"cancel_order:{order_id}"},
    ])

    ctrl_res = _telegram_json_post(
        bot_token,
        "sendMessage",
        {
            "chat_id": str(chat_id),
            "text": "\n".join(lines),
            "parse_mode": "HTML",
            "disable_web_page_preview": True,
            "reply_markup": {"inline_keyboard": keyboard},
        },
    )
    ok = bool(ctrl_res and ctrl_res.get("ok"))
    return {"ok": ok, "control_result": ctrl_res}


def send_text_only_order_confirmed(
    bot_token: str,
    chat_id: str,
    order_id: str,
    amount_usd: float,
    customer_contact: str,
    product_name: str,
    trx_id: str = "",
    timestamp: Optional[str] = None,
    exchange_rate: int = 4100,
) -> Dict[str, Any]:
    """Send a clean text-only paid confirmation message (used when QR mode is disabled)."""
    now_str = timestamp or datetime.now(CAMBODIA_TZ).strftime("%d/%m/%Y, %H:%M:%S")
    usd_val = float(amount_usd)
    khr_str = f"{int(round(usd_val * exchange_rate)):,}"
    display_contact = str(customer_contact or "Direct Telegram Chat").strip()
    lines = [
        "✅ <b>ORDER CONFIRMED PAID — Tubstore</b>",
        "━━━━━━━━━━━━━━",
        f"🆔 <b>Order ID:</b> <code>{html.escape(str(order_id))}</code>",
        f"👤 <b>Customer:</b> <code>{html.escape(display_contact)}</code>",
        f"📦 <b>Product:</b> {html.escape(str(product_name or 'Digital Plan'))}",
        f"💰 <b>Paid:</b> <b>${usd_val:.2f}</b> ({khr_str} ៛)",
    ]
    if trx_id:
        lines.append(f"🧾 <b>Ref:</b> <code>{html.escape(str(trx_id))}</code>")
    lines.append(f"🕒 <b>Confirmed:</b> {html.escape(now_str)}")
    return _telegram_json_post(
        bot_token,
        "sendMessage",
        {
            "chat_id": str(chat_id),
            "text": "\n".join(lines),
            "parse_mode": "HTML",
            "disable_web_page_preview": True,
        },
    )


def answer_callback_query(
    bot_token: str,
    callback_query_id: str,
    text: str,
    show_alert: bool = False,
) -> Dict[str, Any]:
    """Acknowledge a Telegram inline keyboard callback button press."""
    return _telegram_json_post(
        bot_token,
        "answerCallbackQuery",
        {
            "callback_query_id": str(callback_query_id),
            "text": str(text)[:200],
            "show_alert": bool(show_alert),
        },
    )


def edit_telegram_message(
    bot_token: str,
    chat_id: str,
    message_id: int,
    text: str,
    reply_markup: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Edit an existing Telegram bot HTML text message (e.g. lock inline buttons after approval)."""
    payload: Dict[str, Any] = {
        "chat_id": str(chat_id),
        "message_id": int(message_id),
        "text": text,
        "parse_mode": "HTML",
    }
    if reply_markup is not None:
        payload["reply_markup"] = reply_markup
    else:
        payload["reply_markup"] = {"inline_keyboard": []}
    return _telegram_json_post(bot_token, "editMessageText", payload)


def edit_telegram_caption(
    bot_token: str,
    chat_id: str,
    message_id: int,
    caption: str,
    reply_markup: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Edit the HTML caption and inline keyboard on an existing Telegram photo alert message."""
    payload: Dict[str, Any] = {
        "chat_id": str(chat_id),
        "message_id": int(message_id),
        "caption": caption,
        "parse_mode": "HTML",
    }
    if reply_markup is not None:
        payload["reply_markup"] = reply_markup
    else:
        payload["reply_markup"] = {"inline_keyboard": []}
    return _telegram_json_post(bot_token, "editMessageCaption", payload)


def answer_inline_query(
    bot_token: str,
    inline_query_id: str,
    results: Any,
    cache_time: int = 5,
) -> Dict[str, Any]:
    """Respond to Telegram inline_query with cached KHQR photos + Image 2 captions."""
    return _telegram_json_post(
        bot_token,
        "answerInlineQuery",
        {
            "inline_query_id": str(inline_query_id),
            "results": results,
            "cache_time": int(cache_time),
            "is_personal": True,
        },
    )


def confirm_order_and_notify(
    bot_token: str,
    chat_id: str,
    order_id: str,
    amount: float,
    currency: str,
    customer_contact: str,
    product_name: str,
    bakong_token: Optional[str] = None,
    khqr_md5: Optional[str] = None,
    timestamp: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Optionally verify payment via NBC Bakong MD5 API before sending the auto-generated receipt PNG.
    """
    if bakong_token and khqr_md5:
        check = khqr_generator.check_bakong_payment_by_md5(
            khqr_md5=khqr_md5,
            bakong_token=bakong_token,
            expected_amount=amount,
            expected_currency=currency,
        )
        if not check.get("paid"):
            return {"ok": False, "verified": False, "reason": check.get("reason", "Payment not confirmed")}

    tg_resp = send_telegram_receipt_alert(
        bot_token=bot_token,
        chat_id=chat_id,
        order_id=order_id,
        amount_usd=amount,
        currency=currency,
        customer_contact=customer_contact,
        product_name=product_name,
        timestamp=timestamp,
    )
    return {"ok": bool(tg_resp.get("ok")), "verified": bool(bakong_token and khqr_md5), "telegram": tg_resp}


if __name__ == "__main__":
    sample_png = generate_aba_receipt_png(
        order_id="ORD-953012",
        amount_usd=4.69,
        currency="USD",
        sender_name="@RomThanun",
        product_name="Gemini Pro (1 Year Invite)",
        timestamp="25/11/2026, 11:05:00",
    )
    with Image.open(io.BytesIO(sample_png)) as im:
        print("Receipt PNG generated:", im.format, im.size, "| bytes:", len(sample_png))
    print("\nSample Caption:\n" + build_sale_alert_caption(
        order_id="ORD-953012",
        timestamp="25/11/2026, 11:05:00",
        source="Web Browser",
        verify_hash="SEC-A1B2C3D4",
    ))
