from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..database import db_session
from ..security import get_current_user
from ..services.notifications_service import (
    list_user_notifications,
    serialize_notification,
)
from ..services.realtime_service import publish_user_event

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("")
def get_notifications(
    filter: Literal["all", "unread"] = Query("all"),
    limit: int = Query(30, ge=1, le=100),
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        return list_user_notifications(
            conn,
            user_id=int(current_user["id"]),
            filter_mode=filter,
            limit=limit,
        )


@router.patch("/{notification_id}/read")
def mark_single_notification_read(
    notification_id: int,
    current_user: dict = Depends(get_current_user),
):
    user_id = int(current_user["id"])
    with db_session() as conn:
        existing = conn.execute(
            "SELECT * FROM notifications WHERE id = ? AND user_id = ?",
            (notification_id, user_id),
        ).fetchone()
        if not existing:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Notification not found.",
            )
        conn.execute(
            "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?",
            (notification_id, user_id),
        )
        updated = conn.execute(
            "SELECT * FROM notifications WHERE id = ?",
            (notification_id,),
        ).fetchone()
        unread_count = int(
            conn.execute(
                "SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0",
                (user_id,),
            ).fetchone()["cnt"]
        )

    publish_user_event(
        user_id,
        "data.changed",
        data={"resource": "notifications"},
        notify_admins=False,
    )
    return {
        "ok": True,
        "notification": serialize_notification(updated),
        "unreadCount": unread_count,
    }


@router.post("/read-all")
def mark_all_notifications_read(
    current_user: dict = Depends(get_current_user),
):
    user_id = int(current_user["id"])
    with db_session() as conn:
        conn.execute(
            "UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0",
            (user_id,),
        )
    publish_user_event(
        user_id,
        "data.changed",
        data={"resource": "notifications"},
        notify_admins=False,
    )
    return {"ok": True, "unreadCount": 0}
