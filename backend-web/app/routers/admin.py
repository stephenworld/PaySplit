import base64
import json
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response, status

from .. import config
from ..database import db_session
from ..helpers import (
    build_pagination_meta,
    format_display_timestamp,
    format_short_date,
    mask_account_number,
    serialize_beneficiary,
    serialize_kyc_document,
    serialize_split_rule,
    serialize_transaction,
    serialize_user,
    serialize_wallet,
    utc_iso,
    utc_now,
    validate_salary_payin_amount,
)
from ..schemas import (
    AdminDestinationStatusRequest,
    AdminPaySalaryRequest,
    AdminSettingsUpdateRequest,
    AdminStatusUpdateRequest,
    AdminSupportUpdateRequest,
    ChangePasswordRequest,
    LoginRequest,
)
from ..security import (
    create_access_token,
    hash_password,
    require_admin,
    verify_password,
)
from ..services.activity_service import list_user_activities, log_user_activity
from ..services.email_service import dispatch_event_email
from ..services.ledger_service import (
    get_idempotent_response,
    record_balanced_journal,
    save_idempotent_response,
)
from ..services.notifications_service import create_notification
from ..services.paystack_service import (
    apply_transfer_settlement_result,
    initiate_beneficiary_transfer,
    provision_user_dva,
    verify_transfer_remote,
)
from ..services.pdf_service import (
    build_admin_payout_report_pdf,
    build_receipt_pdf,
    load_receipt_split_context,
)
from ..services.realtime_service import publish_admin_event, publish_user_event
from ..services.split_service import (
    execute_salary_split,
    recalculate_execution_status,
    serialize_execution,
    serialize_execution_item,
)
from ..services.support_service import (
    get_admin_support_ticket,
    list_admin_support_tickets,
    update_admin_support_ticket,
)
from .auth import _set_auth_cookie

router = APIRouter(prefix="/admin", tags=["admin"])


