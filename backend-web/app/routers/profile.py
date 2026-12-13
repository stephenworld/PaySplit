import base64
from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile, status

from .. import config
from ..database import db_session
from ..helpers import (
    compute_next_expected_date,
    parse_payday_day,
    serialize_user,
    serialize_wallet,
    utc_iso,
    utc_now,
    validate_phone_for_dial_code,
)
from ..schemas import (
    ChangePasswordRequest,
    CloseAccountRequest,
    NotificationPrefsUpdateRequest,
    ProfileUpdateRequest,
    SupportRequest,
)
from ..security import get_current_user, hash_password, verify_password
from ..services.activity_service import log_user_activity
from ..services.realtime_service import publish_user_event
from ..services.support_service import create_support_ticket

router = APIRouter(prefix="/profile", tags=["profile"])

ALLOWED_IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp"}
MAX_AVATAR_BYTES = 2 * 1024 * 1024


def _load_notification_prefs(conn, user_id: int) -> dict:
    rows = conn.execute(
        """
        SELECT channel, pref_key, label, enabled
        FROM notification_preferences
        WHERE user_id = ?
        ORDER BY id ASC
        """,
        (user_id,),
    ).fetchall()
    grouped = {"push": [], "sms": [], "email": []}
    for row in rows:
        grouped.setdefault(row["channel"], []).append(
            {
                "id": row["pref_key"],
                "label": row["label"],
                "enabled": bool(row["enabled"]),
            }
        )
    return grouped


@router.get("")
def get_profile(current_user: dict = Depends(get_current_user)):
    user_id = current_user["id"]
    with db_session() as conn:
        salary_row = conn.execute(
            "SELECT * FROM salary_profiles WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        wallet_rows = conn.execute(
            "SELECT * FROM wallets WHERE user_id = ? ORDER BY id DESC LIMIT 4",
            (user_id,),
        ).fetchall()
        prefs = _load_notification_prefs(conn, user_id)

    salary = dict(salary_row) if salary_row else {}
    return {
        "user": serialize_user(current_user),
        "salaryIncome": {
            "employer": salary.get("employer", ""),
            "currency": salary.get("currency", "NGN"),
            "monthlySalary": float(salary.get("monthly_salary", 0)),
            "expectedPayday": salary.get("expected_payday", "28th"),
        },
        "notificationPrefs": prefs,
        "wallets": [serialize_wallet(w) for w in wallet_rows],
    }


@router.patch("")
def update_profile(
    payload: ProfileUpdateRequest,
    request: Request = None,
    current_user: dict = Depends(get_current_user),
):
    if payload.phone.strip():
        phone_error = validate_phone_for_dial_code(payload.dial_code, payload.phone)
        if phone_error:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=phone_error,
            )
    if parse_payday_day(payload.expected_payday) is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Expected payday must be between the 1st and 31st day of the month.",
        )

    now_iso = utc_iso()
    user_id = current_user["id"]
    normalized_email = payload.email.strip().lower()
    estimated_next = compute_next_expected_date(payload.expected_payday.strip())

    with db_session() as conn:
        conflict = conn.execute(
            "SELECT id FROM users WHERE email = ? AND id != ?",
            (normalized_email, user_id),
        ).fetchone()
        if conflict:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This email address is already in use by another account.",
            )

        conn.execute(
            """
            UPDATE users
            SET first_name = ?, last_name = ?, email = ?, dial_code = ?, phone = ?
            WHERE id = ?
            """,
            (
                payload.first_name.strip(),
                payload.last_name.strip(),
                normalized_email,
                payload.dial_code.strip(),
                payload.phone.strip(),
                user_id,
            ),
        )
        conn.execute(
            """
            UPDATE salary_profiles
            SET employer = ?, currency = ?, monthly_salary = ?, expected_payday = ?, next_split_run = ?, updated_at = ?
            WHERE user_id = ?
            """,
            (
                payload.employer.strip(),
                payload.currency.strip().upper(),
                payload.monthly_salary,
                payload.expected_payday.strip(),
                estimated_next,
                now_iso,
                user_id,
            ),
        )
        updated_user = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        log_user_activity(
            conn,
            user_id=user_id,
            category="auth_kyc",
            action="profile.updated",
            description="Updated profile and salary settings",
            metadata={
                "employer": payload.employer.strip(),
                "currency": payload.currency.strip().upper(),
                "monthlySalary": payload.monthly_salary,
            },
            request=request,
            created_at=now_iso,
        )

    publish_user_event(user_id, "data.changed", data={"resource": "profile"})
    return {
        "user": serialize_user(updated_user),
        "salaryIncome": {
            "employer": payload.employer.strip(),
            "currency": payload.currency.strip().upper(),
            "monthlySalary": payload.monthly_salary,
            "expectedPayday": payload.expected_payday.strip(),
        },
    }


