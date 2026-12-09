from datetime import datetime
from fastapi import APIRouter, Depends

from ..database import db_session
from ..helpers import (
    compute_rule_amount,
    serialize_beneficiary,
    serialize_split_rule,
    serialize_transaction,
    serialize_user,
    serialize_wallet,
    utc_iso,
)
from ..schemas import PartitionSetupRequest, SalaryDepositRequest
from ..security import get_current_user

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


def _build_cash_flow_series(transactions: list[dict]) -> list[dict]:
    if not transactions:
        return []

    buckets: dict[str, dict] = {}
    for txn in transactions:
        try:
            dt = datetime.fromisoformat(txn["created_at"])
            label = dt.strftime("%b %y")
        except ValueError:
            continue
        if label not in buckets:
            buckets[label] = {"month": label, "wallets": 0.0, "beneficiaries": 0.0}
        if txn["type"] == "wallet" and txn["direction"] == "outflow":
            buckets[label]["wallets"] += float(txn["amount"])
        elif txn["type"] == "beneficiary":
            buckets[label]["beneficiaries"] += float(txn["amount"])

    return list(buckets.values())[-9:]


@router.get("/summary")
def get_dashboard_summary(current_user: dict = Depends(get_current_user)):
    user_id = current_user["id"]
    with db_session() as conn:
        salary_row = conn.execute(
            "SELECT * FROM salary_profiles WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        wallet_rows = conn.execute(
            "SELECT * FROM wallets WHERE user_id = ? ORDER BY id DESC",
            (user_id,),
        ).fetchall()
        beneficiary_rows = conn.execute(
            "SELECT * FROM beneficiaries WHERE user_id = ? ORDER BY id DESC",
            (user_id,),
        ).fetchall()
        rule_rows = conn.execute(
            "SELECT * FROM split_rules WHERE user_id = ? ORDER BY priority ASC, id DESC",
            (user_id,),
        ).fetchall()
        txn_rows = conn.execute(
            "SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50",
            (user_id,),
        ).fetchall()
        notif_rows = conn.execute(
            "SELECT * FROM notifications WHERE user_id = ? AND is_read = 0 ORDER BY id DESC",
            (user_id,),
        ).fetchall()

    salary_profile = dict(salary_row) if salary_row else {}
    monthly_salary = float(salary_profile.get("monthly_salary", 0))
    salary_balance = float(salary_profile.get("salary_balance", 0))
    active_rules = [r for r in rule_rows if r["status"] == "active"]

    wallets_monthly = sum(
        compute_rule_amount(r, monthly_salary)
        for r in active_rules
        if r["destination_type"] == "wallet"
    )
    beneficiaries_monthly = sum(
        compute_rule_amount(r, monthly_salary)
        for r in active_rules
        if r["destination_type"] == "beneficiary"
    )
    split_allocation = wallets_monthly + beneficiaries_monthly
    remaining = max(0.0, monthly_salary - split_allocation)

    serialized_wallets = [serialize_wallet(w) for w in wallet_rows]
    serialized_txns = [serialize_transaction(t) for t in txn_rows]
    raw_txns = [dict(t) for t in txn_rows]

    is_ready = bool(current_user["onboarding_completed"]) and (
        bool(salary_profile.get("partitions_configured")) or salary_balance > 0
    )

    return {
        "user": serialize_user(current_user),
        "salaryIncome": {
            "employer": salary_profile.get("employer", ""),
            "currency": salary_profile.get("currency", "NGN"),
            "monthlySalary": monthly_salary,
            "expectedPayday": salary_profile.get("expected_payday", "28th"),
        },
        "salaryBalance": salary_balance,
        "splitAllocation": split_allocation,
        "walletsMonthlyAllocation": wallets_monthly,
        "beneficiariesMonthlyAllocation": beneficiaries_monthly,
        "remainingSalary": remaining,
        "partitionsConfigured": bool(salary_profile.get("partitions_configured")),
        "linkedPaymentMethod": {
            "type": salary_profile.get("payment_method_type", ""),
            "provider": salary_profile.get("payment_provider", ""),
            "label": salary_profile.get("payment_label", ""),
            "last4": salary_profile.get("payment_last4", ""),
        },
        "nextSplitRun": salary_profile.get("next_split_run") or (
            f"Every {salary_profile.get('expected_payday', '28th')}"
            if active_rules
            else None
        ),
        "fundStatus": "Ready" if is_ready else "Unavailable",
        "wallets": serialized_wallets,
        "beneficiaries": [serialize_beneficiary(b) for b in beneficiary_rows],
        "splitRules": [serialize_split_rule(r) for r in rule_rows],
        "recentActivities": serialized_txns[:10],
        "cashFlowSeries": _build_cash_flow_series(raw_txns),
        "notifications": [
            {
                "id": n["id"],
                "message": n["message"],
                "actionLabel": n["action_label"],
                "actionPath": n["action_path"],
            }
            for n in notif_rows
        ],
    }


