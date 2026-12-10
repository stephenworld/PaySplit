import calendar
from datetime import datetime, timedelta, timezone
import secrets
import sqlite3
from fastapi import HTTPException

from . import config
from .database import DEFAULT_NOTIFICATION_PREFS
from .security import generate_otp_code
from .services.email_service import (
    EmailDeliveryError,
    logger as email_logger,
    send_otp_email,
    validate_email_config,
)

RULE_COLORS = [
    "#33A7F5",
    "#2DD4BF",
    "#1E293B",
    "#0C4A6E",
    "#1D4ED8",
    "#38BDF8",
]


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def utc_iso() -> str:
    return utc_now().isoformat()


def format_display_timestamp(iso_str: str) -> str:
    try:
        dt = datetime.fromisoformat(iso_str)
    except ValueError:
        return iso_str
    return dt.strftime("%b %d, %Y | %I:%M%p")


def format_long_timestamp(iso_str: str) -> str:
    try:
        dt = datetime.fromisoformat(iso_str)
    except ValueError:
        return iso_str
    return dt.strftime("%b %d, %Y at %I:%M %p")


def format_short_date(iso_str: str) -> str:
    try:
        dt = datetime.fromisoformat(iso_str)
    except ValueError:
        return iso_str
    return dt.strftime("%b %d %Y")


def mask_account_number(account_number: str) -> str:
    if not account_number:
        return "Pending KYC"
    if len(account_number) <= 4:
        return account_number
    return f"*****{account_number[-4:]}"


PHONE_RULES_BY_DIAL_CODE = {
    "+234": (10, 11, "Nigeria"),
    "+1": (10, 10, "United States"),
    "+44": (10, 11, "United Kingdom"),
    "+233": (9, 10, "Ghana"),
    "+254": (9, 10, "Kenya"),
}


def validate_phone_for_dial_code(dial_code: str, phone: str) -> str | None:
    digits = "".join(ch for ch in (phone or "") if ch.isdigit())
    clean_code = (dial_code or "").strip()
    if clean_code in PHONE_RULES_BY_DIAL_CODE:
        min_len, max_len, label = PHONE_RULES_BY_DIAL_CODE[clean_code]
        if len(digits) < min_len or len(digits) > max_len:
            range_str = f"{min_len}" if min_len == max_len else f"{min_len}–{max_len}"
            return f"Enter a valid {label} phone number ({range_str} digits)."
        return None
    if len(digits) < 7 or len(digits) > 15:
        return "Please provide a valid mobile phone number (7–15 digits)."
    return None


def serialize_user(row: sqlite3.Row | dict) -> dict:
    data = dict(row)
    first = data["first_name"]
    last = data["last_name"]
    initials = f"{(first[:1] or 'P').upper()}{(last[:1] or 'S').upper()}"
    onboarding_completed = bool(data["onboarding_completed"])
    raw_kyc = data.get("kyc_status") or ("approved" if onboarding_completed else "not_started")
    if onboarding_completed and raw_kyc == "not_started":
        raw_kyc = "approved"
    if onboarding_completed or raw_kyc in ("approved", "pending_review"):
        kyc_step = 2
    elif raw_kyc == "in_progress":
        kyc_step = 2 if data.get("kyc_id_last4") else 1
    elif (data.get("phone") or "").strip():
        kyc_step = 1
    else:
        kyc_step = 0
    return {
        "id": data["id"],
        "firstName": first,
        "lastName": last,
        "email": data["email"],
        "phone": data["phone"],
        "dialCode": data["dial_code"],
        "isVerified": bool(data["is_verified"]),
        "role": data.get("role") or "user",
        "accountStatus": data.get("account_status") or "active",
        "kycStatus": raw_kyc,
        "kycStep": kyc_step,
        "kycIdLast4": data.get("kyc_id_last4") or "",
        "kycLegalName": data.get("kyc_legal_name") or "",
        "accountId": data["account_id"],
        "tier": data["tier"],
        "memberSince": data["member_since"],
        "accountNumber": data["account_number"],
        "maskedAccountNumber": mask_account_number(data["account_number"]),
        "bankName": data["bank_name"],
        "avatarUrl": data["avatar_url"],
        "avatarInitials": initials,
        "hasPassword": bool(data.get("has_password", 0)),
        "passwordLastUpdated": data["password_updated_at"],
        "onboardingCompleted": onboarding_completed,
        "country": data["country"],
        "kycRegion": data["kyc_region"],
        "kycMethod": data["kyc_method"],
    }


