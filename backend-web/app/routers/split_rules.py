from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status

from ..database import db_session
from ..helpers import (
    RULE_COLORS,
    build_pagination_meta,
    compute_rule_amount,
    serialize_split_rule,
    utc_iso,
)
from ..schemas import SplitRuleCreateRequest, SplitRuleUpdateRequest
from ..security import (
    get_current_user,
    is_user_financially_eligible,
    require_financial_eligibility,
)
from ..services.activity_service import log_user_activity
from ..services.ledger_service import get_idempotent_response, save_idempotent_response
from ..services.realtime_service import publish_user_event
from ..services.split_service import (
    run_manual_split,
    serialize_execution,
    serialize_execution_item,
)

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


def _ensure_unique_destination_rule(
    conn,
    user_id: int,
    destination_type: str,
    wallet_id: int | None,
    beneficiary_id: int | None,
    exclude_rule_id: int | None = None,
) -> None:
    """Enforce PRD FR-14: at most one split rule per Wallet or Beneficiary."""
    if destination_type == "wallet" and wallet_id is not None:
        existing = conn.execute(
            """
            SELECT id, name FROM split_rules
            WHERE user_id = ? AND wallet_id = ? AND (? IS NULL OR id != ?)
            """,
            (user_id, wallet_id, exclude_rule_id, exclude_rule_id),
        ).fetchone()
    elif destination_type == "beneficiary" and beneficiary_id is not None:
        existing = conn.execute(
            """
            SELECT id, name FROM split_rules
            WHERE user_id = ? AND beneficiary_id = ? AND (? IS NULL OR id != ?)
            """,
            (user_id, beneficiary_id, exclude_rule_id, exclude_rule_id),
        ).fetchone()
    else:
        existing = None

    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"This destination already has a split rule ({existing['name']}). Please reconfigure the existing rule instead.",
        )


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

    other_rules = conn.execute(
        """
        SELECT id, method, value FROM split_rules
        WHERE user_id = ? AND status = 'active'
        """,
        (user_id,),
    ).fetchall()

    if method == "percentage":
        other_pct = sum(
            float(r["value"])
            for r in other_rules
            if r["id"] != exclude_rule_id and r["method"] == "percentage"
        )
        if other_pct + float(value) > 100.0 + 1e-9:
            available_pct = max(0.0, round(100.0 - other_pct, 2))
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Percentage split total cannot exceed 100% ({available_pct:g}% remaining).",
            )

    salary_row = conn.execute(
        "SELECT monthly_salary FROM salary_profiles WHERE user_id = ?",
        (user_id,),
    ).fetchone()
    monthly_salary = float(salary_row["monthly_salary"]) if salary_row else 0.0
    if monthly_salary <= 0:
        return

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
            "SELECT * FROM split_rules WHERE user_id = ? ORDER BY priority ASC, id ASC",
            (current_user["id"],),
        ).fetchall()
    return {"splitRules": [serialize_split_rule(row) for row in rows]}


@router.get("/executions")
def list_split_executions(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=100),
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]
    with db_session() as conn:
        total = int(
            conn.execute(
                "SELECT COUNT(*) AS cnt FROM split_executions WHERE user_id = ?",
                (user_id,),
            ).fetchone()["cnt"]
        )
        meta, offset = build_pagination_meta(total, page, limit)
        exec_rows = conn.execute(
            """
            SELECT * FROM split_executions
            WHERE user_id = ?
            ORDER BY id DESC
            LIMIT ? OFFSET ?
            """,
            (user_id, limit, offset),
        ).fetchall()
        executions = []
        for ex in exec_rows:
            item_rows = conn.execute(
                """
                SELECT * FROM split_execution_items
                WHERE execution_id = ?
                ORDER BY priority ASC, id ASC
                """,
                (ex["id"],),
            ).fetchall()
            executions.append(
                serialize_execution(
                    ex, items=[serialize_execution_item(i) for i in item_rows]
                )
            )
    return {
        "executions": executions,
        "items": executions,
        **meta,
    }


@router.get("/executions/{execution_id}")
def get_split_execution_detail(
    execution_id: int,
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        ex = conn.execute(
            "SELECT * FROM split_executions WHERE id = ? AND user_id = ?",
            (execution_id, current_user["id"]),
        ).fetchone()
        if not ex:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Split execution record not found.",
            )
        item_rows = conn.execute(
            """
            SELECT * FROM split_execution_items
            WHERE execution_id = ?
            ORDER BY priority ASC, id ASC
            """,
            (execution_id,),
        ).fetchall()
    return {
        "execution": serialize_execution(
            ex, items=[serialize_execution_item(i) for i in item_rows]
        )
    }


@router.post("/run-now")
def trigger_manual_split_run(
    request: Request,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    current_user: dict = Depends(require_financial_eligibility),
):
    """FR-18: Manually evaluate active rules against available unallocated salary balance."""
    user_id = current_user["id"]
    with db_session(immediate=True) as conn:
        cached = get_idempotent_response(
            conn,
            user_id=user_id,
            scope="split_run_now",
            idempotency_key=idempotency_key,
        )
        if cached is not None:
            return cached

        salary_row = conn.execute(
            "SELECT salary_balance FROM salary_profiles WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        available = float(salary_row["salary_balance"]) if salary_row else 0.0
        if available <= 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="No available unallocated salary balance to split.",
            )

        active_count = int(
            conn.execute(
                "SELECT COUNT(*) AS cnt FROM split_rules WHERE user_id = ? AND status = 'active'",
                (user_id,),
            ).fetchone()["cnt"]
        )
        if active_count == 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Activate at least one split rule before running a manual split.",
            )

        execution = run_manual_split(conn, user_id=user_id)
        updated_salary = conn.execute(
            "SELECT salary_balance FROM salary_profiles WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        payload = {
            "execution": execution,
            "salaryBalance": float(updated_salary["salary_balance"]) if updated_salary else 0.0,
        }
        save_idempotent_response(
            conn,
            user_id=user_id,
            scope="split_run_now",
            idempotency_key=idempotency_key,
            payload=payload,
            resource_id=execution["id"],
        )
        log_user_activity(
            conn,
            user_id=user_id,
            category="payments_splits",
            action="split.manual_run",
            description=f"Triggered manual split execution {execution.get('payId')}",
            metadata={"executionId": execution["id"], "payId": execution.get("payId")},
            request=request,
        )
    publish_user_event(
        user_id,
        "split.executed",
        data={"executionId": execution["id"], "payId": execution.get("payId")},
    )
    return payload


