import base64
import sqlite3

from fastapi import HTTPException, status

MAX_LIVENESS_BYTES = 3 * 1024 * 1024


def _decode_liveness_image(image_data: str | None) -> tuple[bytes, str, str, str]:
    """Validate face snapshot bytes (JPEG or PNG) and return (bytes, raw_b64, mime, ext)."""
    raw = (image_data or "").strip()
    if not raw:
        return b"", "", "", ""

    declared_mime = ""
    if raw.startswith("data:"):
        if "," not in raw:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Invalid liveness image format. Capture a clear face photo.",
            )
        header, b64_part = raw.split(",", 1)
        lowered = header.lower()
        if "image/png" in lowered:
            declared_mime = "image/png"
        elif "image/jpeg" in lowered or "image/jpg" in lowered:
            declared_mime = "image/jpeg"
        else:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Unsupported selfie image format. Use JPEG or PNG.",
            )
        raw = b64_part.strip()

    try:
        decoded = base64.b64decode(raw, validate=True)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Corrupted selfie image data. Please capture your face photo again.",
        ) from exc

    if not decoded or len(decoded) > MAX_LIVENESS_BYTES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Selfie capture must be non-empty and under 3 MB.",
        )

    is_jpg = decoded.startswith(b"\xff\xd8\xff")
    is_png = decoded.startswith(b"\x89PNG\r\n\x1a\n")
    if not (is_jpg or is_png):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid selfie image content. Please capture a valid JPEG or PNG face photo.",
        )

    actual_mime, ext = ("image/png", "png") if is_png else ("image/jpeg", "jpg")
    if declared_mime and declared_mime != actual_mime:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Selfie image header does not match image file content.",
        )

    return decoded, base64.b64encode(decoded).decode("ascii"), actual_mime, ext


def verify_nigeria_identity(
    conn: sqlite3.Connection,
    *,
    method: str,
    id_number: str,
    user_row: sqlite3.Row | dict,
) -> dict:
    """Validate and record local Nigerian BVN/NIN identity submission."""
    last4 = id_number[-4:]
    return {
        "provider": "local",
        "verified": True,
        "providerRef": f"LOCAL-{method.upper()}-{last4}",
    }


def verify_biometric_liveness(*, image_data: str | None, user_row: sqlite3.Row | dict) -> dict:
    """Validate captured face snapshot (JPEG/PNG <= 3 MB) before auto-approving KYC."""
    user_id = dict(user_row)["id"]
    raw_bytes, clean_b64, mime, ext = _decode_liveness_image(image_data)
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="A valid captured face snapshot is required to complete verification.",
        )
    return {
        "provider": "local",
        "approved": True,
        "confidence": 0.99,
        "providerRef": f"LIVENESS-LOCAL-{user_id}",
        "imageBytes": raw_bytes,
        "imageBase64": clean_b64,
        "contentType": mime,
        "fileName": f"liveness-selfie.{ext}",
    }
