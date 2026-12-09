from fastapi import APIRouter, Depends, HTTPException, status

from .. import config
from ..database import db_session
from ..helpers import (
    consume_otp,
    dispatch_otp_email,
    generate_account_number,
    issue_otp,
    serialize_user,
    utc_iso,
)
from ..schemas import (
    IdentityInitiateRequest,
    IdentityVerifyOtpRequest,
    LivenessVerifyRequest,
    ProfileBasicsRequest,
)
from ..security import get_current_user

router = APIRouter(prefix="/onboarding", tags=["onboarding"])


@router.put("/profile-basics")
def update_profile_basics(
    payload: ProfileBasicsRequest,
    current_user: dict = Depends(get_current_user),
):
    digits = "".join(ch for ch in payload.phone if ch.isdigit())
    if len(digits) < 7:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Please provide a valid mobile phone number.",
        )

    with db_session() as conn:
        conn.execute(
            """
            UPDATE users
            SET country = ?, dial_code = ?, phone = ?
            WHERE id = ?
            """,
            (
                payload.country.strip(),
                payload.dial_code.strip(),
                payload.phone.strip(),
                current_user["id"],
            ),
        )
        updated = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (current_user["id"],),
        ).fetchone()

    return {"user": serialize_user(updated)}


@router.post("/identity/initiate")
def initiate_identity_verification(
    payload: IdentityInitiateRequest,
    current_user: dict = Depends(get_current_user),
):
    cleaned = payload.id_number.strip()
    if payload.region == "nigeria" and (not cleaned.isdigit() or len(cleaned) != 11):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"{payload.method.upper()} must be exactly 11 digits.",
        )

    with db_session() as conn:
        conn.execute(
            """
            UPDATE users
            SET kyc_region = ?, kyc_method = ?, kyc_id_last4 = ?
            WHERE id = ?
            """,
            (
                payload.region,
                payload.method,
                cleaned[-4:],
                current_user["id"],
            ),
        )
        otp_code = issue_otp(conn, current_user["email"], "kyc")

    dispatch_otp_email(
        to_email=current_user["email"],
        otp_code=otp_code,
        purpose="kyc",
        recipient_name=current_user["first_name"] or "",
    )

    res = {"message": "Verification OTP sent to your registered email."}
    if config.is_dev_env():
        res["devOtp"] = otp_code
    return res


@router.post("/identity/verify-otp")
def verify_identity_otp(
    payload: IdentityVerifyOtpRequest,
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        if not consume_otp(conn, current_user["email"], "kyc", payload.code):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired KYC verification code.",
            )
    return {"verified": True}


@router.post("/liveness")
def complete_liveness_verification(
    payload: LivenessVerifyRequest,
    current_user: dict = Depends(get_current_user),
):
    now_iso = utc_iso()
    with db_session() as conn:
        account_number = current_user["account_number"] or generate_account_number(conn)
        conn.execute(
            """
            UPDATE users
            SET onboarding_completed = 1,
                tier = 'Tier 2',
                account_number = ?,
                bank_name = 'Providus Bank / PaySplit',
                kyc_verified_at = ?
            WHERE id = ?
            """,
            (account_number, now_iso, current_user["id"]),
        )
        conn.execute(
            """
            UPDATE notifications
            SET is_read = 1
            WHERE user_id = ? AND action_path = '/dashboard/onboarding'
            """,
            (current_user["id"],),
        )
        updated = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (current_user["id"],),
        ).fetchone()

    return {"user": serialize_user(updated)}
