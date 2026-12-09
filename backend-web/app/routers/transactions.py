import csv
import io
import math
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status

from ..database import db_session
from ..helpers import serialize_transaction
from ..security import get_current_user

router = APIRouter(prefix="/transactions", tags=["transactions"])


def _build_filters(
    user_id: int,
    search: str | None,
    type_filter: str | None,
    status_filter: str | None,
    direction: str | None,
    wallet_id: int | None,
    beneficiary_id: int | None,
) -> tuple[str, list]:
    clauses = ["user_id = ?"]
    params: list = [user_id]

    if type_filter and type_filter != "all":
        clauses.append("type = ?")
        params.append(type_filter)
    if status_filter and status_filter != "all":
        clauses.append("status = ?")
        params.append(status_filter)
    if direction and direction != "all":
        clauses.append("direction = ?")
        params.append(direction)
    if wallet_id is not None:
        clauses.append("wallet_id = ?")
        params.append(wallet_id)
    if beneficiary_id is not None:
        clauses.append("beneficiary_id = ?")
        params.append(beneficiary_id)
    if search and search.strip():
        like = f"%{search.strip()}%"
        clauses.append("(reference LIKE ? OR destination LIKE ? OR category LIKE ?)")
        params.extend([like, like, like])

    return " AND ".join(clauses), params


@router.get("")
def list_transactions(
    search: str | None = None,
    type: str | None = Query(default="all"),
    status_filter: str | None = Query(default="all", alias="status"),
    direction: str | None = Query(default="all"),
    wallet_id: int | None = None,
    beneficiary_id: int | None = None,
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=100),
    current_user: dict = Depends(get_current_user),
):
    where_sql, params = _build_filters(
        current_user["id"],
        search,
        type,
        status_filter,
        direction,
        wallet_id,
        beneficiary_id,
    )

    with db_session() as conn:
        total_row = conn.execute(
            f"SELECT COUNT(*) AS cnt FROM transactions WHERE {where_sql}",
            params,
        ).fetchone()
        total = int(total_row["cnt"])
        total_pages = max(1, math.ceil(total / limit))
        offset = (page - 1) * limit

        rows = conn.execute(
            f"SELECT * FROM transactions WHERE {where_sql} ORDER BY id DESC LIMIT ? OFFSET ?",
            [*params, limit, offset],
        ).fetchall()

    return {
        "items": [serialize_transaction(row) for row in rows],
        "total": total,
        "page": page,
        "limit": limit,
        "totalPages": total_pages,
    }


@router.get("/export")
def export_transactions_csv(
    search: str | None = None,
    type: str | None = Query(default="all"),
    status_filter: str | None = Query(default="all", alias="status"),
    direction: str | None = Query(default="all"),
    current_user: dict = Depends(get_current_user),
):
    where_sql, params = _build_filters(
        current_user["id"], search, type, status_filter, direction, None, None
    )

    with db_session() as conn:
        rows = conn.execute(
            f"SELECT * FROM transactions WHERE {where_sql} ORDER BY id DESC",
            params,
        ).fetchall()

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        ["Reference", "Destination", "Type", "Category", "Date", "Status", "Amount"]
    )
    for row in rows:
        signed_amount = (
            float(row["amount"])
            if row["direction"] == "inflow"
            else -float(row["amount"])
        )
        writer.writerow(
            [
                row["reference"],
                row["destination"],
                row["destination_type"],
                row["category"],
                row["created_at"],
                row["status"],
                signed_amount,
            ]
        )

    return Response(
        content=buffer.getvalue(),
        media_type="text/csv",
        headers={
            "Content-Disposition": 'attachment; filename="paysplit-transactions.csv"'
        },
    )


@router.get("/{transaction_id}")
def get_transaction_detail(
    transaction_id: int,
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        row = conn.execute(
            "SELECT * FROM transactions WHERE id = ? AND user_id = ?",
            (transaction_id, current_user["id"]),
        ).fetchone()
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Transaction not found.",
        )
    return {"transaction": serialize_transaction(row)}
