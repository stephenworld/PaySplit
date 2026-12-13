import sqlite3

from ..helpers import format_display_timestamp, utc_iso


DEFAULT_TITLES_BY_EVENT = {
    "payment.received": "Deposit Received",
    "split.executed": "Split Executed",
    "salary.paid": "Salary Paid",
    "kyc.updated": "KYC Verification",
    "user.registered": "New User Signup",
    "support.created": "New Support Request",
    "support.updated": "Support Ticket Update",
    "account.alert": "Account Alert",
    "system": "System Update",
}


def _infer_event_metadata(row: sqlite3.Row | dict) -> tuple[str, str]:
    keys = row.keys() if hasattr(row, "keys") else row
    raw_event = str(row["event_type"] if "event_type" in keys else "" or "").strip()
    raw_title = str(row["title"] if "title" in keys else "" or "").strip()
    action_path = str(row["action_path"] or "")
    msg_lower = str(row["message"] or "").lower()

    if not raw_event or raw_event == "system":
        if "onboarding" in action_path or "kyc" in msg_lower or "identity" in msg_lower:
            raw_event = "kyc.updated"
        elif "did not settle" in msg_lower or "failed" in msg_lower:
            raw_event = "account.alert"
        elif "split" in msg_lower:
            raw_event = "split.executed"
        elif "salary" in msg_lower or "deposit" in msg_lower:
            raw_event = "payment.received"
        else:
            raw_event = raw_event or "system"

    resolved_title = raw_title or DEFAULT_TITLES_BY_EVENT.get(raw_event, "Notification")
    return raw_event, resolved_title


def serialize_notification(row: sqlite3.Row | dict) -> dict:
    event_type, title = _infer_event_metadata(row)
    action_path = str(row["action_path"] or "/dashboard")
    if action_path == "/dashboard/transaction":
        action_path = "/dashboard/transactions"
    return {
        "id": int(row["id"]),
        "title": title,
        "message": str(row["message"] or ""),
        "eventType": event_type,
        "actionLabel": str(row["action_label"] or "View"),
        "actionPath": action_path,
        "isRead": bool(row["is_read"]),
        "createdAt": format_display_timestamp(row["created_at"]),
        "createdAtIso": str(row["created_at"] or ""),
    }


def create_notification(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    title: str,
    message: str,
    event_type: str = "system",
    action_label: str = "View",
    action_path: str = "/dashboard",
    created_at: str | None = None,
) -> int:
    ts = created_at or utc_iso()
    cursor = conn.execute(
        """
        INSERT INTO notifications (
            user_id, title, event_type, message, action_label, action_path, is_read, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
        """,
        (int(user_id), title.strip(), event_type, message.strip(), action_label, action_path, ts),
    )
    return int(cursor.lastrowid)


def create_admin_notifications(
    conn: sqlite3.Connection,
    *,
    title: str,
    message: str,
    event_type: str = "system",
    action_label: str = "Review",
    action_path: str = "/admin",
    created_at: str | None = None,
) -> list[int]:
    admins = conn.execute(
        "SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND account_status = 'active'"
    ).fetchall()
    ts = created_at or utc_iso()
    created_ids: list[int] = []
    for admin in admins:
        created_ids.append(
            create_notification(
                conn,
                user_id=int(admin["id"]),
                title=title,
                message=message,
                event_type=event_type,
                action_label=action_label,
                action_path=action_path,
                created_at=ts,
            )
        )
    return created_ids


def list_user_notifications(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    filter_mode: str = "all",
    limit: int = 30,
) -> dict:
    unread_count = int(
        conn.execute(
            "SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0",
            (user_id,),
        ).fetchone()["cnt"]
    )
    if filter_mode == "unread":
        rows = conn.execute(
            """
            SELECT * FROM notifications
            WHERE user_id = ? AND is_read = 0
            ORDER BY id DESC LIMIT ?
            """,
            (user_id, limit),
        ).fetchall()
    else:
        rows = conn.execute(
            """
            SELECT * FROM notifications
            WHERE user_id = ?
            ORDER BY id DESC LIMIT ?
            """,
            (user_id, limit),
        ).fetchall()

    return {
        "items": [serialize_notification(row) for row in rows],
        "unreadCount": unread_count,
    }