@router.post("/avatar")
async def upload_avatar(
    request: Request = None,
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Only PNG, JPEG, or WebP images are supported.",
        )

    raw_bytes = await file.read()
    if len(raw_bytes) > MAX_AVATAR_BYTES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Profile photo must be smaller than 2 MB.",
        )

    encoded = base64.b64encode(raw_bytes).decode("ascii")
    data_url = f"data:{file.content_type};base64,{encoded}"

    with db_session() as conn:
        conn.execute(
            "UPDATE users SET avatar_url = ? WHERE id = ?",
            (data_url, current_user["id"]),
        )
        updated = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (current_user["id"],),
        ).fetchone()
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="auth_kyc",
            action="profile.avatar_updated",
            description="Updated profile photo",
            request=request,
        )

    publish_user_event(int(current_user["id"]), "data.changed", data={"resource": "profile"})
    return {"user": serialize_user(updated)}


@router.put("/notifications")
def update_notification_preferences(
    payload: NotificationPrefsUpdateRequest,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]
    with db_session() as conn:
        for item in payload.preferences:
            conn.execute(
                """
                UPDATE notification_preferences
                SET enabled = ?
                WHERE user_id = ? AND channel = ? AND pref_key = ?
                """,
                (1 if item.enabled else 0, user_id, payload.channel, item.pref_key),
            )
        prefs = _load_notification_prefs(conn, user_id)

    publish_user_event(user_id, "data.changed", data={"resource": "notifications"}, notify_admins=False)
    return {"notificationPrefs": prefs}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    request: Request = None,
    current_user: dict = Depends(get_current_user),
):
    if current_user.get("has_password"):
        if not payload.current_password or not verify_password(
            payload.current_password, current_user["password_hash"]
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect.",
            )

    updated_date = utc_now().strftime("%d.%m.%Y")
    with db_session() as conn:
        conn.execute(
            "UPDATE users SET password_hash = ?, has_password = 1, password_updated_at = ? WHERE id = ?",
            (hash_password(payload.new_password), updated_date, current_user["id"]),
        )
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="auth_kyc",
            action="profile.password_changed",
            description="Changed account password",
            request=request,
        )

    return {"passwordLastUpdated": updated_date, "hasPassword": True}


@router.post("/support", status_code=status.HTTP_201_CREATED)
def submit_support_request(
    payload: SupportRequest,
    request: Request = None,
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        return create_support_ticket(
            conn,
            user=current_user,
            subject=payload.subject,
            category=payload.category,
            message=payload.message,
            request=request,
        )


@router.post("/close-account")
def close_account(
    payload: CloseAccountRequest,
    response: Response,
    current_user: dict = Depends(get_current_user),
):
    if payload.confirmation.strip().upper() != "CLOSE":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Type CLOSE to confirm permanent account closure.",
        )

    if current_user.get("has_password"):
        if not payload.password or not verify_password(
            payload.password, current_user["password_hash"]
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Password confirmation failed.",
            )

    user_id = current_user["id"]
    now_iso = utc_iso()
    with db_session() as conn:
        pending = conn.execute(
            "SELECT COUNT(*) AS cnt FROM transactions WHERE user_id = ? AND status IN ('Pending', 'Processing')",
            (user_id,),
        ).fetchone()
        if pending and pending["cnt"] > 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Cannot close your account while pending transactions are still settling.",
            )

        conn.execute(
            "UPDATE split_rules SET status = 'paused', updated_at = ? WHERE user_id = ? AND status = 'active'",
            (now_iso, user_id),
        )
        conn.execute(
            "UPDATE users SET account_status = 'closed', closed_at = ? WHERE id = ?",
            (now_iso, user_id),
        )

    is_prod = not config.is_dev_env()
    response.delete_cookie(
        "paysplit_token",
        httponly=True,
        samesite="none" if is_prod else "lax",
        secure=is_prod,
        path="/",
    )
    return {"closed": True, "message": "Account closed. Financial records remain archived per compliance policy."}
