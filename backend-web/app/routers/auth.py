from datetime import datetime
import secrets
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from .. import config
from ..database import db_session
from ..helpers import (
    consume_otp,
    dispatch_otp_email,
    ensure_email_service_ready,
    issue_otp,
    seed_new_user_records,
    serialize_user,
    utc_now,
    validate_phone_for_dial_code,
)
from ..schemas import (
    ForgotPasswordRequest,
    LoginRequest,
    ResendOtpRequest,
    ResetPasswordRequest,
    SignupRequest,
    VerifyOtpRequest,
)
from ..security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from ..services.activity_service import log_user_activity
from ..services.email_service import dispatch_event_email
from ..services.notifications_service import create_admin_notifications
from ..services.realtime_service import publish_admin_event

router = APIRouter(prefix="/auth", tags=["auth"])


def _cookie_security_kwargs() -> dict:
    is_prod = not config.is_dev_env()
    return {
        "httponly": True,
        "samesite": "none" if is_prod else "lax",
        "secure": is_prod,
        "path": "/",
    }


def _set_auth_cookie(response: Response, token: str, remember: bool = False) -> None:
    max_age = 60 * 60 * 24 * (30 if remember else 1)
    response.set_cookie(
        key="paysplit_token",
        value=token,
        max_age=max_age,
        **_cookie_security_kwargs(),
    )


@router.post("/signup", status_code=status.HTTP_201_CREATED)
def signup(payload: SignupRequest, request: Request = None):
    normalized_email = payload.email.strip().lower()
    raw_phone = (payload.phone or "").strip()
    dial_code = (payload.dial_code or "+234").strip() or "+234"
    if raw_phone:
        phone_err = validate_phone_for_dial_code(dial_code, raw_phone)
        if phone_err:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=phone_err,
            )

    ensure_email_service_ready()
    now = utc_now()
    now_iso = now.isoformat()
    created_new_user = False
    target_user_id: int | None = None

    with db_session() as conn:
        existing = conn.execute(
            "SELECT id, is_verified FROM users WHERE email = ?",
            (normalized_email,),
        ).fetchone()

        if existing and existing["is_verified"]:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email or phone number already exists.",
            )

        raw_password = payload.password or secrets.token_urlsafe(24)
        password_hash = hash_password(raw_password)
        has_password = 1 if payload.password else 0

        if existing:
            target_user_id = existing["id"]
            conn.execute(
                """
                UPDATE users
                SET first_name = ?, last_name = ?,
                    phone = CASE WHEN ? != '' THEN ? ELSE phone END,
                    dial_code = CASE WHEN ? != '' THEN ? ELSE dial_code END,
                    password_hash = ?, has_password = ?, password_updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.first_name.strip(),
                    payload.last_name.strip(),
                    raw_phone,
                    raw_phone,
                    raw_phone,
                    dial_code,
                    password_hash,
                    has_password,
                    now.strftime("%d.%m.%Y"),
                    target_user_id,
                ),
            )
        else:
            account_id = f"USER{secrets.randbelow(9000000) + 1000000}"
            cursor = conn.execute(
                """
                INSERT INTO users (
                    first_name, last_name, email, phone, dial_code, password_hash, has_password,
                    account_id, member_since, password_updated_at, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload.first_name.strip(),
                    payload.last_name.strip(),
                    normalized_email,
                    raw_phone if raw_phone else (normalized_email if "@" not in normalized_email else ""),
                    dial_code,
                    password_hash,
                    has_password,
                    account_id,
                    now.strftime("%B %Y"),
                    now.strftime("%d.%m.%Y"),
                    now_iso,
                ),
            )
            created_new_user = True
            target_user_id = cursor.lastrowid
            seed_new_user_records(conn, target_user_id)

        otp_code = issue_otp(conn, normalized_email, "signup")

    try:
        dispatch_otp_email(
            to_email=normalized_email,
            otp_code=otp_code,
            purpose="signup",
            recipient_name=payload.first_name.strip(),
        )
    except HTTPException:
        with db_session() as conn:
            conn.execute(
                "UPDATE otp_codes SET used = 1 WHERE email = ? AND purpose = 'signup' AND code = ?",
                (normalized_email, otp_code),
            )
            if created_new_user and target_user_id is not None:
                conn.execute(
                    "DELETE FROM users WHERE id = ? AND is_verified = 0",
                    (target_user_id,),
                )
        raise

    if created_new_user and target_user_id is not None:
        full_name = f"{payload.first_name.strip()} {payload.last_name.strip()}".strip() or normalized_email
        with db_session() as conn:
            log_user_activity(
                conn,
                user_id=target_user_id,
                category="auth_kyc",
                action="auth.registered",
                description=f"Registered account ({normalized_email})",
                metadata={"email": normalized_email},
                request=request,
                created_at=now_iso,
                publish_realtime=False,
            )
            create_admin_notifications(
                conn,
                title="New User Signup",
                message=f"{full_name} ({normalized_email}) created a PaySplit account.",
                event_type="user.registered",
                action_label="View User",
                action_path=f"/admin/users/{target_user_id}",
                created_at=now_iso,
            )
        publish_admin_event(
            "user.registered",
            user_id=target_user_id,
            data={
                "userId": target_user_id,
                "fullName": full_name,
                "email": normalized_email,
                "createdAt": now_iso,
            },
        )

    response = {
        "message": "Verification code sent.",
        "requiresVerification": True,
        "email": normalized_email,
    }
    if config.is_dev_env():
        response["devOtp"] = otp_code
    return response


