"""
ABA / Bakong Dynamic KHQR Generator (EMVCo Standard - Cambodia)
Generates Dynamic KHQR payloads and PNG / Base64 QR images from a base static ABA KHQR string.
"""

from __future__ import annotations

import base64
import hashlib
import io
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, Optional, Union

BASE_STATIC_KHQR = (
    "00020101021129450016abaakhppxxx@abaa01090108041820208ABA Bank"
    "40600006abaP2P0112DFD2EE6CC7F4020901080418203090108041810404Dual"
    "5204599953031165802KH5910THANUN ROM6010Phnom Penh6304C6D2"
)

CURRENCY_CODES = {
    "USD": "840",
    "KHR": "116",
}


def calculate_crc16_ccitt_false(payload: str) -> str:
    """Compute 4-char uppercase hex CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF)."""
    crc = 0xFFFF
    for byte in payload.encode("utf-8"):
        crc ^= byte << 8
        for _ in range(8):
            if crc & 0x8000:
                crc = ((crc << 1) ^ 0x1021) & 0xFFFF
            else:
                crc = (crc << 1) & 0xFFFF
    return f"{crc:04X}"


def _strip_tlv_tag(qr_body: str, target_tag: str) -> str:
    """Safely remove an EMVCo TLV tag from a QR body without touching other fields."""
    idx = 0
    parts = []
    total = len(qr_body)
    while idx + 4 <= total:
        tag = qr_body[idx : idx + 2]
        len_str = qr_body[idx + 2 : idx + 4]
        if not len_str.isdigit():
            return qr_body
        length = int(len_str)
        end = idx + 4 + length
        if end > total:
            return qr_body
        if tag != target_tag:
            parts.append(qr_body[idx:end])
        idx = end
    return "".join(parts) if idx == total else qr_body


def parse_tlv_tags(qr_string: str) -> Dict[str, str]:
    """Parse top-level EMVCo TLV tags into a dictionary {tag: value}."""
    s = str(qr_string or "").strip()
    tags: Dict[str, str] = {}
    idx = 0
    total = len(s)
    while idx + 4 <= total:
        tag = s[idx : idx + 2]
        len_str = s[idx + 2 : idx + 4]
        if not len_str.isdigit():
            break
        length = int(len_str)
        end = idx + 4 + length
        if end > total:
            break
        tags[tag] = s[idx + 4 : end]
        idx = end
    return tags


def generate_dynamic_khqr(
    amount: Union[int, float],
    currency: str = "USD",
    base_qr: str = BASE_STATIC_KHQR,
    bill_number: Optional[str] = None,
    expire_seconds: int = 3600,
) -> str:
    """
    Convert the base static KHQR string into a 100% NBC-compliant Dynamic KHQR string
    compatible across ALL Cambodian banking apps (ABA, ACLEDA, Wing, Bakong, Canadia, etc.)
    with exact checkout amount, optional Bill Number (Tag 62-01), and mandatory Tag 99 timestamps.
    """
    numeric_amount = float(amount)
    if numeric_amount <= 0:
        raise ValueError("Amount must be greater than 0.")

    curr = currency.strip().upper()
    if curr not in CURRENCY_CODES:
        raise ValueError("Currency must be 'USD' or 'KHR'.")

    # Strip existing CRC suffix (6304XXXX) if present
    crc_idx = base_qr.rfind("6304")
    if crc_idx != -1 and len(base_qr) - crc_idx == 8:
        qr_body = base_qr[:crc_idx]
    else:
        qr_body = base_qr

    # 1. Switch Point of Initiation Method from Static (010211) to Dynamic (010212)
    if "010211" in qr_body:
        qr_body = qr_body.replace("010211", "010212", 1)
    elif "010212" not in qr_body:
        raise ValueError("Invalid base KHQR: missing Tag 01 initiation method.")

    # Strip ABA-proprietary Tag 40 (abaP2P) & stale Tag 99 so universal NBC Bakong Tag 29 routes all banks
    qr_body = _strip_tlv_tag(qr_body, "40")
    qr_body = _strip_tlv_tag(qr_body, "99")

    # 2. Set Tag 53 Currency Code (5303840 for USD, 5303116 for KHR)
    target_tag53 = f"5303{CURRENCY_CODES[curr]}"
    qr_body, replaced_53 = re.subn(r"5303(?:116|840)", target_tag53, qr_body, count=1)
    if replaced_53 == 0:
        raise ValueError("Invalid base KHQR: missing Tag 53 currency code.")

    # 3. Format amount and build Tag 54
    if curr == "USD":
        amount_str = f"{numeric_amount:.2f}"
    else:
        amount_str = str(int(round(numeric_amount)))

    tag_54 = f"54{len(amount_str):02d}{amount_str}"

    # Remove any existing Tag 54 before inserting immediately prior to 5802KH
    qr_body = _strip_tlv_tag(qr_body, "54")
    if "5802KH" not in qr_body:
        raise ValueError("Invalid base KHQR: missing '5802KH' country tag.")

    qr_body = qr_body.replace("5802KH", f"{tag_54}5802KH", 1)

    # 4. Append EMVCo Additional Data Field Tag 62 (Subtag 01 = Bill Number) for per-order unique MD5
    if bill_number:
        clean_bill = re.sub(r"[^A-Za-z0-9_-]", "", str(bill_number).strip())[:25]
        if clean_bill:
            qr_body = _strip_tlv_tag(qr_body, "62")
            sub_01 = f"01{len(clean_bill):02d}{clean_bill}"
            qr_body += f"62{len(sub_01):02d}{sub_01}"

    # 5. Append mandatory NBC Bakong Dynamic Timestamp Tag 99 (Subtag 00 created ms, 01 expires ms)
    now_ms = int(time.time() * 1000)
    exp_ms = now_ms + max(60, int(expire_seconds)) * 1000
    tag_99_val = f"0013{now_ms}0113{exp_ms}"
    qr_body += f"99{len(tag_99_val):02d}{tag_99_val}"

    # 6. Append 6304 and compute CRC-16/CCITT-FALSE
    payload_for_crc = f"{qr_body}6304"
    checksum = calculate_crc16_ccitt_false(payload_for_crc)
    return f"{payload_for_crc}{checksum}"


