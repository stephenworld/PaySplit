import sqlite3
from fastapi import Request

from ..helpers import build_pagination_meta, format_display_timestamp, utc_iso
from .activity_service import log_user_activity
from .email_service import dispatch_event_email
from .notifications_service import create_admin_notifications, create_notification
from .realtime_service import publish_admin_event, publish_user_event


SUPPORT_STATUS_LABELS = {
    "open": "Open",
    "in_progress": "In Progress",
    "resolved": "Resolved",
    "closed": "Closed",
}

SUPPORT_CATEGORY_LABELS = {
    "general": "General",
    "onboarding": "Onboarding & KYC",
    "splits": "Split Rules",
    "transfers": "Transfers & Payouts",
    "account": "Account & Security",
    "other": "Other",
}


def format_ticket_code(ticket_id: int) -> str:
    return f"SUP-{int(ticket_id):05d}"


def serialize_support_ticket(row: sqlite3.Row) -> dict:
    keys = set(row.keys())
    raw_status = str(row["status"] or "open").strip().lower()
    raw_category = str(row["category"] if "category" in keys else "general").strip().lower() or "general"
    updated_iso = str(
        (row["updated_at"] if "updated_at" in keys and row["updated_at"] else row["created_at"]) or ""
    )
    first_name = str(row["first_name"] if "first_name" in keys else "" or "").strip()
    last_name = str(row["last_name"] if "last_name" in keys else "" or "").strip()
    user_name = f"{first_name} {last_name}".strip()
    resolved_at_iso = str(row["resolved_at"] if "resolved_at" in keys and row["resolved_at"] else "")
    admin_response = str(row["admin_response"] if "admin_response" in keys and row["admin_response"] else "")

    return {
        "id": int(row["id"]),
        "ticketId": format_ticket_code(int(row["id"])),
        "userId": int(row["user_id"]),
        "userName": user_name or (str(row["email"]) if "email" in keys else ""),
        "userEmail": str(row["email"] if "email" in keys and row["email"] else ""),
        "userAccountStatus": str(row["account_status"] if "account_status" in keys and row["account_status"] else "active"),
        "userKycStatus": str(row["kyc_status"] if "kyc_status" in keys and row["kyc_status"] else "not_started"),
        "subject": str(row["subject"] or ""),
        "category": raw_category,
        "categoryLabel": SUPPORT_CATEGORY_LABELS.get(raw_category, raw_category.replace("_", " ").title()),
        "message": str(row["message"] or ""),
        "status": raw_status,
        "statusLabel": SUPPORT_STATUS_LABELS.get(raw_status, raw_status.replace("_", " ").title()),
        "adminResponse": admin_response,
        "resolvedBy": int(row["resolved_by"]) if "resolved_by" in keys and row["resolved_by"] is not None else None,
        "resolvedByEmail": str(row["resolved_by_email"] if "resolved_by_email" in keys and row["resolved_by_email"] else ""),
        "resolvedAt": format_display_timestamp(resolved_at_iso) if resolved_at_iso else None,
        "resolvedAtIso": resolved_at_iso or None,
        "createdAt": format_display_timestamp(row["created_at"]),
        "createdAtIso": str(row["created_at"] or ""),
        "updatedAt": format_display_timestamp(updated_iso),
        "updatedAtIso": updated_iso,
    }


