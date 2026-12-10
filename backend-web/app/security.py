from datetime import datetime, timedelta, timezone
import secrets
import bcrypt
from fastapi import Depends, HTTPException, Request, status
import jwt

from .config import ACCESS_TOKEN_EXPIRE_MINUTES, JWT_ALGORITHM, SECRET_KEY
from .database import db_session


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    if not password_hash:
        return False
    return bcrypt.checkpw(
        plain_password.encode("utf-8"),
        password_hash.encode("utf-8"),
    )


def create_access_token(user_id: int, email: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "email": email,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)).timestamp()),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=JWT_ALGORITHM)


def generate_otp_code() -> str:
    return f"{secrets.randbelow(1000000):06d}"


def _extract_token(request: Request) -> str | None:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.lower().startswith("bearer "):
        return auth_header.split(" ", 1)[1].strip()
    cookie_token = request.cookies.get("paysplit_token")
    return cookie_token or None


def get_current_user(request: Request) -> dict:
    token = _extract_token(request)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
        )

    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[JWT_ALGORITHM])
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        ) from exc

    with db_session() as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()

    if not row:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
        )
    account_status = row["account_status"] or "active"
    if account_status != "active":
        detail = (
            "This account has been closed."
            if account_status == "closed"
            else "Your account is suspended. Please contact support."
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=detail,
        )
    return dict(row)


def is_user_financially_eligible(current_user: dict) -> tuple[bool, str]:
    """Check whether a user meets verification and KYC requirements for financial execution."""
    if not current_user.get("is_verified"):
        return False, "Verify your email address before performing financial actions."
    if (current_user.get("account_status") or "active") != "active":
        return False, "Your account is suspended. Please contact support."

    require_kyc = True
    with db_session() as conn:
        row = conn.execute(
            "SELECT require_kyc_for_splits FROM platform_settings WHERE id = 1"
        ).fetchone()
        if row is not None:
            require_kyc = bool(row["require_kyc_for_splits"])

    if require_kyc:
        kyc_ok = (
            current_user.get("kyc_status") == "approved"
            or bool(current_user.get("onboarding_completed"))
        )
        if not kyc_ok or not current_user.get("account_number"):
            return (
                False,
                "Complete KYC identity verification and salary account provisioning to unlock financial actions.",
            )

    return True, ""


def require_financial_eligibility(
    current_user: dict = Depends(get_current_user),
) -> dict:
    """Enforce verified KYC and active account eligibility on restricted financial routes."""
    eligible, reason = is_user_financially_eligible(current_user)
    if not eligible:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=reason,
        )
    return current_user


def require_admin(current_user: dict = Depends(get_current_user)) -> dict:
    """Enforce admin or super_admin role verified freshly against the database."""
    if current_user.get("role") not in {"admin", "super_admin"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges are required for this action.",
        )
    return current_user