def validate_standard_khqr(khqr_string: str) -> Dict[str, Any]:
    """Validate that a Dynamic KHQR string satisfies NBC KHQR interoperability requirements."""
    s = str(khqr_string or "").strip()
    errors = []
    if len(s) < 20 or "6304" not in s[-8:]:
        return {"valid": False, "errors": ["Missing trailing Tag 63 CRC-16"], "tags": {}}

    expected_crc = calculate_crc16_ccitt_false(s[:-4])
    actual_crc = s[-4:].upper()
    if actual_crc != expected_crc:
        errors.append(f"CRC mismatch: got {actual_crc}, expected {expected_crc}")

    tags = parse_tlv_tags(s)
    if tags.get("00") != "01":
        errors.append("Tag 00 must be '01'")
    if tags.get("01") != "12":
        errors.append("Tag 01 must be '12' (Dynamic KHQR)")
    if not (tags.get("29") or tags.get("30")):
        errors.append("Missing Tag 29 or 30 Merchant Account Info")
    if "40" in tags:
        errors.append("Proprietary ABA Tag 40 must not be present")
    if tags.get("53") not in ("840", "116"):
        errors.append("Tag 53 currency must be 840 (USD) or 116 (KHR)")
    try:
        if float(tags.get("54") or "0") <= 0:
            errors.append("Tag 54 amount must be > 0")
    except ValueError:
        errors.append("Tag 54 amount is non-numeric")
    if tags.get("58") != "KH":
        errors.append("Tag 58 country code must be 'KH'")
    if not tags.get("59") or not tags.get("60"):
        errors.append("Missing Merchant Name (59) or City (60)")
    tag_99 = tags.get("99", "")
    sub_99 = parse_tlv_tags(tag_99)
    if not (len(sub_99.get("00", "")) == 13 and sub_99["00"].isdigit() and len(sub_99.get("01", "")) == 13 and sub_99["01"].isdigit()):
        errors.append("Tag 99 must contain valid 13-digit ms timestamps (subtags 00 & 01)")

    return {"valid": len(errors) == 0, "errors": errors, "tags": tags}


def generate_khqr_png_bytes(
    amount: Union[int, float],
    currency: str = "USD",
    box_size: int = 10,
    border: int = 4,
    base_qr: str = BASE_STATIC_KHQR,
) -> bytes:
    """Generate a Dynamic KHQR QR code image as PNG bytes (for Telegram Bot or API)."""
    try:
        import qrcode
        from PIL import Image  # noqa: F401
    except ImportError as exc:
        raise ImportError(
            "Both 'qrcode' and 'Pillow' are required. Install via: pip install qrcode pillow"
        ) from exc

    khqr_str = generate_dynamic_khqr(amount=amount, currency=currency, base_qr=base_qr)

    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=box_size,
        border=border,
    )
    qr.add_data(khqr_str)
    qr.make(fit=True)

    img = qr.make_image(fill_color="#0F172A", back_color="#FFFFFF").convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def generate_khqr_base64(
    amount: Union[int, float],
    currency: str = "USD",
    data_uri: bool = True,
    box_size: int = 10,
    border: int = 4,
    base_qr: str = BASE_STATIC_KHQR,
) -> str:
    """Generate a Dynamic KHQR QR code image encoded as Base64 (optional data URI)."""
    png_bytes = generate_khqr_png_bytes(
        amount=amount,
        currency=currency,
        box_size=box_size,
        border=border,
        base_qr=base_qr,
    )
    b64 = base64.b64encode(png_bytes).decode("ascii")
    return f"data:image/png;base64,{b64}" if data_uri else b64


def render_khqr_string_to_base64(
    khqr_string: str,
    box_size: int = 8,
    border: int = 4,
) -> str:
    """Encode an exact Dynamic KHQR string (never an MD5 hash) into a PNG data URI."""
    payload = str(khqr_string or "").strip()
    if not payload.startswith("000201"):
        raise ValueError("Invalid KHQR payload: must start with '000201'.")
    import qrcode

    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=box_size,
        border=border,
    )
    qr.add_data(payload)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0F172A", back_color="#FFFFFF").convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def get_khqr_md5(khqr_string: str) -> str:
    """Compute the 32-character lowercase MD5 hash used by NBC Bakong transaction lookup."""
    return hashlib.md5(khqr_string.encode("utf-8")).hexdigest().lower()