def create_support_ticket(
    conn: sqlite3.Connection,
    *,
    user: dict,
    subject: str,
    message: str,
    category: str = "general",
    request: Request | None = None,
) -> dict:
    user_id = int(user["id"])
    clean_subject = subject.strip()
    clean_message = message.strip()
    clean_category = (category or "general").strip().lower() or "general"
    now_iso = utc_iso()

    cursor = conn.execute(
        """
        INSERT INTO support_requests (
            user_id, subject, category, message, status, admin_response, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, 'open', '', ?, ?)
        """,
        (user_id, clean_subject, clean_category, clean_message, now_iso, now_iso),
    )
    row_id = int(cursor.lastrowid)
    ticket_code = format_ticket_code(row_id)

    full_name = f"{user.get('first_name', '')} {user.get('last_name', '')}".strip() or user.get("email", "User")
    create_admin_notifications(
        conn,
        title=f"Support Request {ticket_code}",
        message=f"{full_name} submitted: {clean_subject}",
        event_type="support.created",
        action_label="Review Ticket",
        action_path=f"/admin/support?ticketId={row_id}",
        created_at=now_iso,
    )
    log_user_activity(
        conn,
        user_id=user_id,
        category="support",
        action="support.ticket_created",
        description=f"Submitted support ticket {ticket_code}: {clean_subject}",
        metadata={"ticketId": ticket_code, "ticketRowId": row_id, "category": clean_category},
        request=request,
        created_at=now_iso,
        publish_realtime=False,
    )
    publish_admin_event(
        "support.created",
        user_id=user_id,
        data={
            "id": row_id,
            "ticketId": ticket_code,
            "category": clean_category,
            "subject": clean_subject,
        },
    )

    row = conn.execute(
        """
        SELECT sr.*, u.first_name, u.last_name, u.email, u.account_status, u.kyc_status
        FROM support_requests sr
        JOIN users u ON u.id = sr.user_id
        WHERE sr.id = ?
        """,
        (row_id,),
    ).fetchone()
    return {
        "ticket": serialize_support_ticket(row),
        "ticketId": ticket_code,
        "message": f"Support ticket {ticket_code} logged. Our team will respond to {user['email']}.",
    }


def list_user_support_tickets(conn: sqlite3.Connection, *, user_id: int) -> list[dict]:
    rows = conn.execute(
        """
        SELECT sr.*, resolver.email AS resolved_by_email
        FROM support_requests sr
        LEFT JOIN users resolver ON resolver.id = sr.resolved_by
        WHERE sr.user_id = ?
        ORDER BY sr.id DESC
        LIMIT 50
        """,
        (int(user_id),),
    ).fetchall()
    return [serialize_support_ticket(row) for row in rows]


def _support_status_counts(conn: sqlite3.Connection) -> dict[str, int]:
    counts = {"all": 0, "open": 0, "in_progress": 0, "resolved": 0, "closed": 0}
    rows = conn.execute(
        "SELECT LOWER(COALESCE(status, 'open')) AS status, COUNT(*) AS cnt FROM support_requests GROUP BY LOWER(COALESCE(status, 'open'))"
    ).fetchall()
    for row in rows:
        st = str(row["status"] or "open")
        cnt = int(row["cnt"] or 0)
        counts["all"] += cnt
        if st in counts:
            counts[st] += cnt
    return counts


def list_admin_support_tickets(
    conn: sqlite3.Connection,
    *,
    status_filter: str = "all",
    search: str = "",
    page: int = 1,
    limit: int = 10,
) -> dict:
    where = ["1=1"]
    params: list = []

    clean_status = (status_filter or "all").strip().lower()
    if clean_status != "all":
        where.append("LOWER(sr.status) = ?")
        params.append(clean_status)

    clean_search = (search or "").strip().lower()
    if clean_search:
        like = f"%{clean_search}%"
        numeric_id = clean_search.replace("sup-", "").lstrip("0")
        if numeric_id.isdigit():
            where.append(
                "(sr.id = ? OR LOWER(sr.subject) LIKE ? OR LOWER(sr.message) LIKE ? "
                "OR LOWER(sr.category) LIKE ? OR LOWER(u.email) LIKE ? "
                "OR LOWER(u.first_name || ' ' || u.last_name) LIKE ?)"
            )
            params.extend([int(numeric_id), like, like, like, like, like])
        else:
            where.append(
                "(LOWER(sr.subject) LIKE ? OR LOWER(sr.message) LIKE ? "
                "OR LOWER(sr.category) LIKE ? OR LOWER(u.email) LIKE ? "
                "OR LOWER(u.first_name || ' ' || u.last_name) LIKE ?)"
            )
            params.extend([like, like, like, like, like])

    where_sql = " AND ".join(where)
    total = int(
        conn.execute(
            f"""
            SELECT COUNT(*) AS cnt
            FROM support_requests sr
            JOIN users u ON u.id = sr.user_id
            WHERE {where_sql}
            """,
            params,
        ).fetchone()["cnt"]
    )
    meta, offset = build_pagination_meta(total, page, limit)
    rows = conn.execute(
        f"""
        SELECT sr.*, u.first_name, u.last_name, u.email, u.account_status, u.kyc_status,
               resolver.email AS resolved_by_email
        FROM support_requests sr
        JOIN users u ON u.id = sr.user_id
        LEFT JOIN users resolver ON resolver.id = sr.resolved_by
        WHERE {where_sql}
        ORDER BY
            CASE LOWER(sr.status)
                WHEN 'open' THEN 0
                WHEN 'in_progress' THEN 1
                WHEN 'resolved' THEN 2
                ELSE 3
            END ASC,
            sr.id DESC
        LIMIT ? OFFSET ?
        """,
        [*params, limit, offset],
    ).fetchall()

    return {
        "items": [serialize_support_ticket(row) for row in rows],
        **meta,
        "counts": _support_status_counts(conn),
    }


