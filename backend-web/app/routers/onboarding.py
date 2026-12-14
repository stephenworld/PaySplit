import base64
from datetime import date
from pathlib import Path
from typing import Literal
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile, status

from .. import config
from ..database import db_session
from ..helpers import (
    consume_otp,
    dispatch_otp_email,
    issue_otp,
    mask_account_number,
    serialize_kyc_document,
    serialize_user,
    utc_iso,
    validate_phone_for_dial_code,
)
from ..schemas import (
    IdentityInitiateRequest,
    IdentityVerifyOtpRequest,
    LivenessVerifyRequest,
    OnboardingProgressRequest,
    ProfileBasicsRequest,
)
from ..security import get_current_user
from ..services.activity_service import log_user_activity
from ..services.email_service import dispatch_event_email
from ..services.notifications_service import (
    create_admin_notifications,
    create_notification,
)
from ..services.kyc_service import (
    verify_biometric_liveness,
    verify_nigeria_identity,
)
from ..services.paystack_service import provision_user_dva
from ..services.realtime_service import publish_user_event

router = APIRouter(prefix="/onboarding", tags=["onboarding"])

MAX_KYC_DOC_BYTES = 2 * 1024 * 1024
ALLOWED_KYC_EXTENSIONS = {".png", ".jpg", ".jpeg", ".pdf"}
ALLOWED_KYC_MIME_TYPES = {"image/png", "image/jpeg", "image/jpg", "application/pdf"}


def _validate_kyc_document(
    file_name: str, content_type: str, raw_bytes: bytes
) -> tuple[str, str]:
    ext = Path(file_name or "").suffix.lower()
    normalized_type = (content_type or "").lower().strip()
    if normalized_type == "image/jpg":
        normalized_type = "image/jpeg"

    if ext not in ALLOWED_KYC_EXTENSIONS or normalized_type not in ALLOWED_KYC_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Only PNG, JPG, or PDF identity documents are supported.",
        )

    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Uploaded document file is empty.",
        )

    if len(raw_bytes) > MAX_KYC_DOC_BYTES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Document file must not exceed 2 MB.",
        )

    is_png = raw_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    is_jpg = raw_bytes.startswith(b"\xff\xd8\xff")
    is_pdf = raw_bytes.startswith(b"%PDF-")
    if not (is_png or is_jpg or is_pdf):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invalid document content. Please upload a valid PNG, JPG, or PDF file.",
        )

    return Path(file_name or f"document{ext}").name[:120], normalized_type


@router.put("/profile-basics")
def update_profile_basics(
    payload: ProfileBasicsRequest,
    request: Request,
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
                onboarding_step = MAX(onboarding_step, 1),
                kyc_status = CASE WHEN kyc_status IN ('not_started', 'rejected') THEN 'in_progress' ELSE kyc_status END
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
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="auth_kyc",
            action="onboarding.profile_basics",
            description="Completed onboarding profile basics",
            metadata={"country": payload.country.strip()},
            request=request,
        )

    publish_user_event(int(current_user["id"]), "data.changed", data={"resource": "profile_basics"})
    return {"user": serialize_user(updated)}


@router.patch("/progress")
def update_onboarding_progress(
    payload: OnboardingProgressRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        conn.execute(
            """
            UPDATE users
            SET onboarding_step = ?,
                kyc_status = CASE WHEN kyc_status = 'not_started' AND ? > 0 THEN 'in_progress' ELSE kyc_status END
            WHERE id = ?
            """,
            (payload.step, payload.step, current_user["id"]),
        )
        updated = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (current_user["id"],),
        ).fetchone()
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="auth_kyc",
            action="onboarding.step_updated",
            description=f"Advanced onboarding progress to step {payload.step}",
            metadata={"step": payload.step},
            request=request,
        )

    publish_user_event(int(current_user["id"]), "data.changed", data={"resource": "profile_basics"})
    return {"user": serialize_user(updated)}


@router.post("/identity/initiate")
def initiate_identity_verification(
    payload: IdentityInitiateRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    cleaned = payload.id_number.strip()
    if payload.region != "nigeria":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="International identity verification requires uploading your Passport or Driver's License document.",
        )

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

    with db_session() as conn:
        kyc_result = verify_nigeria_identity(
            conn,
            method=payload.method,
            id_number=cleaned,
            user_row=current_user,
        )
        conn.execute(
            """
            UPDATE users
            SET kyc_region = 'nigeria',
                kyc_method = ?,
                kyc_id_last4 = ?,
                kyc_provider = ?,
                kyc_provider_ref = ?,
                kyc_rejection_reason = '',
                onboarding_step = MAX(onboarding_step, 1),
                kyc_status = 'in_progress'
            WHERE id = ?
            """,
            (
                payload.method,
                cleaned[-4:],
                kyc_result["provider"],
                kyc_result.get("providerRef") or "",
                current_user["id"],
            ),
        )
        otp_code = issue_otp(conn, current_user["email"], "kyc")
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="auth_kyc",
            action="kyc.identity_initiated",
            description=f"Initiated {payload.method.upper()} identity verification",
            metadata={"region": payload.region, "method": payload.method, "last4": cleaned[-4:]},
            request=request,
        )

    dispatch_otp_email(
        to_email=current_user["email"],
        otp_code=otp_code,
        purpose="kyc",
        recipient_name=current_user["first_name"] or "",
    )

    res = {
        "message": "Verification OTP sent to your registered phone and email.",
        "provider": kyc_result["provider"],
    }
    if config.is_dev_env():
        res["devOtp"] = otp_code
    return res