@router.post("/partitions/setup")
def complete_partition_setup(
    payload: PartitionSetupRequest,
    current_user: dict = Depends(get_current_user),
):
    now_iso = utc_iso()
    user_id = current_user["id"]

    payment_label = ""
    if payload.payment_method_type == "bank" and payload.payment_provider:
        payment_label = f"Direct deposit via {payload.payment_provider}"
    elif payload.payment_method_type == "card":
        suffix = f" (•••• {payload.payment_last4})" if payload.payment_last4 else ""
        payment_label = f"Direct debit via linked card{suffix}"

    with db_session() as conn:
        conn.execute(
            """
            UPDATE salary_profiles
            SET employer = ?,
                currency = ?,
                monthly_salary = ?,
                expected_payday = ?,
                payment_method_type = COALESCE(?, payment_method_type),
                payment_provider = COALESCE(?, payment_provider),
                payment_label = CASE WHEN ? != '' THEN ? ELSE payment_label END,
                payment_last4 = COALESCE(?, payment_last4),
                partitions_configured = 1,
                next_split_run = ?,
                updated_at = ?
            WHERE user_id = ?
            """,
            (
                payload.employer.strip(),
                payload.currency.strip().upper(),
                payload.monthly_salary,
                payload.expected_payday.strip(),
                payload.payment_method_type,
                payload.payment_provider,
                payment_label,
                payment_label,
                payload.payment_last4,
                f"Next: {payload.expected_payday.strip()}",
                now_iso,
                user_id,
            ),
        )

    return get_dashboard_summary(current_user)


@router.post("/salary/deposit")
def record_salary_deposit(
    payload: SalaryDepositRequest,
    current_user: dict = Depends(get_current_user),
):
    """Records an incoming salary deposit and executes active split rules in priority order."""
    now_iso = utc_iso()
    user_id = current_user["id"]
    deposit_amount = float(payload.amount)

    with db_session() as conn:
        salary_row = conn.execute(
            "SELECT * FROM salary_profiles WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        source_name = (
            payload.source
            or (salary_row["employer"] if salary_row and salary_row["employer"] else "Salary Deposit")
        )

        ref_base = f"PAY-{int(datetime.now().timestamp())}"
        conn.execute(
            """
            INSERT INTO transactions (
                user_id, reference, destination, recipient_label, destination_type,
                type, direction, category, status, amount, created_at
            )
            VALUES (?, ?, ?, ?, 'Salary Inflow', 'inflow', 'inflow', 'Salary', 'Success', ?, ?)
            """,
            (
                user_id,
                f"{ref_base}-00",
                f"Transfer from {source_name}",
                source_name,
                deposit_amount,
                now_iso,
            ),
        )

        active_rules = conn.execute(
            """
            SELECT * FROM split_rules
            WHERE user_id = ? AND status = 'active'
            ORDER BY priority ASC, id ASC
            """,
            (user_id,),
        ).fetchall()

        remaining = deposit_amount
        for idx, rule in enumerate(active_rules, start=1):
            allocation = compute_rule_amount(rule, deposit_amount)
            if allocation <= 0 or allocation > remaining:
                continue

            remaining -= allocation
            ref = f"{ref_base}-{idx:02d}"

            if rule["destination_type"] == "wallet" and rule["wallet_id"]:
                wallet = conn.execute(
                    "SELECT * FROM wallets WHERE id = ? AND user_id = ?",
                    (rule["wallet_id"], user_id),
                ).fetchone()
                if wallet:
                    conn.execute(
                        """
                        UPDATE wallets
                        SET balance = balance + ?, total_allocated = total_allocated + ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (allocation, allocation, now_iso, wallet["id"]),
                    )
                    conn.execute(
                        """
                        INSERT INTO transactions (
                            user_id, reference, destination, recipient_label, destination_type,
                            type, direction, category, status, amount, wallet_id, created_at
                        )
                        VALUES (?, ?, ?, ?, 'Wallet', 'wallet', 'outflow', ?, 'Success', ?, ?, ?)
                        """,
                        (
                            user_id,
                            ref,
                            f"{wallet['name']} Wallet",
                            wallet["name"],
                            wallet["category"],
                            allocation,
                            wallet["id"],
                            now_iso,
                        ),
                    )
            elif rule["destination_type"] == "beneficiary" and rule["beneficiary_id"]:
                ben = conn.execute(
                    "SELECT * FROM beneficiaries WHERE id = ? AND user_id = ?",
                    (rule["beneficiary_id"], user_id),
                ).fetchone()
                if ben:
                    conn.execute(
                        """
                        UPDATE beneficiaries
                        SET total_allocated = total_allocated + ?, updated_at = ?
                        WHERE id = ?
                        """,
                        (allocation, now_iso, ben["id"]),
                    )
                    conn.execute(
                        """
                        INSERT INTO transactions (
                            user_id, reference, destination, recipient_label, destination_type,
                            type, direction, category, status, amount, beneficiary_id, created_at
                        )
                        VALUES (?, ?, ?, ?, 'Beneficiary', 'beneficiary', 'outflow', ?, 'Success', ?, ?, ?)
                        """,
                        (
                            user_id,
                            ref,
                            f"Transfer to {ben['name']}",
                            ben["name"],
                            ben["category"],
                            allocation,
                            ben["id"],
                            now_iso,
                        ),
                    )

        conn.execute(
            """
            UPDATE salary_profiles
            SET salary_balance = salary_balance + ?, updated_at = ?
            WHERE user_id = ?
            """,
            (remaining, now_iso, user_id),
        )

    return get_dashboard_summary(current_user)


@router.patch("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: int,
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        conn.execute(
            "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?",
            (notification_id, current_user["id"]),
        )
    return {"ok": True}