def get_admin_support_ticket(conn: sqlite3.Connection, *, ticket_id: int) -> dict | None:
    row = conn.execute(
        """
        SELECT sr.*, u.first_name, u.last_name, u.email, u.account_status, u.kyc_status,
               resolver.email AS resolved_by_email
        FROM support_requests sr
        JOIN users u ON u.id = sr.user_id
        LEFT JOIN users resolver ON resolver.id = sr.resolved_by
        WHERE sr.id = ?
        """,
        (int(ticket_id),),
    ).fetchone()
    if not row:
        return None
    return serialize_support_ticket(row)


def update_admin_support_ticket(
    conn: sqlite3.Connection,
    *,
    ticket_id: int,
    admin_user: dict,
    status_value: str | None = None,
    admin_response: str | None = None,
) -> dict | None:
    existing = conn.execute(
        """
        SELECT sr.*, u.first_name, u.last_name, u.email
        FROM support_requests sr
        JOIN users u ON u.id = sr.user_id
        WHERE sr.id = ?
        """,
        (int(ticket_id),),
    ).fetchone()
    if not existing:
        return None

    now_iso = utc_iso()
    next_status = (status_value or existing["status"] or "open").strip().lower()
    next_response = (
        admin_response.strip()
        if admin_response is not None
        else str(existing["admin_response"] or "")
    )
    if next_status in {"resolved", "closed"}:
        resolved_by = int(admin_user["id"])
        resolved_at = existing["resolved_at"] or now_iso
    else:
        resolved_by = None
        resolved_at = None

    conn.execute(
        """
        UPDATE support_requests
        SET status = ?, admin_response = ?, resolved_by = ?, resolved_at = ?, updated_at = ?
        WHERE id = ?
        """,
        (next_status, next_response, resolved_by, resolved_at, now_iso, int(ticket_id)),
    )

    ticket_code = format_ticket_code(int(ticket_id))
    user_id = int(existing["user_id"])
    status_label = SUPPORT_STATUS_LABELS.get(next_status, next_status.replace("_", " ").title())
    notice_message = (
        f"Ticket {ticket_code} is now {status_label}: {next_response[:140]}"
        if next_response
        else f"Your support ticket {ticket_code} status changed to {status_label}."
    )
    create_notification(
        conn,
        user_id=user_id,
        title=f"Support Ticket {ticket_code} Updated",
        message=notice_message,
        event_type="support.updated",
        action_label="View Ticket",
        action_path="/dashboard/profile",
        created_at=now_iso,
    )
    log_user_activity(
        conn,
        user_id=user_id,
        category="support",
        action="support.ticket_updated",
        description=f"Support ticket {ticket_code} updated to {status_label} by admin",
        metadata={
            "ticketId": ticket_code,
            "status": next_status,
            "hasResponse": bool(next_response),
        },
        ip_address="",
        created_at=now_iso,
        publish_realtime=False,
    )
    dispatch_event_email(
        conn,
        user_id=user_id,
        event_type="support_update",
        event_key=f"support:{ticket_id}:{next_status}:{now_iso}",
        details={
            "ticketId": ticket_code,
            "subject": existing["subject"],
            "status": status_label,
            "adminResponse": next_response,
        },
        is_mandatory=True,
    )
    publish_user_event(
        user_id,
        "support.updated",
        notify_admins=True,
        data={"id": int(ticket_id), "ticketId": ticket_code, "status": next_status},
    )

    return get_admin_support_ticket(conn, ticket_id=int(ticket_id))