def _record_audit_log(
    conn,
    *,
    admin_user: dict,
    action: str,
    target_type: str,
    target_id: str | int = "",
    summary: str,
    details: dict | None = None,
) -> None:
    conn.execute(
        """
        INSERT INTO admin_audit_logs (
            admin_user_id, admin_email, action, target_type, target_id,
            summary, details_json, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            admin_user["id"],
            admin_user["email"],
            action,
            target_type,
            str(target_id),
            summary,
            json.dumps(details or {}),
            utc_iso(),
        ),
    )


def _load_platform_settings(conn) -> dict:
    row = conn.execute("SELECT * FROM platform_settings WHERE id = 1").fetchone()
    if not row:
        now_iso = utc_iso()
        conn.execute(
            "INSERT OR IGNORE INTO platform_settings (id, updated_at) VALUES (1, ?)",
            (now_iso,),
        )
        row = conn.execute("SELECT * FROM platform_settings WHERE id = 1").fetchone()
    return {
        "transferFeeNgn": float(row["transfer_fee_ngn"]),
        "minSalaryPayinNgn": float(row["min_salary_payin_ngn"]),
        "maxSalaryPayinNgn": float(row["max_salary_payin_ngn"]),
        "requireKycForSplits": bool(row["require_kyc_for_splits"]),
        "updatedAt": row["updated_at"],
    }


def _check_payin_eligibility(user_row) -> tuple[bool, str]:
    if not user_row["is_verified"]:
        return False, "Email address is not verified."
    if (user_row["account_status"] or "active") != "active":
        return False, "Account is suspended."
    kyc_ok = user_row["kyc_status"] == "approved" or bool(user_row["onboarding_completed"])
    if not kyc_ok:
        return False, "KYC identity & liveness verification incomplete."
    return True, "Eligible for salary pay-in."


def _serialize_admin_employee(user_row, salary_row, total_paid: float, latest_pay_at: str | None) -> dict:
    user_dict = serialize_user(user_row)
    eligible, eligibility_reason = _check_payin_eligibility(user_row)
    kyc_ok = user_row["kyc_status"] == "approved" or bool(user_row["onboarding_completed"])
    method_label = (user_row["kyc_method"] or "bvn").upper()
    kyc_subtitle = f"{method_label} + Biometrics ID" if kyc_ok else "Pending compliance ID"
    salary_data = dict(salary_row) if salary_row else {}
    return {
        **user_dict,
        "fullName": f"{user_dict['firstName']} {user_dict['lastName']}".strip(),
        "dateJoined": format_display_timestamp(user_row["created_at"]),
        "joinedDateShort": format_short_date(user_row["created_at"]),
        "kycVerified": kyc_ok,
        "kycMethodDetail": kyc_subtitle,
        "salaryAccountMasked": (
            f"{mask_account_number(user_row['account_number'] or config.PAYSTACK_SHARED_ACCOUNT_NUMBER)} "
            f"{salary_data.get('currency', 'NGN')}"
        ),
        "totalAmountPaid": float(total_paid),
        "payDate": salary_data.get("expected_payday", "28th"),
        "salaryAmount": float(salary_data.get("monthly_salary", 0)),
        "currency": salary_data.get("currency", "NGN"),
        "employer": salary_data.get("employer", ""),
        "eligibleForPayin": eligible,
        "eligibilityReason": eligibility_reason,
        "hasRecentPayin": bool(latest_pay_at),
    }


@router.post("/auth/login")
def admin_login(payload: LoginRequest, response: Response):
    normalized_email = payload.email.strip().lower()
    with db_session() as conn:
        user_row = conn.execute(
            "SELECT * FROM users WHERE email = ?",
            (normalized_email,),
        ).fetchone()

        if not user_row or not verify_password(payload.password, user_row["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid admin email or password.",
            )

        if user_row["role"] not in {"admin", "super_admin"}:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Administrator privileges required.",
            )

        if (user_row["account_status"] or "active") != "active":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This administrator account is suspended.",
            )

        _record_audit_log(
            conn,
            admin_user=dict(user_row),
            action="ADMIN_LOGIN",
            target_type="admin_session",
            target_id=user_row["id"],
            summary=f"Admin {user_row['email']} signed in.",
        )

    token = create_access_token(user_row["id"], user_row["email"])
    _set_auth_cookie(response, token, remember=payload.remember)
    return {
        "accessToken": token,
        "tokenType": "bearer",
        "user": serialize_user(user_row),
    }


@router.get("/overview")
def get_admin_overview(admin_user: dict = Depends(require_admin)):
    with db_session() as conn:
        total_users = int(
            conn.execute("SELECT COUNT(*) AS cnt FROM users WHERE role = 'user'").fetchone()["cnt"]
        )
        verified_users = int(
            conn.execute(
                """
                SELECT COUNT(*) AS cnt FROM users
                WHERE role = 'user' AND (kyc_status = 'approved' OR onboarding_completed = 1)
                """
            ).fetchone()["cnt"]
        )
        pending_users = int(
            conn.execute(
                """
                SELECT COUNT(*) AS cnt FROM users
                WHERE role = 'user' AND kyc_status != 'approved' AND onboarding_completed = 0
                """
            ).fetchone()["cnt"]
        )
        paid_stats = conn.execute(
            """
            SELECT COALESCE(SUM(CASE WHEN is_test_payin = 0 THEN submitted_amount ELSE 0 END), 0) AS total_paid,
                   COUNT(DISTINCT CASE WHEN is_test_payin = 0 THEN user_id END) AS employee_count,
                   COALESCE(SUM(CASE WHEN is_test_payin = 1 THEN submitted_amount ELSE 0 END), 0) AS total_test_paid
            FROM split_executions
            WHERE status IN ('Completed', 'Partially Completed')
            """
        ).fetchone()
        active_rules_count = int(
            conn.execute(
                """
                SELECT COUNT(*) AS cnt FROM split_rules r
                JOIN users u ON u.id = r.user_id
                WHERE u.role = 'user' AND r.status = 'active'
                """
            ).fetchone()["cnt"]
        )
        flagged_count = int(
            conn.execute(
                """
                SELECT COUNT(*) AS cnt FROM transactions
                WHERE status IN ('Failed', 'Pending')
                """
            ).fetchone()["cnt"]
        )
        open_support_count = int(
            conn.execute(
                "SELECT COUNT(*) AS cnt FROM support_requests WHERE LOWER(status) IN ('open', 'in_progress')"
            ).fetchone()["cnt"]
        )

        recent_user_rows = conn.execute(
            "SELECT * FROM users WHERE role = 'user' ORDER BY id DESC LIMIT 7"
        ).fetchall()

        recent_exec_rows = conn.execute(
            """
            SELECT se.*, u.first_name, u.last_name, u.email, u.avatar_url
            FROM split_executions se
            JOIN users u ON u.id = se.user_id
            ORDER BY se.id DESC
            LIMIT 7
            """
        ).fetchall()

        audit_rows = conn.execute(
            "SELECT * FROM admin_audit_logs ORDER BY id DESC LIMIT 5"
        ).fetchall()

    verification_rate = (
        round((verified_users / total_users) * 100) if total_users > 0 else 0
    )

    recent_users = []
    for u in recent_user_rows:
        kyc_ok = u["kyc_status"] == "approved" or bool(u["onboarding_completed"])
        recent_users.append(
            {
                "id": u["id"],
                "fullName": f"{u['first_name']} {u['last_name']}".strip(),
                "email": u["email"],
                "avatarUrl": u["avatar_url"],
                "avatarInitials": f"{(u['first_name'][:1] or 'P').upper()}{(u['last_name'][:1] or 'S').upper()}",
                "joined": format_short_date(u["created_at"]),
                "verification": "Verified" if kyc_ok else "Pending",
                "status": "Active" if (u["account_status"] or "active") == "active" else "Suspended",
            }
        )

    recent_payments = [
        serialize_execution(row, user_row=row) for row in recent_exec_rows
    ]

    return {
        "kpis": {
            "totalUsers": total_users,
            "verifiedUsers": verified_users,
            "verificationRate": verification_rate,
            "pendingVerification": pending_users,
            "totalSalaryPaid": float(paid_stats["total_paid"] or 0),
            "totalTestPayins": float(paid_stats["total_test_paid"] or 0),
            "paidEmployeesCount": int(paid_stats["employee_count"] or 0),
            "activeSplitRules": active_rules_count,
            "flaggedItems": flagged_count,
            "openSupportTickets": open_support_count,
        },
        "recentUsers": recent_users,
        "recentSalaryPayments": recent_payments,
        "recentAuditLogs": [
            {
                "id": a["id"],
                "adminEmail": a["admin_email"],
                "action": a["action"],
                "targetType": a["target_type"],
                "targetId": a["target_id"],
                "summary": a["summary"],
                "date": format_display_timestamp(a["created_at"]),
            }
            for a in audit_rows
        ],
    }


@router.get("/users")
def list_admin_users(
    search: str | None = None,
    status_filter: str = Query(default="all", alias="status"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=100),
    admin_user: dict = Depends(require_admin),
):
    clauses = ["u.role = 'user'"]
    params: list = []

    if status_filter == "verified":
        clauses.append("(u.kyc_status = 'approved' OR u.onboarding_completed = 1)")
    elif status_filter == "unverified":
        clauses.append("(u.kyc_status != 'approved' AND u.onboarding_completed = 0)")
    elif status_filter == "suspended":
        clauses.append("u.account_status = 'suspended'")

    if search and search.strip():
        like = f"%{search.strip()}%"
        clauses.append("(u.first_name LIKE ? OR u.last_name LIKE ? OR u.email LIKE ?)")
        params.extend([like, like, like])

    where_sql = " AND ".join(clauses)

    with db_session() as conn:
        total_users = int(
            conn.execute("SELECT COUNT(*) AS cnt FROM users WHERE role = 'user'").fetchone()["cnt"]
        )
        verified_users = int(
            conn.execute(
                "SELECT COUNT(*) AS cnt FROM users WHERE role = 'user' AND (kyc_status = 'approved' OR onboarding_completed = 1)"
            ).fetchone()["cnt"]
        )
        pending_users = int(
            conn.execute(
                "SELECT COUNT(*) AS cnt FROM users WHERE role = 'user' AND kyc_status != 'approved' AND onboarding_completed = 0"
            ).fetchone()["cnt"]
        )

        total_filtered = int(
            conn.execute(f"SELECT COUNT(*) AS cnt FROM users u WHERE {where_sql}", params).fetchone()["cnt"]
        )
        meta, offset = build_pagination_meta(total_filtered, page, limit)

        rows = conn.execute(
            f"""
            SELECT u.* FROM users u
            WHERE {where_sql}
            ORDER BY u.id DESC
            LIMIT ? OFFSET ?
            """,
            [*params, limit, offset],
        ).fetchall()

        employees = []
        for user_row in rows:
            uid = user_row["id"]
            salary_row = conn.execute(
                "SELECT * FROM salary_profiles WHERE user_id = ?", (uid,)
            ).fetchone()
            pay_row = conn.execute(
                """
                SELECT COALESCE(SUM(CASE WHEN is_test_payin = 0 THEN submitted_amount ELSE 0 END), 0) AS total_paid,
                       MAX(CASE WHEN is_test_payin = 0 THEN created_at END) AS latest_pay
                FROM split_executions
                WHERE user_id = ? AND status IN ('Completed', 'Partially Completed')
                """,
                (uid,),
            ).fetchone()
            employees.append(
                _serialize_admin_employee(
                    user_row,
                    salary_row,
                    float(pay_row["total_paid"] or 0),
                    pay_row["latest_pay"],
                )
            )

    verification_rate = (
        round((verified_users / total_users) * 100) if total_users > 0 else 0
    )
    return {
        "kpis": {
            "totalUsers": total_users,
            "verifiedUsers": verified_users,
            "verificationRate": verification_rate,
            "pendingVerification": pending_users,
        },
        "items": employees,
        **meta,
    }


@router.get("/users/{user_id}")
def get_admin_user_detail(user_id: int, admin_user: dict = Depends(require_admin)):
    with db_session() as conn:
        user_row = conn.execute(
            "SELECT * FROM users WHERE id = ? AND role = 'user'", (user_id,)
        ).fetchone()
        if not user_row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="User not found."
            )

        salary_row = conn.execute(
            "SELECT * FROM salary_profiles WHERE user_id = ?", (user_id,)
        ).fetchone()
        wallet_rows = conn.execute(
            "SELECT * FROM wallets WHERE user_id = ? ORDER BY id DESC", (user_id,)
        ).fetchall()
        ben_rows = conn.execute(
            "SELECT * FROM beneficiaries WHERE user_id = ? ORDER BY id DESC", (user_id,)
        ).fetchall()
        rule_rows = conn.execute(
            "SELECT * FROM split_rules WHERE user_id = ? ORDER BY priority ASC, id ASC",
            (user_id,),
        ).fetchall()
        txn_rows = conn.execute(
            "SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 100",
            (user_id,),
        ).fetchall()
        exec_rows = conn.execute(
            "SELECT * FROM split_executions WHERE user_id = ? ORDER BY id DESC LIMIT 25",
            (user_id,),
        ).fetchall()
        kyc_doc_rows = conn.execute(
            """
            SELECT id, user_id, method, file_name, content_type, file_size, status, created_at
            FROM kyc_documents
            WHERE user_id = ?
            ORDER BY id DESC
            """,
            (user_id,),
        ).fetchall()

        executions = []
        for ex in exec_rows:
            item_rows = conn.execute(
                "SELECT * FROM split_execution_items WHERE execution_id = ? ORDER BY priority ASC, id ASC",
                (ex["id"],),
            ).fetchall()
            executions.append(
                serialize_execution(
                    ex,
                    items=[serialize_execution_item(i) for i in item_rows],
                )
            )

        pay_stats = conn.execute(
            """
            SELECT COALESCE(SUM(CASE WHEN is_test_payin = 0 THEN submitted_amount ELSE 0 END), 0) AS total_paid,
                   MAX(CASE WHEN is_test_payin = 0 THEN created_at END) AS latest_pay
            FROM split_executions
            WHERE user_id = ? AND status IN ('Completed', 'Partially Completed')
            """,
            (user_id,),
        ).fetchone()

    employee = _serialize_admin_employee(
        user_row,
        salary_row,
        float(pay_stats["total_paid"] or 0),
        pay_stats["latest_pay"],
    )
    wallets = [serialize_wallet(w) for w in wallet_rows]
    beneficiaries = [serialize_beneficiary(b) for b in ben_rows]
    rules = [serialize_split_rule(r) for r in rule_rows]
    txns = [serialize_transaction(t) for t in txn_rows]
    wallet_txns = [t for t in txns if t["type"] == "wallet" or t["destinationType"] == "Salary Inflow"]

    cumulative_wallet_balance = sum(w["balance"] for w in wallets)
    ben_categories = len({b["category"] for b in beneficiaries})
    active_rule_count = sum(1 for r in rules if r["status"] == "active")

    masked_phone = (
        f"{user_row['dial_code']} {user_row['phone'][:3]} ••• {user_row['phone'][-4:]}"
        if len(user_row["phone"] or "") >= 7
        else (user_row["phone"] or "Not provided")
    )
    masked_gov_id = (
        f"******{user_row['kyc_id_last4']}"
        if user_row["kyc_id_last4"]
        else "Not submitted"
    )

    kyc_ok = employee["kycVerified"]
    raw_kyc = user_row["kyc_status"] or ("approved" if kyc_ok else "not_started")
    rejection_reason = user_row["kyc_rejection_reason"] or ""
    kyc_docs = [serialize_kyc_document(d) for d in kyc_doc_rows]
    submitted_date = (
        (user_row["kyc_submitted_at"] or user_row["kyc_verified_at"] or user_row["created_at"])[:10]
        if kyc_ok or user_row["kyc_id_last4"] or kyc_docs
        else None
    )
    gov_id_status = {
        "approved": "Approved",
        "pending_review": "Pending Review",
        "rejected": "Rejected",
        "in_progress": "In Progress",
        "not_started": "Not Started",
    }.get(raw_kyc, "Not Started")

    is_intl = (user_row["kyc_region"] or "nigeria") == "international"
    kyc_checklist = [
        {
            "id": "gov_id",
            "label": (
                f"{(user_row['kyc_method'] or 'passport').replace('license', 'Driver License').title()} Document Upload"
                if is_intl
                else (user_row["kyc_method"] or "bvn").upper()
            ),
            "status": gov_id_status,
            "submittedDate": submitted_date or "Pending",
            "verifiedBy": (
                "Compliance Identity Review"
                if is_intl and kyc_ok
                else ("Compliance Identity Provider" if kyc_ok else ("Awaiting admin review" if raw_kyc == "pending_review" else ""))
            ),
            "rejectionReason": rejection_reason if raw_kyc == "rejected" else "",
        },
        {
            "id": "biometric",
            "label": "Biometric Selfie" if not is_intl else "Compliance Liveness / Review",
            "status": (
                "Approved"
                if kyc_ok
                else (
                    "Pending Review"
                    if raw_kyc == "pending_review"
                    else ("Rejected" if raw_kyc == "rejected" else "Not Started")
                )
            ),
            "submittedDate": submitted_date or "Pending",
            "verifiedBy": "Live Face Detection" if (kyc_ok and not is_intl) else ("Admin Compliance" if kyc_ok else "Awaiting submission"),
            "rejectionReason": "",
        },
    ]

    return {
        "employee": employee,
        "stats": {
            "activeWallets": len(wallets),
            "cumulativeWalletBalance": cumulative_wallet_balance,
            "savedBeneficiaries": len(beneficiaries),
            "beneficiaryCategories": ben_categories,
            "activeSplitRules": active_rule_count,
            "expectedSalaryDate": f"{employee['payDate']} of month",
        },
        "transactions": txns,
        "walletTransactions": wallet_txns,
        "splitRules": rules,
        "splitExecutions": executions,
        "wallets": wallets,
        "beneficiaries": beneficiaries,
        "profileVerification": {
            "accountNumber": (
                user_row["account_number"]
                or config.PAYSTACK_SHARED_ACCOUNT_NUMBER
                or "Paystack Shared Checkout"
            ),
            "accountName": employee["fullName"],
            "bankName": (
                user_row["bank_name"]
                or config.PAYSTACK_SHARED_BANK_NAME
                or "Paystack Checkout"
            ),
            "salaryAmount": employee["salaryAmount"],
            "currency": employee["currency"],
            "maskedPhone": masked_phone,
            "maskedGovernmentId": masked_gov_id,
            "legalName": user_row["kyc_legal_name"] or "",
            "dateOfBirth": user_row["kyc_dob"] or "",
            "residentialAddress": user_row["kyc_address"] or "",
            "kycStatus": raw_kyc,
            "kycRegion": user_row["kyc_region"] or "nigeria",
            "kycRejectionReason": rejection_reason,
            "kycDocuments": kyc_docs,
            "kycChecklist": kyc_checklist,
        },
    }


@router.get("/users/{user_id}/kyc-documents/{doc_id}")
def get_admin_user_kyc_document_file(
    user_id: int,
    doc_id: int,
    admin_user: dict = Depends(require_admin),
):
    with db_session() as conn:
        doc = conn.execute(
            "SELECT * FROM kyc_documents WHERE id = ? AND user_id = ?",
            (doc_id, user_id),
        ).fetchone()
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="KYC document not found."
        )

    raw_bytes = base64.b64decode(doc["data_base64"])
    return Response(
        content=raw_bytes,
        media_type=doc["content_type"],
        headers={"Content-Disposition": f'inline; filename="{doc["file_name"]}"'},
    )


@router.patch("/users/{user_id}/status")
def update_admin_user_status(
    user_id: int,
    payload: AdminStatusUpdateRequest,
    admin_user: dict = Depends(require_admin),
):
    now_iso = utc_iso()
    with db_session() as conn:
        user_row = conn.execute(
            "SELECT * FROM users WHERE id = ? AND role = 'user'", (user_id,)
        ).fetchone()
        if not user_row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="User not found."
            )

        updates = []
        params: list = []
        summary_parts: list[str] = []

        if payload.account_status is not None:
            updates.append("account_status = ?")
            params.append(payload.account_status)
            summary_parts.append(f"account_status={payload.account_status}")

        if payload.kyc_status is not None:
            rejection_reason = (payload.rejection_reason or "").strip()
            if payload.kyc_status in {"rejected", "action_required", "reverification_required"} and not rejection_reason:
                detail_msg = (
                    "Please provide a rejection reason when rejecting KYC."
                    if payload.kyc_status == "rejected"
                    else "Please provide instructions describing the required KYC action."
                )
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail=detail_msg,
                )

            updates.append("kyc_status = ?")
            params.append(payload.kyc_status)
            summary_parts.append(f"kyc_status={payload.kyc_status}")
            if payload.kyc_status == "approved":
                updates.extend(
                    [
                        "onboarding_completed = 1",
                        "onboarding_step = 2",
                        "kyc_rejection_reason = ''",
                        "tier = 'Tier 2'",
                        "kyc_verified_at = COALESCE(kyc_verified_at, ?)",
                    ]
                )
                params.append(now_iso)
                conn.execute(
                    "UPDATE kyc_documents SET status = 'approved' WHERE user_id = ? AND status = 'pending_review'",
                    (user_id,),
                )
                conn.execute(
                    "UPDATE notifications SET is_read = 1 WHERE user_id = ? AND action_path = '/dashboard/onboarding'",
                    (user_id,),
                )
                create_notification(
                    conn,
                    user_id=user_id,
                    title="KYC Approved",
                    event_type="kyc.updated",
                    message="Your identity verification was approved. Automated splitting is now active.",
                    action_label="Go to Dashboard",
                    action_path="/dashboard",
                    created_at=now_iso,
                )
            elif payload.kyc_status in {"rejected", "action_required", "reverification_required"}:
                updates.extend(
                    [
                        "onboarding_completed = 0",
                        "onboarding_step = 1",
                        "kyc_rejection_reason = ?",
                    ]
                )
                params.append(rejection_reason)
                summary_parts.append(f"reason={rejection_reason}")
                if payload.kyc_status == "rejected":
                    conn.execute(
                        "UPDATE kyc_documents SET status = 'rejected' WHERE user_id = ? AND status = 'pending_review'",
                        (user_id,),
                    )
                notif_prefix = {
                    "rejected": "KYC verification rejected",
                    "action_required": "KYC action required",
                    "reverification_required": "KYC re-verification required",
                }[payload.kyc_status]
                conn.execute(
                    """
                    UPDATE notifications
                    SET is_read = 1
                    WHERE user_id = ? AND action_path = '/dashboard/onboarding' AND is_read = 0
                    """,
                    (user_id,),
                )
                create_notification(
                    conn,
                    user_id=user_id,
                    title="KYC Action Needed" if payload.kyc_status != "rejected" else "KYC Rejected",
                    event_type="kyc.updated",
                    message=f"{notif_prefix}: {rejection_reason}",
                    action_label="Review & Resubmit",
                    action_path="/dashboard/onboarding",
                    created_at=now_iso,
                )
            elif payload.kyc_status == "not_started":
                updates.extend(
                    [
                        "onboarding_completed = 0",
                        "onboarding_step = 0",
                        "kyc_rejection_reason = ''",
                    ]
                )

        if updates:
            params.append(user_id)
            conn.execute(
                f"UPDATE users SET {', '.join(updates)} WHERE id = ?",
                params,
            )
            _record_audit_log(
                conn,
                admin_user=admin_user,
                action="USER_STATUS_UPDATED",
                target_type="user",
                target_id=user_id,
                summary=f"Updated user {user_row['email']} ({', '.join(summary_parts)}).",
                details={
                    "accountStatus": payload.account_status,
                    "kycStatus": payload.kyc_status,
                    **(
                        {"rejectionReason": rejection_reason}
                        if payload.kyc_status in {"rejected", "action_required", "reverification_required"}
                        else {}
                    ),
                },
            )
            if payload.kyc_status is not None:
                log_user_activity(
                    conn,
                    user_id=user_id,
                    category="auth_kyc",
                    action="kyc.status_changed",
                    description=f"KYC verification status updated to {payload.kyc_status}",
                    metadata={
                        "kycStatus": payload.kyc_status,
                        "updatedByAdmin": admin_user["email"],
                    },
                    created_at=now_iso,
                    publish_realtime=False,
                )
            if payload.account_status is not None:
                log_user_activity(
                    conn,
                    user_id=user_id,
                    category="auth_kyc",
                    action="account.status_changed",
                    description=f"Account status updated to {payload.account_status}",
                    metadata={
                        "accountStatus": payload.account_status,
                        "updatedByAdmin": admin_user["email"],
                    },
                    created_at=now_iso,
                    publish_realtime=False,
                )

        if payload.kyc_status == "approved" and config.is_dedicated_dva_enabled():
            provision_user_dva(conn, user_id=user_id, raise_on_error=False)

        updated_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if payload.kyc_status in {"approved", "rejected", "action_required", "reverification_required"}:
            dispatch_event_email(
                conn,
                user_id=user_id,
                event_type="verification_result",
                event_key=f"kyc_result:{user_id}:{payload.kyc_status}:{now_iso}",
                details={
                    "kycStatus": payload.kyc_status,
                    "maskedAccountNumber": mask_account_number(
                        updated_row["account_number"] or config.PAYSTACK_SHARED_ACCOUNT_NUMBER
                    ),
                    "rejectionReason": updated_row["kyc_rejection_reason"] or "",
                },
                is_mandatory=True,
            )

    if payload.kyc_status is not None:
        publish_user_event(user_id, "kyc.updated", data={"kycStatus": payload.kyc_status})
    elif payload.account_status is not None:
        publish_user_event(user_id, "data.changed", data={"accountStatus": payload.account_status})
    return {"user": serialize_user(updated_row)}


@router.post("/users/{user_id}/pay-salary")
def initiate_admin_salary_payin(
    user_id: int,
    payload: AdminPaySalaryRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    admin_user: dict = Depends(require_admin),
):
    with db_session(immediate=True) as conn:
        cached = get_idempotent_response(
            conn,
            user_id=user_id,
            scope="admin_pay_salary",
            idempotency_key=idempotency_key,
        )
        if cached is not None:
            return cached

        user_row = conn.execute(
            "SELECT * FROM users WHERE id = ? AND role = 'user'", (user_id,)
        ).fetchone()
        if not user_row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="User not found."
            )

        eligible, reason = _check_payin_eligibility(user_row)
        if not eligible:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"User is not eligible for salary pay-in: {reason}",
            )

        validate_salary_payin_amount(conn, float(payload.amount))

        salary_row = conn.execute(
            "SELECT * FROM salary_profiles WHERE user_id = ?", (user_id,)
        ).fetchone()
        source_label = (
            (payload.source or "").strip()
            or (salary_row["employer"] if salary_row and salary_row["employer"] else "Admin Test Payroll")
        )

        execution = execute_salary_split(
            conn,
            user_id=user_id,
            amount=float(payload.amount),
            source_label=source_label,
            initiated_by_admin_id=admin_user["id"],
            is_test_payin=True,
        )
        execution["employeeName"] = (
            f"{user_row['first_name']} {user_row['last_name']}".strip()
        )
        execution["employeeEmail"] = user_row["email"]
        execution["transactionReference"] = f"{execution['payId']}-00"

        _record_audit_log(
            conn,
            admin_user=admin_user,
            action="ADMIN_SALARY_PAYIN",
            target_type="split_execution",
            target_id=execution["payId"],
            summary=f"Initiated ₦{execution['submittedAmount']:,.2f} salary pay-in for {user_row['email']} ({execution['status']}).",
            details={
                "userId": user_id,
                "payId": execution["payId"],
                "amount": execution["submittedAmount"],
                "status": execution["status"],
            },
        )
        log_user_activity(
            conn,
            user_id=user_id,
            category="payments_splits",
            action="salary.admin_paid",
            description=f"Admin initiated ₦{execution['submittedAmount']:,.2f} salary payout ({execution['payId']})",
            metadata={
                "payId": execution["payId"],
                "amount": execution["submittedAmount"],
                "adminEmail": admin_user["email"],
            },
            publish_realtime=False,
        )
        result_payload = {"execution": execution}
        dispatch_event_email(
            conn,
            user_id=user_id,
            event_type="admin_salary_payout",
            event_key=f"admin_salary_payout:{execution['payId']}",
            details={
                "amount": execution["submittedAmount"],
                "sourceLabel": source_label,
                "payId": execution["payId"],
                "status": execution["status"],
                "remainingAmount": execution["remainingAmount"],
                "date": execution.get("date", ""),
                "splitItems": execution.get("items") or [],
            },
            preference_key="email-salary-received",
        )
        save_idempotent_response(
            conn,
            user_id=user_id,
            scope="admin_pay_salary",
            idempotency_key=idempotency_key,
            payload=result_payload,
            resource_id=execution["id"],
        )

    publish_user_event(
        user_id,
        "salary.paid",
        data={
            "payId": execution["payId"],
            "amount": execution["submittedAmount"],
            "executionId": execution["id"],
        },
    )
    publish_user_event(
        user_id,
        "split.executed",
        data={"executionId": execution["id"], "payId": execution["payId"]},
    )
    return result_payload


def _build_admin_txn_filters(
    search: str | None,
    status_filter: str,
    type_filter: str,
    date_from: str | None,
    date_to: str | None,
) -> tuple[str, list]:
    clauses = ["u.role = 'user'"]
    params: list = []

    if status_filter and status_filter != "all":
        clauses.append("t.status = ?")
        params.append(status_filter)
    if type_filter and type_filter != "all":
        clauses.append("t.type = ?")
        params.append(type_filter)
    if date_from:
        clauses.append("SUBSTR(t.created_at, 1, 10) >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("SUBSTR(t.created_at, 1, 10) <= ?")
        params.append(date_to)
    if search and search.strip():
        like = f"%{search.strip()}%"
        clauses.append(
            "(t.reference LIKE ? OR t.destination LIKE ? OR u.email LIKE ? OR u.first_name LIKE ? OR u.last_name LIKE ?)"
        )
        params.extend([like, like, like, like, like])

    return " AND ".join(clauses), params


@router.get("/transactions")
def list_admin_transactions(
    search: str | None = None,
    status_filter: str = Query(default="all", alias="status"),
    type_filter: str = Query(default="all", alias="type"),
    date_from: str | None = None,
    date_to: str | None = None,
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=100),
    exec_page: int = Query(default=1, ge=1),
    exec_limit: int = Query(default=10, ge=1, le=100),
    admin_user: dict = Depends(require_admin),
):
    where_sql, params = _build_admin_txn_filters(
        search, status_filter, type_filter, date_from, date_to
    )

    with db_session() as conn:
        total = int(
            conn.execute(
                f"""
                SELECT COUNT(*) AS cnt FROM transactions t
                JOIN users u ON u.id = t.user_id
                WHERE {where_sql}
                """,
                params,
            ).fetchone()["cnt"]
        )
        meta, offset = build_pagination_meta(total, page, limit)

        rows = conn.execute(
            f"""
            SELECT t.*, u.first_name, u.last_name, u.email
            FROM transactions t
            JOIN users u ON u.id = t.user_id
            WHERE {where_sql}
            ORDER BY t.id DESC
            LIMIT ? OFFSET ?
            """,
            [*params, limit, offset],
        ).fetchall()

        exec_total = int(
            conn.execute("SELECT COUNT(*) AS cnt FROM split_executions").fetchone()["cnt"]
        )
        exec_meta, exec_offset = build_pagination_meta(exec_total, exec_page, exec_limit)
        exec_rows = conn.execute(
            """
            SELECT se.*, u.first_name, u.last_name, u.email, u.avatar_url
            FROM split_executions se
            JOIN users u ON u.id = se.user_id
            ORDER BY se.id DESC
            LIMIT ? OFFSET ?
            """,
            (exec_limit, exec_offset),
        ).fetchall()

    items = []
    for row in rows:
        item = serialize_transaction(row)
        item["employeeName"] = f"{row['first_name']} {row['last_name']}".strip()
        item["employeeEmail"] = row["email"]
        items.append(item)

    return {
        "items": items,
        "executions": [serialize_execution(r, user_row=r) for r in exec_rows],
        "executionsMeta": exec_meta,
        **meta,
    }


@router.get("/transactions/export/pdf")
def export_admin_transactions_pdf(
    search: str | None = None,
    status_filter: str = Query(default="all", alias="status"),
    type_filter: str = Query(default="all", alias="type"),
    date_from: str | None = None,
    date_to: str | None = None,
    admin_user: dict = Depends(require_admin),
):
    where_sql, params = _build_admin_txn_filters(
        search, status_filter, type_filter, date_from, date_to
    )
    with db_session() as conn:
        rows = conn.execute(
            f"""
            SELECT t.*, u.first_name, u.last_name, u.email
            FROM transactions t
            JOIN users u ON u.id = t.user_id
            WHERE {where_sql}
            ORDER BY t.id DESC
            """,
            params,
        ).fetchall()

    period_label = (
        f"{date_from or 'Start'} to {date_to or 'Present'}"
        if (date_from or date_to)
        else "All Recorded Dates"
    )
    pdf_bytes = build_admin_payout_report_pdf(
        admin_user=admin_user,
        rows=[dict(r) for r in rows],
        period_label=period_label,
    )
    export_date = utc_now().strftime("%Y-%m-%d")
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="PaySplit_Payroll_Report_{export_date}.pdf"'
        },
    )


@router.get("/transactions/{transaction_id}/receipt")
def download_admin_transaction_receipt(
    transaction_id: int,
    admin_user: dict = Depends(require_admin),
):
    with db_session() as conn:
        row = conn.execute(
            "SELECT * FROM transactions WHERE id = ?",
            (transaction_id,),
        ).fetchone()
        if not row:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Transaction not found.",
            )
        if row["status"] != "Success":
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Receipts are only available for completed (Success) transactions.",
            )
        user_row = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (row["user_id"],),
        ).fetchone()
        rule_name, execution, execution_items = load_receipt_split_context(conn, row)

    pdf_bytes = build_receipt_pdf(
        user=dict(user_row) if user_row else {},
        txn=serialize_transaction(row),
        rule_name=rule_name,
        execution=execution,
        execution_items=execution_items,
    )
    safe_ref = row["reference"].replace("/", "-")
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="PaySplit_Receipt_{safe_ref}.pdf"'
        },
    )


@router.get("/splits/{execution_id}")
def get_admin_split_execution(
    execution_id: int,
    admin_user: dict = Depends(require_admin),
):
    with db_session() as conn:
        ex = conn.execute(
            """
            SELECT se.*, u.first_name, u.last_name, u.email, u.avatar_url
            FROM split_executions se
            JOIN users u ON u.id = se.user_id
            WHERE se.id = ?
            """,
            (execution_id,),
        ).fetchone()
        if not ex:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Split execution record not found.",
            )
        items = conn.execute(
            "SELECT * FROM split_execution_items WHERE execution_id = ? ORDER BY priority ASC, id ASC",
            (execution_id,),
        ).fetchall()

    return {
        "execution": serialize_execution(
            ex,
            items=[serialize_execution_item(i) for i in items],
            user_row=ex,
        )
    }


@router.post("/transactions/{transaction_id}/retry")
def retry_admin_transaction(
    transaction_id: int,
    admin_user: dict = Depends(require_admin),
):
    now_iso = utc_iso()
    with db_session(immediate=True) as conn:
        txn = conn.execute(
            "SELECT * FROM transactions WHERE id = ?", (transaction_id,)
        ).fetchone()
        if not txn:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Transaction not found.",
            )
        if txn["status"] not in {"Failed", "Pending"}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Only Failed or Pending transactions can be reconciled/retried.",
            )

        next_retry_count = int(txn["retry_count"] or 0) + 1
        use_live_provider = (
            (not txn["is_test"])
            and txn["type"] == "beneficiary"
            and config.is_paystack_transfers_enabled()
        )

        if use_live_provider:
            if txn["status"] == "Pending" and (txn["transfer_code"] or txn["provider_ref"]):
                lookup_ref = (txn["provider_ref"] or "").strip() or (txn["transfer_code"] or "").strip()
                remote_data = verify_transfer_remote(lookup_ref)
                remote_status = str(remote_data.get("status") or "pending").strip().lower()
                if remote_status == "success":
                    apply_transfer_settlement_result(
                        conn,
                        txn_row=txn,
                        outcome="Success",
                        transfer_code=str(remote_data.get("transfer_code") or ""),
                        provider_ref=str(remote_data.get("reference") or lookup_ref),
                    )
                    conn.execute(
                        "UPDATE transactions SET retry_count = ?, last_retry_at = ? WHERE id = ?",
                        (next_retry_count, now_iso, transaction_id),
                    )
                    _record_audit_log(
                        conn,
                        admin_user=admin_user,
                        action="TRANSACTION_RECONCILED",
                        target_type="transaction",
                        target_id=transaction_id,
                        summary=f"Verified Paystack settlement for {txn['reference']} (Success).",
                        details={"reference": txn["reference"], "providerStatus": remote_status},
                    )
                elif remote_status in {"failed", "reversed"}:
                    apply_transfer_settlement_result(
                        conn,
                        txn_row=txn,
                        outcome="Reversed" if remote_status == "reversed" else "Failed",
                        reason=str(remote_data.get("reason") or remote_data.get("gateway_response") or ""),
                        transfer_code=str(remote_data.get("transfer_code") or ""),
                    )
                    conn.execute(
                        "UPDATE transactions SET retry_count = ?, last_retry_at = ? WHERE id = ?",
                        (next_retry_count, now_iso, transaction_id),
                    )
                    _record_audit_log(
                        conn,
                        admin_user=admin_user,
                        action="TRANSACTION_REVERSED_FROM_PROVIDER",
                        target_type="transaction",
                        target_id=transaction_id,
                        summary=f"Paystack reported {remote_status} for {txn['reference']}; funds refunded to user balance.",
                        details={"reference": txn["reference"], "providerStatus": remote_status},
                    )
                else:
                    conn.execute(
                        "UPDATE transactions SET retry_count = ?, last_retry_at = ? WHERE id = ?",
                        (next_retry_count, now_iso, transaction_id),
                    )
                    _record_audit_log(
                        conn,
                        admin_user=admin_user,
                        action="TRANSACTION_VERIFIED_PENDING",
                        target_type="transaction",
                        target_id=transaction_id,
                        summary=f"Checked Paystack for {txn['reference']}; status remains {remote_status}.",
                        details={"reference": txn["reference"], "providerStatus": remote_status},
                    )
                updated = conn.execute(
                    "SELECT * FROM transactions WHERE id = ?", (transaction_id,)
                ).fetchone()
                result_payload = {"transaction": serialize_transaction(updated)}
                target_user_id = int(txn["user_id"])
            else:
                target_user_id = int(txn["user_id"])
                # Re-initiate Failed beneficiary payout with Paystack Transfers
                ben = conn.execute(
                    "SELECT * FROM beneficiaries WHERE id = ? AND user_id = ?",
                    (txn["beneficiary_id"], txn["user_id"]),
                ).fetchone()
                if not ben or ben["status"] != "active":
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail="Target beneficiary is missing or paused and cannot be retried.",
                    )
                amount = float(txn["amount"])
                fee_amount = float(txn["fee_amount"] or 0.0)
                total_needed = round(amount + fee_amount, 2)
                salary_row = conn.execute(
                    "SELECT salary_balance FROM salary_profiles WHERE user_id = ?",
                    (txn["user_id"],),
                ).fetchone()
                available_balance = float(salary_row["salary_balance"]) if salary_row else 0.0
                if available_balance < total_needed:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                        detail=f"User salary balance (₦{available_balance:,.2f}) is insufficient to retry ₦{total_needed:,.2f}.",
                    )

                retry_ref = f"{txn['reference']}-R{next_retry_count}"
                dispatch_res = initiate_beneficiary_transfer(
                    conn,
                    beneficiary_row=ben,
                    amount_ngn=amount,
                    reference=retry_ref,
                    reason=ben["narration"] or f"PaySplit retry ({txn['reference']})",
                )
                if not dispatch_res.get("ok"):
                    err_msg = dispatch_res.get("failureReason") or "Paystack rejected transfer retry."
                    conn.execute(
                        """
                        UPDATE transactions
                        SET failure_reason = ?, retry_count = ?, last_retry_at = ?
                        WHERE id = ?
                        """,
                        (err_msg, next_retry_count, now_iso, transaction_id),
                    )
                    _record_audit_log(
                        conn,
                        admin_user=admin_user,
                        action="TRANSACTION_RETRY_FAILED",
                        target_type="transaction",
                        target_id=transaction_id,
                        summary=f"Retry #{next_retry_count} rejected by Paystack for {txn['reference']}: {err_msg}",
                    )
                    conn.commit()
                    raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=err_msg)

                next_status = dispatch_res.get("status") or "Pending"
                conn.execute(
                    "UPDATE salary_profiles SET salary_balance = salary_balance - ?, updated_at = ? WHERE user_id = ?",
                    (total_needed, now_iso, txn["user_id"]),
                )
                if next_status == "Success":
                    conn.execute(
                        "UPDATE beneficiaries SET total_allocated = total_allocated + ?, updated_at = ? WHERE id = ?",
                        (amount, now_iso, ben["id"]),
                    )
                conn.execute(
                    """
                    UPDATE transactions
                    SET status = ?,
                        failure_reason = '',
                        retry_count = ?,
                        last_retry_at = ?,
                        provider_ref = ?,
                        transfer_code = ?,
                        transfer_recipient_code = ?
                    WHERE id = ?
                    """,
                    (
                        next_status,
                        next_retry_count,
                        now_iso,
                        dispatch_res.get("providerRef") or retry_ref,
                        dispatch_res.get("transferCode") or "",
                        dispatch_res.get("recipientCode") or "",
                        transaction_id,
                    ),
                )
                conn.execute(
                    """
                    UPDATE split_execution_items
                    SET status = ?, allocated_amount = ?, reason = ''
                    WHERE transaction_id = ?
                    """,
                    (
                        "Success" if next_status == "Success" else "Pending Settlement",
                        amount,
                        transaction_id,
                    ),
                )
                if txn["execution_id"]:
                    recalculate_execution_status(conn, int(txn["execution_id"]), refund_amount=-total_needed)
                record_balanced_journal(
                    conn,
                    journal_ref=retry_ref,
                    user_id=txn["user_id"],
                    transaction_id=transaction_id,
                    execution_id=txn["execution_id"],
                    debit_account_type="salary_account",
                    debit_account_id=txn["user_id"],
                    credit_account_type="external_payout",
                    credit_account_id=ben["id"],
                    amount=amount,
                    description=f"Provider retry #{next_retry_count} for {txn['reference']}",
                    is_test=False,
                    created_at=now_iso,
                )
                if fee_amount > 0:
                    record_balanced_journal(
                        conn,
                        journal_ref=f"{retry_ref}-FEE",
                        user_id=txn["user_id"],
                        transaction_id=transaction_id,
                        execution_id=txn["execution_id"],
                        debit_account_type="salary_account",
                        debit_account_id=txn["user_id"],
                        credit_account_type="platform_fees",
                        credit_account_id="paysplit_fees",
                        amount=fee_amount,
                        description=f"External transfer fee for retry #{next_retry_count} ({txn['reference']})",
                        is_test=False,
                        created_at=now_iso,
                    )
                _record_audit_log(
                    conn,
                    admin_user=admin_user,
                    action="TRANSACTION_RETRIED_PROVIDER",
                    target_type="transaction",
                    target_id=transaction_id,
                    summary=f"Dispatched Paystack retry #{next_retry_count} for {txn['reference']} ({next_status}).",
                    details={"retryReference": retry_ref, "status": next_status},
                )
                updated = conn.execute(
                    "SELECT * FROM transactions WHERE id = ?", (transaction_id,)
                ).fetchone()
                result_payload = {"transaction": serialize_transaction(updated)}
        else:
            target_user_id = int(txn["user_id"])
            conn.execute(
                """
                UPDATE transactions
                SET status = 'Success',
                    failure_reason = '',
                    retry_count = ?,
                    last_retry_at = ?
                WHERE id = ?
                """,
                (next_retry_count, now_iso, transaction_id),
            )
            record_balanced_journal(
                conn,
                journal_ref=f"{txn['reference']}-RECON-{next_retry_count}",
                user_id=txn["user_id"],
                transaction_id=transaction_id,
                execution_id=txn["execution_id"],
                debit_account_type="salary_account",
                debit_account_id=txn["user_id"],
                credit_account_type=(
                    "external_payout" if txn["type"] == "beneficiary" else "wallet"
                ),
                credit_account_id=txn["beneficiary_id"] or txn["wallet_id"] or "",
                amount=float(txn["amount"]),
                description=f"Reconciled settlement attempt #{next_retry_count} for {txn['reference']}",
                is_test=bool(txn["is_test"]),
                created_at=now_iso,
            )
            _record_audit_log(
                conn,
                admin_user=admin_user,
                action="TRANSACTION_RECONCILED",
                target_type="transaction",
                target_id=transaction_id,
                summary=f"Reconciled transaction {txn['reference']} to Success (attempt #{next_retry_count}).",
                details={
                    "reference": txn["reference"],
                    "previousStatus": txn["status"],
                    "retryCount": next_retry_count,
                },
            )
            updated = conn.execute(
                "SELECT * FROM transactions WHERE id = ?", (transaction_id,)
            ).fetchone()
            result_payload = {"transaction": serialize_transaction(updated)}

    publish_user_event(
        target_user_id,
        "data.changed",
        data={"resource": "transaction", "transactionId": transaction_id},
    )
    return result_payload


@router.get("/destinations")
def list_admin_destinations(
    kind: str = Query(default="beneficiaries"),
    search: str | None = None,
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=100),
    admin_user: dict = Depends(require_admin),
):
    with db_session() as conn:
        if kind == "wallets":
            clauses = ["u.role = 'user'"]
            params: list = []
            if search and search.strip():
                like = f"%{search.strip()}%"
                clauses.append("(w.name LIKE ? OR w.category LIKE ? OR u.email LIKE ?)")
                params.extend([like, like, like])
            where_sql = " AND ".join(clauses)
            total = int(
                conn.execute(
                    f"SELECT COUNT(*) AS cnt FROM wallets w JOIN users u ON u.id = w.user_id WHERE {where_sql}",
                    params,
                ).fetchone()["cnt"]
            )
            meta, offset = build_pagination_meta(total, page, limit)
            rows = conn.execute(
                f"""
                SELECT w.*, u.first_name, u.last_name, u.email
                FROM wallets w
                JOIN users u ON u.id = w.user_id
                WHERE {where_sql}
                ORDER BY w.id DESC
                LIMIT ? OFFSET ?
                """,
                [*params, limit, offset],
            ).fetchall()
            items = [
                {
                    **serialize_wallet(r),
                    "ownerName": f"{r['first_name']} {r['last_name']}".strip(),
                    "ownerEmail": r["email"],
                }
                for r in rows
            ]
        else:
            clauses = ["u.role = 'user'"]
            params = []
            if search and search.strip():
                like = f"%{search.strip()}%"
                clauses.append("(b.name LIKE ? OR b.bank_name LIKE ? OR u.email LIKE ?)")
                params.extend([like, like, like])
            where_sql = " AND ".join(clauses)
            total = int(
                conn.execute(
                    f"SELECT COUNT(*) AS cnt FROM beneficiaries b JOIN users u ON u.id = b.user_id WHERE {where_sql}",
                    params,
                ).fetchone()["cnt"]
            )
            meta, offset = build_pagination_meta(total, page, limit)
            rows = conn.execute(
                f"""
                SELECT b.*, u.first_name, u.last_name, u.email
                FROM beneficiaries b
                JOIN users u ON u.id = b.user_id
                WHERE {where_sql}
                ORDER BY b.id DESC
                LIMIT ? OFFSET ?
                """,
                [*params, limit, offset],
            ).fetchall()
            items = [
                {
                    **serialize_beneficiary(r),
                    "maskedAccountNumber": mask_account_number(r["account_number"]),
                    "ownerName": f"{r['first_name']} {r['last_name']}".strip(),
                    "ownerEmail": r["email"],
                }
                for r in rows
            ]

    return {
        "items": items,
        **meta,
    }


@router.patch("/destinations/beneficiaries/{beneficiary_id}")
def update_admin_beneficiary_status(
    beneficiary_id: int,
    payload: AdminDestinationStatusRequest,
    admin_user: dict = Depends(require_admin),
):
    now_iso = utc_iso()
    with db_session() as conn:
        ben = conn.execute(
            "SELECT * FROM beneficiaries WHERE id = ?", (beneficiary_id,)
        ).fetchone()
        if not ben:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Beneficiary not found."
            )
        conn.execute(
            "UPDATE beneficiaries SET status = ?, updated_at = ? WHERE id = ?",
            (payload.status, now_iso, beneficiary_id),
        )
        _record_audit_log(
            conn,
            admin_user=admin_user,
            action="BENEFICIARY_STATUS_UPDATED",
            target_type="beneficiary",
            target_id=beneficiary_id,
            summary=f"Set beneficiary {ben['name']} status to {payload.status}.",
        )
        updated = conn.execute(
            "SELECT * FROM beneficiaries WHERE id = ?", (beneficiary_id,)
        ).fetchone()
    publish_user_event(
        int(ben["user_id"]),
        "data.changed",
        data={"resource": "beneficiary", "beneficiaryId": beneficiary_id},
    )
    return {"beneficiary": serialize_beneficiary(updated)}


@router.get("/audit-logs")
def list_admin_audit_logs(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=100),
    admin_user: dict = Depends(require_admin),
):
    with db_session() as conn:
        total = int(conn.execute("SELECT COUNT(*) AS cnt FROM admin_audit_logs").fetchone()["cnt"])
        meta, offset = build_pagination_meta(total, page, limit)
        rows = conn.execute(
            "SELECT * FROM admin_audit_logs ORDER BY id DESC LIMIT ? OFFSET ?",
            (limit, offset),
        ).fetchall()

    return {
        "items": [
            {
                "id": r["id"],
                "adminUserId": r["admin_user_id"],
                "adminEmail": r["admin_email"],
                "action": r["action"],
                "targetType": r["target_type"],
                "targetId": r["target_id"],
                "summary": r["summary"],
                "date": format_display_timestamp(r["created_at"]),
                "createdAt": r["created_at"],
            }
            for r in rows
        ],
        **meta,
    }


@router.get("/settings")
def get_admin_settings(admin_user: dict = Depends(require_admin)):
    with db_session() as conn:
        platform = _load_platform_settings(conn)
    return {
        "admin": serialize_user(admin_user),
        "platformSettings": platform,
    }


@router.patch("/settings")
def update_admin_settings(
    payload: AdminSettingsUpdateRequest,
    admin_user: dict = Depends(require_admin),
):
    now_iso = utc_iso()
    user_id = admin_user["id"]

    with db_session() as conn:
        user_updates = []
        user_params: list = []
        if payload.first_name is not None:
            user_updates.append("first_name = ?")
            user_params.append(payload.first_name.strip())
        if payload.last_name is not None:
            user_updates.append("last_name = ?")
            user_params.append(payload.last_name.strip())
        if payload.dial_code is not None:
            user_updates.append("dial_code = ?")
            user_params.append(payload.dial_code.strip())
        if payload.phone is not None:
            user_updates.append("phone = ?")
            user_params.append(payload.phone.strip())

        if user_updates:
            user_params.append(user_id)
            conn.execute(
                f"UPDATE users SET {', '.join(user_updates)} WHERE id = ?",
                user_params,
            )

        current_platform = _load_platform_settings(conn)
        next_fee = (
            payload.transfer_fee_ngn
            if payload.transfer_fee_ngn is not None
            else current_platform["transferFeeNgn"]
        )
        next_min = (
            payload.min_salary_payin_ngn
            if payload.min_salary_payin_ngn is not None
            else current_platform["minSalaryPayinNgn"]
        )
        next_max = (
            payload.max_salary_payin_ngn
            if payload.max_salary_payin_ngn is not None
            else current_platform["maxSalaryPayinNgn"]
        )
        if next_min > next_max:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Minimum salary pay-in cannot exceed maximum salary pay-in.",
            )
        next_kyc_req = (
            1
            if (
                payload.require_kyc_for_splits
                if payload.require_kyc_for_splits is not None
                else current_platform["requireKycForSplits"]
            )
            else 0
        )

        conn.execute(
            """
            UPDATE platform_settings
            SET transfer_fee_ngn = ?, min_salary_payin_ngn = ?, max_salary_payin_ngn = ?,
                require_kyc_for_splits = ?, updated_at = ?, updated_by_admin_id = ?
            WHERE id = 1
            """,
            (next_fee, next_min, next_max, next_kyc_req, now_iso, user_id),
        )

        _record_audit_log(
            conn,
            admin_user=admin_user,
            action="ADMIN_SETTINGS_UPDATED",
            target_type="platform_settings",
            target_id="1",
            summary=f"Admin {admin_user['email']} updated profile or platform settings.",
        )

        updated_admin = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        updated_platform = _load_platform_settings(conn)

    publish_admin_event("data.changed", data={"resource": "platform_settings"})
    return {
        "admin": serialize_user(updated_admin),
        "platformSettings": updated_platform,
    }


@router.post("/settings/password")
def update_admin_password(
    payload: ChangePasswordRequest,
    admin_user: dict = Depends(require_admin),
):
    if not payload.current_password or not verify_password(
        payload.current_password, admin_user["password_hash"]
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    from ..helpers import utc_now

    updated_date = utc_now().strftime("%d.%m.%Y")
    with db_session() as conn:
        conn.execute(
            "UPDATE users SET password_hash = ?, has_password = 1, password_updated_at = ? WHERE id = ?",
            (hash_password(payload.new_password), updated_date, admin_user["id"]),
        )
        _record_audit_log(
            conn,
            admin_user=admin_user,
            action="ADMIN_PASSWORD_CHANGED",
            target_type="admin_user",
            target_id=admin_user["id"],
            summary=f"Admin {admin_user['email']} changed their password.",
        )

    return {"passwordLastUpdated": updated_date, "hasPassword": True}


@router.get("/users/{user_id}/activities")
def get_admin_user_activities(
    user_id: int,
    category: str = Query(default="all"),
    search: str = Query(default=""),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=100),
    admin_user: dict = Depends(require_admin),
):
    with db_session() as conn:
        exists = conn.execute(
            "SELECT id FROM users WHERE id = ? AND role = 'user'",
            (user_id,),
        ).fetchone()
        if not exists:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found.",
            )
        return list_user_activities(
            conn,
            user_id=user_id,
            category=category,
            search=search,
            page=page,
            limit=limit,
        )


@router.get("/support")
def list_admin_support_requests(
    status_filter: str = Query(default="all", alias="status"),
    search: str = Query(default=""),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=100),
    admin_user: dict = Depends(require_admin),
):
    with db_session() as conn:
        return list_admin_support_tickets(
            conn,
            status_filter=status_filter,
            search=search,
            page=page,
            limit=limit,
        )


@router.get("/support/{ticket_id}")
def get_admin_support_detail(
    ticket_id: int,
    admin_user: dict = Depends(require_admin),
):
    with db_session() as conn:
        ticket = get_admin_support_ticket(conn, ticket_id=ticket_id)
    if not ticket:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Support ticket not found.",
        )
    return {"ticket": ticket}


@router.patch("/support/{ticket_id}")
def update_admin_support_request(
    ticket_id: int,
    payload: AdminSupportUpdateRequest,
    admin_user: dict = Depends(require_admin),
):
    if payload.status is None and payload.admin_response is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Provide a status or admin response to update this ticket.",
        )

    with db_session() as conn:
        updated = update_admin_support_ticket(
            conn,
            ticket_id=ticket_id,
            admin_user=admin_user,
            status_value=payload.status,
            admin_response=payload.admin_response,
        )
        if not updated:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Support ticket not found.",
            )
        _record_audit_log(
            conn,
            admin_user=admin_user,
            action="SUPPORT_TICKET_UPDATED",
            target_type="support_ticket",
            target_id=updated["ticketId"],
            summary=f"Updated support ticket {updated['ticketId']} to {updated['statusLabel']}.",
            details={
                "ticketRowId": ticket_id,
                "status": updated["status"],
                "hasResponse": bool(updated["adminResponse"]),
            },
        )
    return {"ticket": updated}