def build_aba_mobile_deeplink(khqr_string: str) -> str:
    """Build custom abamobilebank:// deep link that opens ABA Mobile directly to Pay confirmation."""
    clean_qr = str(khqr_string or "").strip()
    return f"abamobilebank://ababank.com?type=payway&qrcode={urllib.parse.quote(clean_qr, safe='')}"


def generate_bakong_deeplink(
    khqr_string: str,
    app_name: str = "Tubstore",
    callback_url: str = "https://t.me/RomThanun",
    timeout: int = 8,
) -> Optional[str]:
    """
    Call NBC Bakong Open API (`generate_deeplink_by_qr`) to convert an exact Dynamic KHQR
    into a shareable HTTPS Auto-Pay shortLink pre-filled with exact product amount.
    """
    clean_qr = str(khqr_string or "").strip()
    if not clean_qr.startswith("000201"):
        return None

    url = "https://api-bakong.nbc.gov.kh/v1/generate_deeplink_by_qr"
    body = json.dumps(
        {
            "qr": clean_qr,
            "sourceInfo": {
                "appIconUrl": "https://bakong.nbc.gov.kh/images/logo.svg",
                "appName": app_name,
                "appDeepLinkCallback": callback_url,
            },
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        if payload.get("responseCode") == 0 and isinstance(payload.get("data"), dict):
            return str(payload["data"].get("shortLink") or "").strip() or None
    except Exception:
        pass
    return None


def check_bakong_payment_by_md5(
    khqr_md5: str,
    bakong_token: str,
    expected_amount: Optional[float] = None,
    expected_currency: Optional[str] = None,
    timeout: int = 10,
) -> Dict[str, Any]:
    """
    Query NBC Bakong OpenAPI (`check_transaction_by_md5`) to verify actual bank payment.
    Requires a valid Bakong Developer Bearer token on your backend server.
    """
    clean_md5 = str(khqr_md5 or "").strip().lower()
    clean_token = str(bakong_token or "").strip()
    if not clean_token or not clean_md5:
        return {
            "paid": False,
            "verified": False,
            "http_status": None,
            "auth_error": False,
            "response_code": None,
            "reason": "Missing Bakong token or MD5",
            "data": None,
        }

    url = "https://api-bakong.nbc.gov.kh/v1/check_transaction_by_md5"
    body = json.dumps({"md5": clean_md5}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Authorization": f"Bearer {clean_token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            http_status = resp.status
            payload = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_body = ""
        try:
            err_body = exc.read().decode("utf-8", errors="ignore")
        except Exception:
            pass
        return {
            "paid": False,
            "verified": False,
            "http_status": exc.code,
            "auth_error": exc.code in (401, 403),
            "response_code": None,
            "reason": f"Bakong HTTP {exc.code}: {err_body or exc.reason}",
            "data": None,
        }
    except urllib.error.URLError as exc:
        return {
            "paid": False,
            "verified": False,
            "http_status": None,
            "auth_error": False,
            "response_code": None,
            "reason": f"Network/API error: {exc}",
            "data": None,
        }

    resp_code = payload.get("responseCode")
    if resp_code != 0 or not payload.get("data"):
        return {
            "paid": False,
            "verified": False,
            "http_status": http_status,
            "auth_error": False,
            "response_code": resp_code,
            "reason": payload.get("responseMessage") or "Transaction not found yet",
            "data": payload.get("data"),
        }

    tx = payload["data"]
    if expected_amount is not None:
        paid_amt = float(tx.get("amount", 0))
        if paid_amt + 1e-6 < float(expected_amount):
            return {
                "paid": False,
                "verified": False,
                "http_status": http_status,
                "auth_error": False,
                "response_code": resp_code,
                "reason": f"Amount mismatch: expected {expected_amount}, got {paid_amt}",
                "data": tx,
            }

    if expected_currency is not None:
        paid_curr = str(tx.get("currency", "")).upper()
        if paid_curr and paid_curr != expected_currency.strip().upper():
            return {
                "paid": False,
                "verified": False,
                "http_status": http_status,
                "auth_error": False,
                "response_code": resp_code,
                "reason": f"Currency mismatch: expected {expected_currency}, got {paid_curr}",
                "data": tx,
            }

    return {
        "paid": True,
        "verified": True,
        "http_status": http_status,
        "auth_error": False,
        "response_code": resp_code,
        "reason": "Verified by NBC Bakong",
        "data": tx,
    }


if __name__ == "__main__":
    usd_qr = generate_dynamic_khqr(4.50, "USD")
    khr_qr = generate_dynamic_khqr(18450, "KHR")
    print("USD ($4.50) KHQR:", usd_qr)
    print("USD MD5:", get_khqr_md5(usd_qr))
    print("KHR (18,450) KHQR:", khr_qr)
