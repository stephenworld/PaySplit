from fastapi import APIRouter, Depends, HTTPException, status

from ..database import db_session
from ..helpers import (
    RULE_COLORS,
    compute_rule_amount,
    serialize_split_rule,
    utc_iso,
)
from ..schemas import SplitRuleCreateRequest, SplitRuleUpdateRequest
from ..security import get_current_user

router = APIRouter(prefix="/split-rules", tags=["split-rules"])


def _resolve_destination(
    conn,
    user_id: int,
    destination_type: str,
    wallet_id: int | None,
    beneficiary_id: int | None,
) -> tuple[int | None, int | None, str]:
    if destination_type == "wallet":
        if not wallet_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="wallet_id is required when destination_type is 'wallet'.",
            )
        wallet = conn.execute(
            "SELECT id, name FROM wallets WHERE id = ? AND user_id = ?",
            (wallet_id, user_id),
        ).fetchone()
        if not wallet:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Target wallet not found.",
            )
        return wallet["id"], None, f"{wallet['name']} (wallet)"

    if not beneficiary_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="beneficiary_id is required when destination_type is 'beneficiary'.",
        )
    ben = conn.execute(
        "SELECT id, name, bank_name FROM beneficiaries WHERE id = ? AND user_id = ?",
        (beneficiary_id, user_id),
    ).fetchone()
    if not ben:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target beneficiary not found.",
        )
    return None, ben["id"], f"{ben['name']} ({ben['bank_name']})"


def _validate_allocation_budget(
    conn,
    user_id: int,
    method: str,
    value: float,
    exclude_rule_id: int | None = None,
) -> None:
    if method == "percentage" and value > 100:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Percentage allocation cannot exceed 100%.",
        )

    salary_row = conn.execute(
        "SELECT monthly_salary FROM salary_profiles WHERE user_id = ?",
        (user_id,),
    ).fetchone()
    monthly_salary = float(salary_row["monthly_salary"]) if salary_row else 0.0
    if monthly_salary <= 0:
        return

    other_rules = conn.execute(
        """
        SELECT id, method, value FROM split_rules
        WHERE user_id = ? AND status = 'active'
        """,
        (user_id,),
    ).fetchall()

    other_allocated = sum(
        compute_rule_amount(r, monthly_salary)
        for r in other_rules
        if r["id"] != exclude_rule_id
    )
    projected = compute_rule_amount({"method": method, "value": value}, monthly_salary)

    if other_allocated + projected > monthly_salary:
        available = max(0.0, monthly_salary - other_allocated)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Rule exceeds available unallocated salary (₦{available:,.0f} remaining).",
        )


@router.get("")
def list_split_rules(current_user: dict = Depends(get_current_user)):
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM split_rules WHERE user_id = ? ORDER BY priority ASC, id DESC",
            (current_user["id"],),
        ).fetchall()
    return {"splitRules": [serialize_split_rule(row) for row in rows]}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_split_rule(
    payload: SplitRuleCreateRequest,
    current_user: dict = Depends(get_current_user),
):
    now_iso = utc_iso()
    user_id = current_user["id"]

    with db_session() as conn:
        wallet_id, beneficiary_id, label = _resolve_destination(
            conn,
            user_id,
            payload.destination_type,
            payload.wallet_id,
            payload.beneficiary_id,
        )
        _validate_allocation_budget(conn, user_id, payload.method, payload.value)

        count_row = conn.execute(
            "SELECT COUNT(*) AS cnt FROM split_rules WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        color = RULE_COLORS[count_row["cnt"] % len(RULE_COLORS)]

        cursor = conn.execute(
            """
            INSERT INTO split_rules (
                user_id, name, priority, destination_type, wallet_id, beneficiary_id,
                destination_label, method, value, status, color, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
            """,
            (
                user_id,
                payload.name.strip(),
                payload.priority,
                payload.destination_type,
                wallet_id,
                beneficiary_id,
                label,
                payload.method,
                payload.value,
                color,
                now_iso,
                now_iso,
            ),
        )
        created = conn.execute(
            "SELECT * FROM split_rules WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()

    return {"splitRule": serialize_split_rule(created)}


@router.patch("/{rule_id}")
def update_split_rule(
    rule_id: int,
    payload: SplitRuleUpdateRequest,
    current_user: dict = Depends(get_current_user),
):
    now_iso = utc_iso()
    user_id = current_user["id"]

    with db_session() as conn:
        existing = conn.execute(
            "SELECT * FROM split_rules WHERE id = ? AND user_id = ?",
            (rule_id, user_id),
        ).fetchone()
        if not existing:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Split rule not found.",
            )

        next_type = payload.destination_type or existing["destination_type"]
        next_wallet_id = (
            payload.wallet_id
            if payload.wallet_id is not None
            else existing["wallet_id"]
        )
        next_ben_id = (
            payload.beneficiary_id
            if payload.beneficiary_id is not None
            else existing["beneficiary_id"]
        )
        wallet_id, beneficiary_id, label = _resolve_destination(
            conn, user_id, next_type, next_wallet_id, next_ben_id
        )

        next_method = payload.method or existing["method"]
        next_value = float(payload.value) if payload.value is not None else float(existing["value"])

        if existing["status"] == "active":
            _validate_allocation_budget(
                conn, user_id, next_method, next_value, exclude_rule_id=rule_id
            )

        conn.execute(
            """
            UPDATE split_rules
            SET name = ?, priority = ?, destination_type = ?, wallet_id = ?, beneficiary_id = ?,
                destination_label = ?, method = ?, value = ?, updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (
                payload.name.strip() if payload.name is not None else existing["name"],
                payload.priority if payload.priority is not None else existing["priority"],
                next_type,
                wallet_id,
                beneficiary_id,
                label,
                next_method,
                next_value,
                now_iso,
                rule_id,
                user_id,
            ),
        )
        updated = conn.execute(
            "SELECT * FROM split_rules WHERE id = ?",
            (rule_id,),
        ).fetchone()

    return {"splitRule": serialize_split_rule(updated)}


@router.patch("/{rule_id}/toggle")
def toggle_split_rule(
    rule_id: int,
    current_user: dict = Depends(get_current_user),
):
    now_iso = utc_iso()
    user_id = current_user["id"]

    with db_session() as conn:
        existing = conn.execute(
            "SELECT * FROM split_rules WHERE id = ? AND user_id = ?",
            (rule_id, user_id),
        ).fetchone()
        if not existing:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Split rule not found.",
            )

        next_status = "paused" if existing["status"] == "active" else "active"
        if next_status == "active":
            _validate_allocation_budget(
                conn,
                user_id,
                existing["method"],
                float(existing["value"]),
                exclude_rule_id=rule_id,
            )

        conn.execute(
            "UPDATE split_rules SET status = ?, updated_at = ? WHERE id = ?",
            (next_status, now_iso, rule_id),
        )
        updated = conn.execute(
            "SELECT * FROM split_rules WHERE id = ?",
            (rule_id,),
        ).fetchone()

    return {"splitRule": serialize_split_rule(updated)}


@router.delete("/{rule_id}")
def delete_split_rule(
    rule_id: int,
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        cursor = conn.execute(
            "DELETE FROM split_rules WHERE id = ? AND user_id = ?",
            (rule_id, current_user["id"]),
        )
        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Split rule not found.",
            )
    return {"deleted": True}
