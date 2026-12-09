import secrets
from fastapi import APIRouter, Depends, HTTPException, Response, status

from ..config import PAYSPLIT_ENV
from ..database import db_session
from ..helpers import (
    consume_otp,
    issue_otp,
    seed_new_user_records,
    serialize_user,
    utc_iso,
    utc_now,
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

router = APIRouter(prefix="/auth", tags=["auth"])


def _set_auth_cookie(response: Response, token: str, remember: bool = False) -> None:
    max_age = 60 * 60 * 24 * (30 if remember else 1)
    is_prod = PAYSPLIT_ENV == "production"
    response.set_cookie(
        key="paysplit_token",
        value=token,
        httponly=True,
        samesite="none" if is_prod else "lax",
        secure=is_prod,
        max_age=max_age,
    )


@router.post("/signup", status_code=status.HTTP_201_CREATED)
def signup(payload: SignupRequest):
    normalized_email = payload.email.strip().lower()
    now = utc_now()
    now_iso = now.isoformat()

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
            conn.execute(
                """
                UPDATE users
                SET first_name = ?, last_name = ?, password_hash = ?, has_password = ?, password_updated_at = ?
                WHERE id = ?
                """,
                (
                    payload.first_name.strip(),
                    payload.last_name.strip(),
                    password_hash,
                    has_password,
                    now.strftime("%d.%m.%Y"),
                    existing["id"],
                ),
            )
        else:
            account_id = f"USER{secrets.randbelow(9000000) + 1000000}"
            cursor = conn.execute(
                """
                INSERT INTO users (
                    first_name, last_name, email, phone, password_hash, has_password,
                    account_id, member_since, password_updated_at, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload.first_name.strip(),
                    payload.last_name.strip(),
                    normalized_email,
                    normalized_email if "@" not in normalized_email else "",
                    password_hash,
                    has_password,
                    account_id,
                    now.strftime("%B %Y"),
                    now.strftime("%d.%m.%Y"),
                    now_iso,
                ),
            )
            seed_new_user_records(conn, cursor.lastrowid)

        otp_code = issue_otp(conn, normalized_email, "signup")

    response = {
        "message": "Verification code sent.",
        "requiresVerification": True,
        "email": normalized_email,
    }
    if PAYSPLIT_ENV == "development":
        response["devOtp"] = otp_code
    return response


@router.post("/verify-otp")
def verify_otp(payload: VerifyOtpRequest, response: Response):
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
        updated_user = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (user_row["id"],),
        ).fetchone()

    token = create_access_token(updated_user["id"], updated_user["email"])
    _set_auth_cookie(response, token)
    return {
        "accessToken": token,
        "tokenType": "bearer",
        "user": serialize_user(updated_user),
    }


@router.post("/resend-otp")
def resend_otp(payload: ResendOtpRequest):
    normalized_email = payload.email.strip().lower()
    with db_session() as conn:
        user_row = conn.execute(
            "SELECT id FROM users WHERE email = ?",
            (normalized_email,),
        ).fetchone()
        if not user_row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Account not found.",
            )
        otp_code = issue_otp(conn, normalized_email, payload.purpose)

    res = {"message": "A new verification code has been sent."}
    if PAYSPLIT_ENV == "development":
        res["devOtp"] = otp_code
    return res


@router.post("/login")
def login(payload: LoginRequest, response: Response):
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
    dev_otp = None
    with db_session() as conn:
        user_row = conn.execute(
            "SELECT id FROM users WHERE email = ?",
            (normalized_email,),
        ).fetchone()
        if user_row:
            dev_otp = issue_otp(conn, normalized_email, "reset")

    res = {
        "message": "If an account exists for this email, reset instructions have been sent.",
    }
    if PAYSPLIT_ENV == "development" and dev_otp:
        res["devOtp"] = dev_otp
    return res


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest):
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
    return {"message": "Password updated successfully. You can now sign in."}


@router.get("/me")
def get_me(current_user: dict = Depends(get_current_user)):
    return {"user": serialize_user(current_user)}


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie("paysplit_token")
    return {"message": "Signed out successfully."}
