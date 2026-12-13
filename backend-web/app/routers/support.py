from fastapi import APIRouter, Depends, Request, status

from ..database import db_session
from ..schemas import SupportRequest
from ..security import get_current_user
from ..services.support_service import create_support_ticket, list_user_support_tickets

router = APIRouter(prefix="/support", tags=["support"])


@router.post("", status_code=status.HTTP_201_CREATED)
def create_ticket(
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


@router.get("/my-tickets")
def get_my_tickets(current_user: dict = Depends(get_current_user)):
    with db_session() as conn:
        items = list_user_support_tickets(conn, user_id=int(current_user["id"]))
    return {"items": items}
