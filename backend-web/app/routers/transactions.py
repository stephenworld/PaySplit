import csv
import io
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status

from ..database import db_session
from ..helpers import build_pagination_meta, serialize_transaction, utc_now
from ..security import get_current_user
from ..services.activity_service import log_user_activity
from ..services.pdf_service import (
    build_receipt_pdf,
    build_statement_pdf,
    load_receipt_split_context,
)

router = APIRouter(prefix="/transactions", tags=["transactions"])


def _build_filters(
    user_id: int,
    search: str | None,
    type_filter: str | None,
    status_filter: str | None,
    direction: str | None,
    wallet_id: int | None,
    beneficiary_id: int | None,
    date_from: str | None = None,
    date_to: str | None = None,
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
    if date_from and date_from.strip():
        clauses.append("SUBSTR(created_at, 1, 10) >= ?")
        params.append(date_from.strip())
    if date_to and date_to.strip():
        clauses.append("SUBSTR(created_at, 1, 10) <= ?")
        params.append(date_to.strip())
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
    date_from: str | None = None,
    date_to: str | None = None,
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
        date_from,
        date_to,
    )

    with db_session() as conn:
        total_row = conn.execute(
            f"SELECT COUNT(*) AS cnt FROM transactions WHERE {where_sql}",
            params,
        ).fetchone()
        total = int(total_row["cnt"])
        meta, offset = build_pagination_meta(total, page, limit)

        rows = conn.execute(
            f"SELECT * FROM transactions WHERE {where_sql} ORDER BY id DESC LIMIT ? OFFSET ?",
            [*params, limit, offset],
        ).fetchall()

    return {
        "items": [serialize_transaction(row) for row in rows],
        **meta,
    }


@router.get("/export")
def export_transactions_csv(
    search: str | None = None,
    type: str | None = Query(default="all"),
    status_filter: str | None = Query(default="all", alias="status"),
    direction: str | None = Query(default="all"),
    wallet_id: int | None = None,
    beneficiary_id: int | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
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
        date_from,
        date_to,
    )

    with db_session() as conn:
        rows = conn.execute(
            f"SELECT * FROM transactions WHERE {where_sql} ORDER BY id DESC",
            params,
        ).fetchall()

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        ["Reference", "Provider Ref", "Destination", "Type", "Category", "Date", "Status", "Amount"]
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
                row["provider_ref"] if "provider_ref" in row.keys() else "",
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


@router.get("/export/pdf")
def export_transactions_pdf(
    request: Request,
    search: str | None = None,
    type: str | None = Query(default="all"),
    status_filter: str | None = Query(default="all", alias="status"),
    direction: str | None = Query(default="all"),
    wallet_id: int | None = None,
    beneficiary_id: int | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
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
        date_from,
        date_to,
    )
    with db_session() as conn:
        rows = conn.execute(
            f"SELECT * FROM transactions WHERE {where_sql} ORDER BY id DESC",
            params,
        ).fetchall()
        salary_row = conn.execute(
            "SELECT currency FROM salary_profiles WHERE user_id = ?",
            (current_user["id"],),
        ).fetchone()
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="payments_splits",
            action="export.statement_pdf",
            description=f"Exported PDF transaction statement ({len(rows)} rows)",
            metadata={"rowCount": len(rows), "dateFrom": date_from or "", "dateTo": date_to or ""},
            request=request,
        )

    period_label = (
        f"{date_from or 'Start'} to {date_to or 'Present'}"
        if (date_from or date_to)
        else "All Recorded Dates"
    )
    pdf_bytes = build_statement_pdf(
        user=current_user,
        rows=[dict(r) for r in rows],
        period_label=period_label,
        currency=salary_row["currency"] if salary_row and salary_row["currency"] else "NGN",
    )
    export_date = utc_now().strftime("%Y-%m-%d")
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="PaySplit_Statement_{export_date}.pdf"'
        },
    )


@router.get("/{transaction_id}/receipt")
def download_transaction_receipt(
    transaction_id: int,
    request: Request,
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
        if row["status"] != "Success":
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Receipts are only available for completed (Success) transactions.",
            )
        rule_name, execution, execution_items = load_receipt_split_context(conn, row)
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="payments_splits",
            action="export.receipt_pdf",
            description=f"Downloaded PDF receipt for {row['reference']}",
            metadata={"transactionId": transaction_id, "reference": row["reference"]},
            request=request,
        )

    serialized = serialize_transaction(row)
    pdf_bytes = build_receipt_pdf(
        user=current_user,
        txn=serialized,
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
        item_row = conn.execute(
            "SELECT rule_name FROM split_execution_items WHERE transaction_id = ?",
            (transaction_id,),
        ).fetchone()

    serialized = serialize_transaction(row)
    if item_row:
        serialized["ruleName"] = item_row["rule_name"]
    return {"transaction": serialized}