@router.post("/verify-otp")
def verify_otp(payload: VerifyOtpRequest, response: Response, request: Request = None):
    normalized_email = payload.email.strip().lower()
    with db_session() as conn:
        user_row = conn.execute(
            "SELECT * FROM users WHERE email = ?",
            (normalized_email,),
        ).fetchone()
        if not user_row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Account not found.",
            )

        if not consume_otp(conn, normalized_email, payload.purpose, payload.code):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired verification code.",
            )

        conn.execute(
            "UPDATE users SET is_verified = 1 WHERE id = ?",
            (user_row["id"],),
        )
        if payload.purpose == "signup":
            dispatch_event_email(
                conn,
                user_id=user_row["id"],
                event_type="welcome",
                event_key=f"welcome:{user_row['id']}",
                is_mandatory=True,
            )
        updated_user = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (user_row["id"],),
        ).fetchone()
        log_user_activity(
            conn,
            user_id=int(user_row["id"]),
            category="auth_kyc",
            action="auth.verified",
            description=f"Verified {payload.purpose} OTP code",
            metadata={"purpose": payload.purpose},
            request=request,
        )

    token = create_access_token(updated_user["id"], updated_user["email"])
    _set_auth_cookie(response, token)
    return {
        "accessToken": token,
        "tokenType": "bearer",
        "user": serialize_user(updated_user),
    }


OTP_RESEND_COOLDOWN_SECONDS = 30


@router.post("/resend-otp")
def resend_otp(payload: ResendOtpRequest):
    normalized_email = payload.email.strip().lower()
    with db_session() as conn:
        user_row = conn.execute(
            "SELECT id, first_name FROM users WHERE email = ?",
            (normalized_email,),
        ).fetchone()
        if not user_row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Account not found.",
            )
        recent_otp = conn.execute(
            """
            SELECT created_at FROM otp_codes
            WHERE email = ? AND purpose = ? AND used = 0
            ORDER BY id DESC LIMIT 1
            """,
            (normalized_email, payload.purpose),
        ).fetchone()
        if recent_otp and recent_otp["created_at"]:
            try:
                elapsed = (utc_now() - datetime.fromisoformat(recent_otp["created_at"])).total_seconds()
                if 0 <= elapsed < OTP_RESEND_COOLDOWN_SECONDS:
                    wait_seconds = max(1, int(OTP_RESEND_COOLDOWN_SECONDS - elapsed))
                    raise HTTPException(
                        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                        detail=f"Please wait {wait_seconds}s before requesting another verification code.",
                    )
            except ValueError:
                pass
        otp_code = issue_otp(conn, normalized_email, payload.purpose)
        recipient_name = user_row["first_name"] or ""

    dispatch_otp_email(
        to_email=normalized_email,
        otp_code=otp_code,
        purpose=payload.purpose,
        recipient_name=recipient_name,
    )

    res = {"message": "A new verification code has been sent."}
    if config.is_dev_env():
        res["devOtp"] = otp_code
    return res


@router.post("/login")
def login(payload: LoginRequest, response: Response, request: Request = None):
    normalized_email = payload.email.strip().lower()
    with db_session() as conn:
        user_row = conn.execute(
            "SELECT * FROM users WHERE email = ?",
            (normalized_email,),
        ).fetchone()

    if not user_row or not verify_password(payload.password, user_row["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not user_row["is_verified"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please verify your email address before signing in.",
        )

    account_status = user_row["account_status"] or "active"
    if account_status != "active":
        detail = (
            "This account has been closed."
            if account_status == "closed"
            else "Your account is currently suspended. Contact support."
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=detail,
        )

    with db_session() as conn:
        log_user_activity(
            conn,
            user_id=int(user_row["id"]),
            category="auth_kyc",
            action="auth.login",
            description="Signed in to PaySplit account",
            metadata={"remember": bool(payload.remember)},
            request=request,
        )

    token = create_access_token(user_row["id"], user_row["email"])
    _set_auth_cookie(response, token, remember=payload.remember)
    return {
        "accessToken": token,
        "tokenType": "bearer",
        "user": serialize_user(user_row),
    }


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest):
    normalized_email = payload.email.strip().lower()
    ensure_email_service_ready()
    dev_otp = None
    recipient_name = ""
    with db_session() as conn:
        user_row = conn.execute(
            "SELECT id, first_name FROM users WHERE email = ?",
            (normalized_email,),
        ).fetchone()
        if user_row:
            recipient_name = user_row["first_name"] or ""
            dev_otp = issue_otp(conn, normalized_email, "reset")

    if dev_otp:
        dispatch_otp_email(
            to_email=normalized_email,
            otp_code=dev_otp,
            purpose="reset",
            recipient_name=recipient_name,
        )

    res = {
        "message": "If an account exists for this email, reset instructions have been sent.",
    }
    if config.is_dev_env() and dev_otp:
        res["devOtp"] = dev_otp
    return res


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, request: Request = None):
    normalized_email = payload.email.strip().lower()
    with db_session() as conn:
        user_row = conn.execute(
            "SELECT id FROM users WHERE email = ?",
            (normalized_email,),
        ).fetchone()
        if not user_row or not consume_otp(conn, normalized_email, "reset", payload.code):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired reset code.",
            )

        conn.execute(
            """
            UPDATE users
            SET password_hash = ?, has_password = 1, password_updated_at = ?
            WHERE id = ?
            """,
            (
                hash_password(payload.new_password),
                utc_now().strftime("%d.%m.%Y"),
                user_row["id"],
            ),
        )
        log_user_activity(
            conn,
            user_id=int(user_row["id"]),
            category="auth_kyc",
            action="auth.password_reset",
            description="Reset account password via verification OTP",
            request=request,
        )
    return {"message": "Password updated successfully. You can now sign in."}


@router.get("/me")
def get_me(current_user: dict = Depends(get_current_user)):
    return {"user": serialize_user(current_user)}


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie("paysplit_token", **_cookie_security_kwargs())
    return {"message": "Signed out successfully."}
