from fastapi import APIRouter, Depends, HTTPException, status

from .. import config
from ..database import db_session
from ..helpers import (
    consume_otp,
    dispatch_otp_email,
    generate_account_number,
    issue_otp,
    mask_account_number,
    serialize_user,
    utc_iso,
    validate_phone_for_dial_code,
)
from ..schemas import (
    IdentityInitiateRequest,
    IdentityVerifyOtpRequest,
    LivenessVerifyRequest,
    ProfileBasicsRequest,
)
from ..security import get_current_user
from ..services.email_service import dispatch_event_email

router = APIRouter(prefix="/onboarding", tags=["onboarding"])


@router.put("/profile-basics")
def update_profile_basics(
    payload: ProfileBasicsRequest,
    current_user: dict = Depends(get_current_user),
):
    phone_error = validate_phone_for_dial_code(payload.dial_code, payload.phone)
    if phone_error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=phone_error,
        )

    with db_session() as conn:
        conn.execute(
            """
            UPDATE users
            SET country = ?, dial_code = ?, phone = ?,
                kyc_status = CASE WHEN kyc_status = 'not_started' THEN 'in_progress' ELSE kyc_status END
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
    legal_name = (payload.legal_name or "").strip()
    dob = (payload.date_of_birth or "").strip()
    address = (payload.residential_address or "").strip()

    if payload.region == "nigeria":
        if payload.method not in ("bvn", "nin"):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Select BVN or NIN for Nigeria identity verification.",
            )
        if not cleaned.isdigit() or len(cleaned) != 11:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"{payload.method.upper()} must be exactly 11 digits.",
            )
    else:
        if not legal_name or not dob or not address:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Legal name, date of birth, and residential address are required for international verification.",
            )
        if len(cleaned) < 6:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Enter a valid document number.",
            )

    with db_session() as conn:
        conn.execute(
            """
            UPDATE users
            SET kyc_region = ?, kyc_method = ?, kyc_id_last4 = ?,
                kyc_legal_name = ?, kyc_dob = ?, kyc_address = ?,
                kyc_status = 'in_progress'
            WHERE id = ?
            """,
            (
                payload.region,
                payload.method,
                cleaned[-4:],
                legal_name,
                dob,
                address,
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
    region = current_user.get("kyc_region") or "nigeria"

    with db_session() as conn:
        if region == "international":
            conn.execute(
                """
                UPDATE users
                SET kyc_status = 'pending_review',
                    onboarding_completed = 0
                WHERE id = ?
                """,
                (current_user["id"],),
            )
            conn.execute(
                """
                UPDATE notifications
                SET message = 'Your international KYC submission is pending compliance review.'
                WHERE user_id = ? AND action_path = '/dashboard/onboarding'
                """,
                (current_user["id"],),
            )
            dispatch_event_email(
                conn,
                user_id=current_user["id"],
                event_type="verification_result",
                event_key=f"kyc_result:{current_user['id']}:pending_review",
                details={"kycStatus": "pending_review"},
                is_mandatory=True,
            )
        else:
            account_number = current_user["account_number"] or generate_account_number(conn)
            conn.execute(
                """
                UPDATE users
                SET onboarding_completed = 1,
                    kyc_status = 'approved',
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
            dispatch_event_email(
                conn,
                user_id=current_user["id"],
                event_type="verification_result",
                event_key=f"kyc_result:{current_user['id']}:approved",
                details={
                    "kycStatus": "approved",
                    "maskedAccountNumber": mask_account_number(account_number),
                },
                is_mandatory=True,
            )
        updated = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (current_user["id"],),
        ).fetchone()

    return {"user": serialize_user(updated)}