@router.post("/identity/verify-otp")
def verify_identity_otp(
    payload: IdentityVerifyOtpRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        if not consume_otp(conn, current_user["email"], "kyc", payload.code):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired KYC verification code.",
            )
        conn.execute(
            "UPDATE users SET onboarding_step = MAX(onboarding_step, 2) WHERE id = ?",
            (current_user["id"],),
        )
        updated = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (current_user["id"],),
        ).fetchone()
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="auth_kyc",
            action="kyc.otp_verified",
            description="Verified KYC identity OTP step",
            request=request,
        )
    return {"verified": True, "user": serialize_user(updated)}


@router.post("/identity/document", status_code=status.HTTP_201_CREATED)
async def upload_international_identity_document(
    request: Request,
    method: Literal["passport", "license"] = Form(...),
    legal_name: str = Form(..., min_length=2, max_length=120),
    date_of_birth: str = Form(..., min_length=8, max_length=24),
    residential_address: str = Form(..., min_length=5, max_length=240),
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    clean_legal_name = legal_name.strip()
    clean_dob = date_of_birth.strip()
    clean_address = residential_address.strip()
    if len(clean_legal_name) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Full legal name is required for international verification.",
        )
    if len(clean_address) < 5:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Residential address is required for international verification.",
        )
    try:
        parsed_dob = date.fromisoformat(clean_dob)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Enter a valid date of birth in YYYY-MM-DD format.",
        ) from exc
    today = date.today()
    age_years = today.year - parsed_dob.year - ((today.month, today.day) < (parsed_dob.month, parsed_dob.day))
    if parsed_dob >= today or age_years < 18 or age_years > 120:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Applicant must be at least 18 years old with a valid date of birth.",
        )

    raw_bytes = await file.read()
    safe_name, content_type = _validate_kyc_document(
        file.filename or "", file.content_type or "", raw_bytes
    )
    encoded = base64.b64encode(raw_bytes).decode("ascii")
    now_iso = utc_iso()
    user_id = current_user["id"]

    with db_session() as conn:
        cursor = conn.execute(
            """
            INSERT INTO kyc_documents (
                user_id, method, file_name, content_type, file_size, data_base64, status, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, 'pending_review', ?)
            """,
            (user_id, method, safe_name, content_type, len(raw_bytes), encoded, now_iso),
        )
        conn.execute(
            """
            UPDATE users
            SET kyc_region = 'international',
                kyc_method = ?,
                kyc_legal_name = ?,
                kyc_dob = ?,
                kyc_address = ?,
                kyc_status = 'pending_review',
                kyc_rejection_reason = '',
                kyc_submitted_at = ?,
                onboarding_completed = 0,
                onboarding_step = 2
            WHERE id = ?
            """,
            (method, clean_legal_name, parsed_dob.isoformat(), clean_address, now_iso, user_id),
        )
        conn.execute(
            """
            UPDATE notifications
            SET title = 'KYC Pending Review',
                event_type = 'kyc.updated',
                message = 'Your identity document is under compliance review.'
            WHERE user_id = ? AND action_path = '/dashboard/onboarding'
            """,
            (user_id,),
        )
        create_admin_notifications(
            conn,
            title="New KYC Submission",
            event_type="kyc.updated",
            message=f"{current_user['email']} submitted an international {method} document for review.",
            action_label="Review KYC",
            action_path=f"/admin/users/{user_id}",
            created_at=now_iso,
        )
        dispatch_event_email(
            conn,
            user_id=user_id,
            event_type="verification_result",
            event_key=f"kyc_result:{user_id}:pending_review:{cursor.lastrowid}",
            details={"kycStatus": "pending_review"},
            is_mandatory=True,
        )
        doc_row = conn.execute(
            "SELECT * FROM kyc_documents WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()
        updated_user = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        log_user_activity(
            conn,
            user_id=int(user_id),
            category="auth_kyc",
            action="kyc.document_submitted",
            description=f"Submitted international {method} document for KYC review",
            metadata={"method": method, "fileName": safe_name},
            request=request,
            created_at=now_iso,
        )

    publish_user_event(int(user_id), "kyc.updated", data={"kycStatus": "pending_review"})
    return {
        "user": serialize_user(updated_user),
        "document": serialize_kyc_document(doc_row),
    }


@router.get("/kyc-document")
def get_latest_kyc_document(current_user: dict = Depends(get_current_user)):
    with db_session() as conn:
        row = conn.execute(
            "SELECT * FROM kyc_documents WHERE user_id = ? ORDER BY id DESC LIMIT 1",
            (current_user["id"],),
        ).fetchone()
    return {"document": serialize_kyc_document(row)}


@router.get("/kyc-document/{doc_id}/file")
def download_own_kyc_document(
    doc_id: int,
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        row = conn.execute(
            "SELECT * FROM kyc_documents WHERE id = ? AND user_id = ?",
            (doc_id, current_user["id"]),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

    raw_bytes = base64.b64decode(row["data_base64"])
    return Response(
        content=raw_bytes,
        media_type=row["content_type"],
        headers={"Content-Disposition": f'inline; filename="{row["file_name"]}"'},
    )


@router.post("/resubmit")
def resubmit_kyc(request: Request, current_user: dict = Depends(get_current_user)):
    with db_session() as conn:
        conn.execute(
            """
            UPDATE users
            SET kyc_status = 'in_progress',
                kyc_rejection_reason = '',
                onboarding_completed = 0,
                onboarding_step = 1
            WHERE id = ?
            """,
            (current_user["id"],),
        )
        updated = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (current_user["id"],),
        ).fetchone()
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="auth_kyc",
            action="kyc.resubmitted",
            description="Restarted KYC resubmission flow",
            request=request,
        )
    publish_user_event(int(current_user["id"]), "kyc.updated", data={"kycStatus": "in_progress"})
    return {"user": serialize_user(updated)}


@router.post("/liveness")
def complete_liveness_verification(
    payload: LivenessVerifyRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    now_iso = utc_iso()
    user_id = current_user["id"]
    liveness_res = verify_biometric_liveness(
        image_data=payload.image_data,
        user_row=current_user,
    )

    with db_session() as conn:
        if liveness_res.get("imageBytes"):
            conn.execute(
                """
                DELETE FROM kyc_documents
                WHERE user_id = ? AND method = 'liveness_selfie'
                """,
                (user_id,),
            )
            conn.execute(
                """
                INSERT INTO kyc_documents (
                    user_id, method, file_name, content_type, file_size, data_base64, status, created_at
                )
                VALUES (?, 'liveness_selfie', ?, ?, ?, ?, 'approved', ?)
                """,
                (
                    user_id,
                    liveness_res["fileName"],
                    liveness_res["contentType"],
                    len(liveness_res["imageBytes"]),
                    liveness_res["imageBase64"],
                    now_iso,
                ),
            )

        conn.execute(
            """
            UPDATE users
            SET onboarding_completed = 1,
                onboarding_step = 2,
                kyc_status = 'approved',
                kyc_rejection_reason = '',
                kyc_provider = ?,
                kyc_provider_ref = COALESCE(NULLIF(kyc_provider_ref, ''), ?),
                liveness_confidence = ?,
                tier = 'Tier 2',
                kyc_verified_at = ?,
                kyc_submitted_at = COALESCE(kyc_submitted_at, ?)
            WHERE id = ?
            """,
            (
                liveness_res["provider"],
                liveness_res.get("providerRef") or "",
                liveness_res.get("confidence"),
                now_iso,
                now_iso,
                user_id,
            ),
        )
        conn.execute(
            """
            UPDATE notifications
            SET is_read = 1
            WHERE user_id = ? AND action_path = '/dashboard/onboarding'
            """,
            (user_id,),
        )
        create_notification(
            conn,
            user_id=user_id,
            title="KYC Approved",
            event_type="kyc.updated",
            message="Your identity & live face verification is approved. Salary splitting is unlocked.",
            action_label="Configure Splits",
            action_path="/dashboard/split-rules",
            created_at=now_iso,
        )
        dva_result = None
        if config.is_dedicated_dva_enabled():
            dva_result = provision_user_dva(
                conn,
                user_id=user_id,
                raise_on_error=False,
            )

        updated = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
        dispatch_event_email(
            conn,
            user_id=user_id,
            event_type="verification_result",
            event_key=f"kyc_result:{user_id}:approved",
            details={
                "kycStatus": "approved",
                "maskedAccountNumber": mask_account_number(
                    updated["account_number"] or config.PAYSTACK_SHARED_ACCOUNT_NUMBER
                ),
            },
            is_mandatory=True,
        )
        log_user_activity(
            conn,
            user_id=int(user_id),
            category="auth_kyc",
            action="kyc.liveness_approved",
            description="Completed live camera face verification (KYC approved)",
            metadata={
                "provider": liveness_res["provider"],
                "confidence": liveness_res.get("confidence"),
            },
            request=request,
            created_at=now_iso,
        )

    publish_user_event(int(user_id), "kyc.updated", data={"kycStatus": "approved"})
    return {
        "user": serialize_user(updated),
        "dva": dva_result,
        "liveness": {
            "provider": liveness_res["provider"],
            "approved": bool(liveness_res.get("approved", True)),
            "confidence": liveness_res.get("confidence"),
            "providerRef": liveness_res.get("providerRef") or "",
        },
    }