def serialize_wallet(row: sqlite3.Row | dict) -> dict:
    data = dict(row)
    balance = float(data["balance"])
    target = float(data["target_amount"])
    progress = min(100, round((balance / target) * 100)) if target > 0 else 0
    return {
        "id": data["id"],
        "name": data["name"],
        "category": data["category"],
        "description": data.get("description") or "",
        "balance": balance,
        "totalAllocated": float(data["total_allocated"]),
        "totalMovedBack": float(data["total_moved_back"]),
        "targetAmount": target,
        "progressPercent": progress,
        "accent": data["accent"],
        "createdAt": format_short_date(data["created_at"]),
        "lastModified": format_short_date(data["updated_at"]),
    }


def serialize_beneficiary(row: sqlite3.Row | dict) -> dict:
    data = dict(row)
    return {
        "id": data["id"],
        "name": data["name"],
        "bankName": data["bank_name"],
        "accountNumber": data["account_number"],
        "category": data["category"],
        "narration": data["narration"],
        "status": data["status"],
        "totalAllocated": float(data["total_allocated"]),
        "nextSplit": data["next_split"] or "Pending schedule",
        "lastModified": format_short_date(data["updated_at"]),
    }


def serialize_split_rule(row: sqlite3.Row | dict) -> dict:
    data = dict(row)
    return {
        "id": data["id"],
        "name": data["name"],
        "priority": data["priority"],
        "destinationType": data["destination_type"],
        "walletId": data["wallet_id"],
        "beneficiaryId": data["beneficiary_id"],
        "destination": data["destination_label"],
        "method": data["method"],
        "value": float(data["value"]),
        "status": data["status"],
        "color": data["color"],
        "dateCreated": format_display_timestamp(data["created_at"]),
    }


def serialize_transaction(row: sqlite3.Row | dict) -> dict:
    data = dict(row)
    return {
        "id": data["id"],
        "reference": data["reference"],
        "destination": data["destination"],
        "recipientLabel": data["recipient_label"],
        "destinationType": data["destination_type"],
        "type": data["type"],
        "direction": data["direction"],
        "category": data["category"],
        "status": data["status"],
        "amount": float(data["amount"]),
        "walletId": data["wallet_id"],
        "beneficiaryId": data["beneficiary_id"],
        "executionId": data.get("execution_id"),
        "isTest": bool(data.get("is_test", 0)),
        "providerRef": data.get("provider_ref") or "",
        "failureReason": data.get("failure_reason") or "",
        "retryCount": int(data.get("retry_count") or 0),
        "lastRetryAt": data.get("last_retry_at"),
        "date": format_display_timestamp(data["created_at"]),
        "timestamp": format_long_timestamp(data["created_at"]),
        "createdAt": data["created_at"],
    }


def seed_new_user_records(conn: sqlite3.Connection, user_id: int) -> None:
    now_iso = utc_iso()
    conn.execute(
        """
        INSERT INTO salary_profiles (user_id, updated_at)
        VALUES (?, ?)
        """,
        (user_id, now_iso),
    )

    conn.executemany(
        """
        INSERT INTO notification_preferences (user_id, channel, pref_key, label, enabled)
        VALUES (?, ?, ?, ?, ?)
        """,
        [
            (user_id, channel, pref_key, label, enabled)
            for channel, pref_key, label, enabled in DEFAULT_NOTIFICATION_PREFS
        ],
    )

    conn.execute(
        """
        INSERT INTO notifications (user_id, message, action_label, action_path, created_at)
        VALUES (?, ?, ?, ?, ?)
        """,
        (
            user_id,
            "Welcome to PaySplit! Complete your KYC onboarding to unlock automated salary partitions.",
            "View",
            "/dashboard/onboarding",
            now_iso,
        ),
    )


