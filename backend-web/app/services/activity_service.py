import json
import sqlite3
from fastapi import Request

from ..helpers import build_pagination_meta, format_display_timestamp, utc_iso
from .realtime_service import publish_admin_event


CATEGORY_LABELS = {
    "auth_kyc": "Auth & KYC",
    "payments_splits": "Payments & Splits",
    "rules_destinations": "Rules & Destinations",
    "support": "Support",
}


def extract_client_ip(request: Request | None) -> str:
    """Extract the client IP address safely behind reverse proxies."""
    if request is None:
        return ""
    forwarded_for = (request.headers.get("x-forwarded-for") or "").strip()
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()[:64]
    real_ip = (request.headers.get("x-real-ip") or "").strip()
    if real_ip:
        return real_ip[:64]
    if request.client and request.client.host:
        return str(request.client.host)[:64]
    return ""


def _parse_metadata(raw_json: str | None) -> dict:
    if not raw_json:
        return {}
    try:
        parsed = json.loads(raw_json)
        return parsed if isinstance(parsed, dict) else {"value": parsed}
    except (TypeError, ValueError):
        return {}


def serialize_user_activity(row: sqlite3.Row) -> dict:
    category = str(row["category"] or "auth_kyc")
    return {
        "id": int(row["id"]),
        "userId": int(row["user_id"]),
        "category": category,
        "categoryLabel": CATEGORY_LABELS.get(category, category.replace("_", " ").title()),
        "action": str(row["action"] or ""),
        "description": str(row["description"] or ""),
        "metadata": _parse_metadata(row["metadata_json"]),
        "ipAddress": str(row["ip_address"] or ""),
        "createdAt": format_display_timestamp(row["created_at"]),
        "createdAtIso": str(row["created_at"] or ""),
    }


def log_user_activity(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    category: str,
    action: str,
    description: str,
    metadata: dict | None = None,
    ip_address: str | None = None,
    request: Request | None = None,
    created_at: str | None = None,
    publish_realtime: bool = True,
) -> int:
    """Append an immutable per-user activity entry and notify connected admin views."""
    clean_user_id = int(user_id)
    ts = created_at or utc_iso()
    resolved_ip = (ip_address if ip_address is not None else extract_client_ip(request)) or ""
    metadata_str = json.dumps(metadata or {}, default=str)
    cursor = conn.execute(
        """
        INSERT INTO user_activities (
            user_id, category, action, description, metadata_json, ip_address, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            clean_user_id,
            category.strip(),
            action.strip(),
            description.strip(),
            metadata_str,
            resolved_ip,
            ts,
        ),
    )
    activity_id = int(cursor.lastrowid)
    if publish_realtime:
        publish_admin_event(
            "user.activity",
            user_id=clean_user_id,
            data={
                "activityId": activity_id,
                "category": category.strip(),
                "action": action.strip(),
            },
        )
    return activity_id


def list_user_activities(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    category: str = "all",
    search: str = "",
    page: int = 1,
    limit: int = 10,
) -> dict:
    where = ["user_id = ?"]
    params: list = [int(user_id)]

    clean_category = (category or "all").strip().lower()
    if clean_category != "all":
        where.append("category = ?")
        params.append(clean_category)

    clean_search = (search or "").strip().lower()
    if clean_search:
        like = f"%{clean_search}%"
        where.append(
            "(LOWER(action) LIKE ? OR LOWER(description) LIKE ? OR LOWER(metadata_json) LIKE ?)"
        )
        params.extend([like, like, like])

    where_sql = " AND ".join(where)
    total = int(
        conn.execute(
            f"SELECT COUNT(*) AS cnt FROM user_activities WHERE {where_sql}",
            params,
        ).fetchone()["cnt"]
    )
    meta, offset = build_pagination_meta(total, page, limit)
    rows = conn.execute(
        f"""
        SELECT * FROM user_activities
        WHERE {where_sql}
        ORDER BY id DESC
        LIMIT ? OFFSET ?
        """,
        [*params, limit, offset],
    ).fetchall()

    return {
        "items": [serialize_user_activity(row) for row in rows],
        **meta,
    }