@router.post("", status_code=status.HTTP_201_CREATED)
def create_split_rule(
    payload: SplitRuleCreateRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    now_iso = utc_iso()
    user_id = current_user["id"]

    if payload.status == "active":
        eligible, reason = is_user_financially_eligible(current_user)
        if not eligible:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=reason,
            )

    with db_session() as conn:
        wallet_id, beneficiary_id, label = _resolve_destination(
            conn,
            user_id,
            payload.destination_type,
            payload.wallet_id,
            payload.beneficiary_id,
        )
        _ensure_unique_destination_rule(
            conn, user_id, payload.destination_type, wallet_id, beneficiary_id
        )
        if payload.status == "active":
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
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                payload.status,
                color,
                now_iso,
                now_iso,
            ),
        )
        created = conn.execute(
            "SELECT * FROM split_rules WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()
        log_user_activity(
            conn,
            user_id=user_id,
            category="rules_destinations",
            action="split_rule.created",
            description=f"Created split rule '{payload.name.strip()}' ({payload.method}: {payload.value})",
            metadata={"ruleId": int(cursor.lastrowid), "method": payload.method, "value": payload.value, "status": payload.status},
            request=request,
            created_at=now_iso,
        )

    publish_user_event(user_id, "data.changed", data={"resource": "split_rules"})
    return {"splitRule": serialize_split_rule(created)}


@router.patch("/{rule_id}")
def update_split_rule(
    rule_id: int,
    payload: SplitRuleUpdateRequest,
    request: Request,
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

        next_status = payload.status or existing["status"]
        if next_status == "active":
            eligible, reason = is_user_financially_eligible(current_user)
            if not eligible:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=reason,
                )

        next_type = payload.destination_type or existing["destination_type"]
        if next_type == "wallet":
            next_wallet_id = (
                payload.wallet_id
                if payload.wallet_id is not None
                else existing["wallet_id"]
            )
            next_ben_id = None
        else:
            next_wallet_id = None
            next_ben_id = (
                payload.beneficiary_id
                if payload.beneficiary_id is not None
                else existing["beneficiary_id"]
            )
        wallet_id, beneficiary_id, label = _resolve_destination(
            conn, user_id, next_type, next_wallet_id, next_ben_id
        )
        _ensure_unique_destination_rule(
            conn,
            user_id,
            next_type,
            wallet_id,
            beneficiary_id,
            exclude_rule_id=rule_id,
        )

        next_method = payload.method or existing["method"]
        next_value = float(payload.value) if payload.value is not None else float(existing["value"])

        if next_status == "active":
            _validate_allocation_budget(
                conn, user_id, next_method, next_value, exclude_rule_id=rule_id
            )

        conn.execute(
            """
            UPDATE split_rules
            SET name = ?, priority = ?, destination_type = ?, wallet_id = ?, beneficiary_id = ?,
                destination_label = ?, method = ?, value = ?, status = ?, updated_at = ?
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
                next_status,
                now_iso,
                rule_id,
                user_id,
            ),
        )
        updated = conn.execute(
            "SELECT * FROM split_rules WHERE id = ?",
            (rule_id,),
        ).fetchone()
        log_user_activity(
            conn,
            user_id=user_id,
            category="rules_destinations",
            action="split_rule.updated",
            description=f"Updated split rule '{updated['name']}' ({next_method}: {next_value})",
            metadata={"ruleId": rule_id, "method": next_method, "value": next_value, "status": next_status},
            request=request,
            created_at=now_iso,
        )

    publish_user_event(user_id, "data.changed", data={"resource": "split_rules"})
    return {"splitRule": serialize_split_rule(updated)}


@router.patch("/{rule_id}/toggle")
def toggle_split_rule(
    rule_id: int,
    request: Request,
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
            eligible, reason = is_user_financially_eligible(current_user)
            if not eligible:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=reason,
                )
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
        log_user_activity(
            conn,
            user_id=user_id,
            category="rules_destinations",
            action="split_rule.toggled",
            description=f"Toggled split rule '{existing['name']}' to {next_status}",
            metadata={"ruleId": rule_id, "status": next_status},
            request=request,
            created_at=now_iso,
        )

    publish_user_event(user_id, "data.changed", data={"resource": "split_rules"})
    return {"splitRule": serialize_split_rule(updated)}


@router.delete("/{rule_id}")
def delete_split_rule(
    rule_id: int,
    request: Request,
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
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="rules_destinations",
            action="split_rule.deleted",
            description=f"Deleted split rule #{rule_id}",
            metadata={"ruleId": rule_id},
            request=request,
        )
    publish_user_event(int(current_user["id"]), "data.changed", data={"resource": "split_rules"})
    return {"deleted": True}