def issue_otp(conn: sqlite3.Connection, email: str, purpose: str) -> str:
    now = utc_now()
    code = generate_otp_code()
    conn.execute(
        "UPDATE otp_codes SET used = 1 WHERE email = ? AND purpose = ? AND used = 0",
        (email.lower(), purpose),
    )
    conn.execute(
        """
        INSERT INTO otp_codes (email, purpose, code, expires_at, used, created_at)
        VALUES (?, ?, ?, ?, 0, ?)
        """,
        (
            email.lower(),
            purpose,
            code,
            (now + timedelta(minutes=15)).isoformat(),
            now.isoformat(),
        ),
    )
    if config.is_dev_env():
        print(f"[PaySplit DEV OTP] purpose={purpose} email={email} code={code}")
    return code


def ensure_email_service_ready() -> None:
    """Fail fast in non-dev environments if Brevo email configuration is invalid."""
    if config.is_dev_env():
        return
    issues = validate_email_config()
    if issues:
        email_logger.error(
            "Brevo email service misconfigured in %s: %s",
            config.PAYSPLIT_ENV,
            "; ".join(issues),
        )
        raise HTTPException(
            status_code=503,
            detail="Email verification service is not properly configured on the server.",
        )


def dispatch_otp_email(
    *,
    to_email: str,
    otp_code: str,
    purpose: str = "signup",
    recipient_name: str = "",
) -> bool:
    """Send an OTP email and translate delivery errors into HTTPExceptions."""
    try:
        return send_otp_email(
            to_email=to_email,
            otp_code=otp_code,
            purpose=purpose,
            recipient_name=recipient_name,
        )
    except EmailDeliveryError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=exc.detail,
        ) from exc


def consume_otp(
    conn: sqlite3.Connection,
    email: str,
    purpose: str,
    code: str,
) -> bool:
    row = conn.execute(
        """
        SELECT * FROM otp_codes
        WHERE email = ? AND purpose = ? AND used = 0
        ORDER BY id DESC
        LIMIT 1
        """,
        (email.lower(), purpose),
    ).fetchone()

    if not row:
        return False

    if datetime.fromisoformat(row["expires_at"]) < utc_now():
        return False

    if not secrets.compare_digest(row["code"], code.strip()):
        return False

    conn.execute("UPDATE otp_codes SET used = 1 WHERE id = ?", (row["id"],))
    return True


def compute_rule_amount(rule: dict | sqlite3.Row, monthly_salary: float) -> float:
    val = float(rule["value"])
    if rule["method"] == "percentage":
        return round((monthly_salary * val) / 100.0, 2)
    return val


def parse_payday_day(expected_payday: str) -> int | None:
    digits = "".join(ch for ch in (expected_payday or "") if ch.isdigit())
    if not digits:
        return None
    day = int(digits)
    if day < 1 or day > 31:
        return None
    return day


def compute_next_expected_date(expected_payday: str, now: datetime | None = None) -> str:
    """Compute the next estimated salary/split date, clamping to shorter month lengths."""
    day = parse_payday_day(expected_payday)
    if day is None:
        return expected_payday or "-"
    ref = now or utc_now()
    last_day_this_month = calendar.monthrange(ref.year, ref.month)[1]
    candidate_day = min(day, last_day_this_month)
    candidate = ref.replace(day=candidate_day)
    if candidate.date() < ref.date():
        next_month = 1 if ref.month == 12 else ref.month + 1
        next_year = ref.year + 1 if ref.month == 12 else ref.year
        last_day_next_month = calendar.monthrange(next_year, next_month)[1]
        candidate = ref.replace(
            year=next_year,
            month=next_month,
            day=min(day, last_day_next_month),
        )
    return candidate.strftime("%b %d, %Y")


def generate_account_number(conn: sqlite3.Connection) -> str:
    for _ in range(10):
        candidate = f"10{secrets.randbelow(10**8):08d}"
        exists = conn.execute(
            "SELECT 1 FROM users WHERE account_number = ?",
            (candidate,),
        ).fetchone()
        if not exists:
            return candidate
    return f"10{secrets.randbelow(10**8):08d}"
