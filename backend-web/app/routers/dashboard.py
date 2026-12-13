from datetime import datetime, timedelta
from typing import Literal
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status

from ..database import db_session
from ..helpers import (
    compute_next_expected_date,
    compute_rule_amount,
    format_display_timestamp,
    get_platform_limits,
    parse_payday_day,
    serialize_beneficiary,
    serialize_split_rule,
    serialize_transaction,
    serialize_user,
    serialize_wallet,
    utc_iso,
    utc_now,
    validate_salary_payin_amount,
)
from ..schemas import PartitionSetupRequest, SalaryDepositRequest
from ..security import get_current_user, require_financial_eligibility
from ..services.activity_service import log_user_activity
from ..services.bank_service import resolve_bank_account_live
from ..services.ledger_service import get_idempotent_response, save_idempotent_response
from ..services.notifications_service import serialize_notification
from ..services.paystack_service import get_shared_account_info
from ..services.realtime_service import publish_user_event
from ..services.split_service import execute_salary_split

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


PERIOD_DAYS = {
    "7d": 7,
    "30d": 30,
    "3m": 92,
    "6m": 183,
    "12m": 366,
}

PERIOD_DELTA_LABEL = {
    "7d": "from prior day",
    "30d": "from prior 5 days",
    "3m": "from last month",
    "6m": "from last month",
    "12m": "from last month",
}


def _shift_month(year: int, month: int, delta_months: int) -> tuple[int, int]:
    idx = (year * 12 + (month - 1)) + delta_months
    return idx // 12, (idx % 12) + 1


def _compute_percent_delta(current: float, previous: float) -> float | None:
    if previous <= 0:
        return None
    return round(((current - previous) / previous) * 100.0, 1)


def _build_cash_flow_analytics(
    transactions: list[dict],
    period: str = "6m",
) -> dict:
    now = utc_now()
    bucket_list: list[dict] = []
    bucket_index: dict[str, int] = {}

    if period == "7d":
        start_day = (now - timedelta(days=6)).date()
        for offset in range(7):
            day = start_day + timedelta(days=offset)
            key = day.isoformat()
            bucket_index[key] = len(bucket_list)
            bucket_list.append(
                {
                    "key": key,
                    "month": day.strftime("%d %b"),
                    "fullDateLabel": day.strftime("%B %d, %Y"),
                    "wallets": 0.0,
                    "beneficiaries": 0.0,
                    "inflows": 0.0,
                }
            )
        range_label = f"{start_day.strftime('%b %d')} - {now.date().strftime('%b %d')}"
        window_start = datetime(start_day.year, start_day.month, start_day.day, tzinfo=now.tzinfo)

        def _bucket_key_for(dt: datetime) -> str:
            return dt.date().isoformat()
    elif period == "30d":
        start_day = (now - timedelta(days=29)).date()
        for idx in range(6):
            b_start = start_day + timedelta(days=idx * 5)
            b_end = min(now.date(), b_start + timedelta(days=4))
            key = f"w-{idx}"
            bucket_index[key] = len(bucket_list)
            bucket_list.append(
                {
                    "key": key,
                    "month": b_start.strftime("%d %b"),
                    "fullDateLabel": f"{b_start.strftime('%b %d')} - {b_end.strftime('%b %d, %Y')}",
                    "wallets": 0.0,
                    "beneficiaries": 0.0,
                    "inflows": 0.0,
                }
            )
        range_label = f"{start_day.strftime('%b %d')} - {now.date().strftime('%b %d')}"
        window_start = datetime(start_day.year, start_day.month, start_day.day, tzinfo=now.tzinfo)

        def _bucket_key_for(dt: datetime) -> str:
            day_offset = max(0, min(29, (dt.date() - start_day).days))
            return f"w-{day_offset // 5}"
    else:
        month_count = {"3m": 3, "6m": 6, "12m": 12}.get(period, 6)
        start_y, start_m = _shift_month(now.year, now.month, -(month_count - 1))
        for offset in range(month_count):
            y, m = _shift_month(start_y, start_m, offset)
            sample = datetime(y, m, 1, tzinfo=now.tzinfo)
            key = sample.strftime("%Y-%m")
            bucket_index[key] = len(bucket_list)
            bucket_list.append(
                {
                    "key": key,
                    "month": sample.strftime("%b %y"),
                    "fullDateLabel": sample.strftime("%B %Y"),
                    "wallets": 0.0,
                    "beneficiaries": 0.0,
                    "inflows": 0.0,
                }
            )
        first_dt = datetime(start_y, start_m, 1, tzinfo=now.tzinfo)
        range_label = f"{first_dt.strftime('%b %y')} - {now.strftime('%b %y')}"
        window_start = first_dt

        def _bucket_key_for(dt: datetime) -> str:
            return dt.strftime("%Y-%m")

    for txn in transactions:
        if txn.get("status") not in ("Success", "Completed"):
            continue
        raw_ts = str(txn.get("created_at") or "").strip()
        if not raw_ts:
            continue
        try:
            dt = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
        except ValueError:
            continue
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=now.tzinfo)
        if dt < window_start:
            continue

        b_key = _bucket_key_for(dt)
        idx = bucket_index.get(b_key)
        if idx is None:
            continue

        amount = float(txn.get("amount") or 0)
        txn_type = txn.get("type")
        direction = txn.get("direction")
        if txn_type == "wallet" and direction == "outflow":
            bucket_list[idx]["wallets"] += amount
        elif txn_type == "beneficiary" and direction == "outflow":
            bucket_list[idx]["beneficiaries"] += amount
        elif txn_type == "inflow" and direction == "inflow":
            bucket_list[idx]["inflows"] += amount

    for idx, item in enumerate(bucket_list):
        wallets_val = round(item["wallets"], 2)
        ben_val = round(item["beneficiaries"], 2)
        inflows_val = round(item["inflows"], 2)
        total_out = wallets_val + ben_val
        prev = bucket_list[idx - 1] if idx > 0 else None

        item["wallets"] = wallets_val
        item["beneficiaries"] = ben_val
        item["inflows"] = inflows_val
        item["totalSplit"] = round(total_out, 2)
        item["walletSharePercent"] = (
            round((wallets_val / total_out) * 100.0, 1) if total_out > 0 else 0.0
        )
        item["beneficiarySharePercent"] = (
            round((ben_val / total_out) * 100.0, 1) if total_out > 0 else 0.0
        )
        item["walletDeltaPercent"] = (
            _compute_percent_delta(wallets_val, prev["wallets"]) if prev else None
        )
        item["beneficiaryDeltaPercent"] = (
            _compute_percent_delta(ben_val, prev["beneficiaries"]) if prev else None
        )

    total_split_flow = round(
        sum(item["wallets"] + item["beneficiaries"] for item in bucket_list), 2
    )
    total_inflow = round(sum(item["inflows"] for item in bucket_list), 2)

    active_buckets = [b for b in bucket_list if b["totalSplit"] > 0]
    headline_delta = None
    if len(bucket_list) >= 2:
        curr_bucket = active_buckets[-1] if active_buckets else bucket_list[-1]
        curr_idx = bucket_list.index(curr_bucket)
        if curr_idx > 0:
            headline_delta = _compute_percent_delta(
                curr_bucket["totalSplit"],
                bucket_list[curr_idx - 1]["totalSplit"],
            )

    return {
        "series": bucket_list,
        "totalAmount": total_split_flow,
        "totalInflow": total_inflow,
        "deltaPercent": headline_delta,
        "deltaLabel": PERIOD_DELTA_LABEL.get(period, "from last month"),
        "rangeLabel": range_label,
    }


def _build_dashboard_summary(
    conn, current_user: dict, period: str = "6m"
) -> dict:
    user_id = current_user["id"]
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
        "SELECT * FROM split_rules WHERE user_id = ? ORDER BY priority ASC, id ASC",
        (user_id,),
    ).fetchall()
    txn_rows = conn.execute(
        "SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 200",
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

    expected_payday = salary_profile.get("expected_payday", "28th")
    next_expected_date = compute_next_expected_date(expected_payday)
    platform_limits = get_platform_limits(conn)

    now = utc_now()
    current_month = now.strftime("%Y-%m")
    salary_received_this_cycle = any(
        (not txn.get("is_test"))
        and txn.get("type") == "inflow"
        and txn.get("status") == "Success"
        and str(txn.get("created_at", "")).startswith(current_month)
        for txn in raw_txns
    )
    payday_num = parse_payday_day(expected_payday)
    salary_awaited = bool(
        current_user.get("onboarding_completed")
        and payday_num is not None
        and now.day > payday_num
        and not salary_received_this_cycle
    )

    cutoff_12m = (utc_now() - timedelta(days=370)).isoformat()
    cash_flow_rows = conn.execute(
        """
        SELECT type, direction, status, amount, created_at
        FROM transactions
        WHERE user_id = ? AND created_at >= ?
        ORDER BY id ASC
        """,
        (user_id, cutoff_12m),
    ).fetchall()
    cash_flow_analytics = _build_cash_flow_analytics(
        [dict(r) for r in cash_flow_rows],
        period=period,
    )

    allocation_breakdown = [
        {
            "id": r["id"],
            "name": r["name"],
            "destinationLabel": r["destination_label"],
            "destinationType": r["destination_type"],
            "method": r["method"],
            "value": float(r["value"]),
            "monthlyAmount": round(compute_rule_amount(r, monthly_salary), 2),
            "percentOfSalary": (
                round((compute_rule_amount(r, monthly_salary) / monthly_salary) * 100.0, 1)
                if monthly_salary > 0
                else (round(float(r["value"]), 1) if r["method"] == "percentage" else 0.0)
            ),
            "status": r["status"],
            "color": r["color"] or "#33A7F5",
        }
        for r in rule_rows
    ]

    return {
        "user": serialize_user(current_user),
        "sharedPaystackAccount": get_shared_account_info(),
        "transferFeeNgn": platform_limits["transferFeeNgn"],
        "salaryAwaited": salary_awaited,
        "salaryIncome": {
            "employer": salary_profile.get("employer", ""),
            "currency": salary_profile.get("currency", "NGN"),
            "monthlySalary": monthly_salary,
            "expectedPayday": expected_payday,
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
            "bankCode": salary_profile.get("payment_bank_code", ""),
            "accountNumber": salary_profile.get("payment_account_number", ""),
            "accountName": salary_profile.get("payment_account_name", ""),
            "label": salary_profile.get("payment_label", ""),
            "last4": salary_profile.get("payment_last4", ""),
        },
        "nextExpectedSalaryDate": next_expected_date,
        "nextSplitRun": (
            salary_profile.get("next_split_run") or next_expected_date
            if active_rules
            else None
        ),
        "fundStatus": "Ready" if is_ready else "Unavailable",
        "wallets": serialized_wallets,
        "beneficiaries": [serialize_beneficiary(b) for b in beneficiary_rows],
        "splitRules": [serialize_split_rule(r) for r in rule_rows],
        "recentActivities": serialized_txns[:10],
        "cashFlowSeries": cash_flow_analytics["series"],
        "cashFlowTotal": cash_flow_analytics["totalAmount"],
        "cashFlowInflowTotal": cash_flow_analytics["totalInflow"],
        "cashFlowDeltaPercent": cash_flow_analytics["deltaPercent"],
        "cashFlowDeltaLabel": cash_flow_analytics["deltaLabel"],
        "cashFlowRangeLabel": cash_flow_analytics["rangeLabel"],
        "allocationBreakdown": allocation_breakdown,
        "cashFlowPeriod": period,
        "notifications": [serialize_notification(n) for n in notif_rows],
    }


@router.get("/summary")
def get_dashboard_summary(
    period: Literal["7d", "30d", "3m", "6m", "12m"] = Query("6m"),
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        return _build_dashboard_summary(conn, current_user, period=period)


@router.post("/partitions/setup")
def complete_partition_setup(
    payload: PartitionSetupRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    if parse_payday_day(payload.expected_payday) is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Expected payday must be between the 1st and 31st day of the month.",
        )

    now_iso = utc_iso()
    user_id = current_user["id"]
    estimated_next = compute_next_expected_date(payload.expected_payday.strip())

    payment_label = ""
    payment_provider = payload.payment_provider
    payment_bank_code = payload.payment_bank_code or ""
    payment_account_number = payload.payment_account_number or ""
    payment_account_name = payload.payment_account_name or ""
    payment_last4 = payload.payment_last4

    with db_session() as conn:
        if payload.payment_method_type == "bank":
            if not payment_account_number or (
                not payment_bank_code.strip() and not (payment_provider or "").strip()
            ):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Select a supported bank and enter a verified 10-digit account number.",
                )
            resolved = resolve_bank_account_live(
                conn,
                bank_code=payment_bank_code,
                bank_name=payment_provider or "",
                account_number=payment_account_number,
            )
            payment_bank_code = resolved["bankCode"]
            payment_provider = resolved["bankName"]
            payment_account_number = resolved["accountNumber"]
            payment_account_name = resolved["accountName"]
            payment_last4 = payment_account_number[-4:]
            payment_label = f"Direct deposit via {payment_provider} (•••• {payment_last4})"
        elif payload.payment_method_type == "card":
            suffix = f" (•••• {payment_last4})" if payment_last4 else ""
            payment_label = f"Direct debit via linked card{suffix}"

        conn.execute(
            """
            UPDATE salary_profiles
            SET employer = ?,
                currency = ?,
                monthly_salary = ?,
                expected_payday = ?,
                payment_method_type = COALESCE(?, payment_method_type),
                payment_provider = COALESCE(?, payment_provider),
                payment_bank_code = CASE WHEN ? != '' THEN ? ELSE payment_bank_code END,
                payment_account_number = CASE WHEN ? != '' THEN ? ELSE payment_account_number END,
                payment_account_name = CASE WHEN ? != '' THEN ? ELSE payment_account_name END,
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
                payment_provider,
                payment_bank_code,
                payment_bank_code,
                payment_account_number,
                payment_account_number,
                payment_account_name,
                payment_account_name,
                payment_label,
                payment_label,
                payment_last4,
                estimated_next,
                now_iso,
                user_id,
            ),
        )
        log_user_activity(
            conn,
            user_id=int(user_id),
            category="rules_destinations",
            action="partitions.configured",
            description=f"Configured salary partition profile ({payload.employer.strip()})",
            metadata={
                "employer": payload.employer.strip(),
                "monthlySalary": payload.monthly_salary,
                "paymentMethod": payload.payment_method_type,
            },
            request=request,
            created_at=now_iso,
        )

    publish_user_event(user_id, "data.changed", data={"resource": "partitions"})
    return get_dashboard_summary(period="6m", current_user=current_user)


@router.post("/salary/deposit")
def record_salary_deposit(
    payload: SalaryDepositRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    current_user: dict = Depends(require_financial_eligibility),
):
    """Records an incoming salary deposit and executes active split rules in priority order."""
    user_id = current_user["id"]
    deposit_amount = float(payload.amount)

    with db_session(immediate=True) as conn:
        cached = get_idempotent_response(
            conn,
            user_id=user_id,
            scope="salary_deposit",
            idempotency_key=idempotency_key,
        )
        if cached is not None:
            return cached

        validate_salary_payin_amount(conn, deposit_amount)

        salary_row = conn.execute(
            "SELECT * FROM salary_profiles WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        source_name = (
            payload.source
            or (salary_row["employer"] if salary_row and salary_row["employer"] else "Salary Deposit")
        )
        execution = execute_salary_split(
            conn,
            user_id=user_id,
            amount=deposit_amount,
            source_label=source_name,
            is_test_payin=False,
        )
        summary = _build_dashboard_summary(conn, current_user)
        summary["lastExecution"] = execution
        save_idempotent_response(
            conn,
            user_id=user_id,
            scope="salary_deposit",
            idempotency_key=idempotency_key,
            payload=summary,
            resource_id=execution["id"],
        )
    publish_user_event(
        user_id,
        "payment.received",
        data={"amount": deposit_amount, "executionId": execution["id"]},
    )
    publish_user_event(
        user_id,
        "split.executed",
        data={"executionId": execution["id"], "payId": execution.get("payId")},
    )
    return summary


@router.patch("/notifications/read-all")
def mark_all_notifications_read(
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        conn.execute(
            "UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0",
            (current_user["id"],),
        )
    publish_user_event(
        int(current_user["id"]),
        "data.changed",
        data={"resource": "notifications"},
        notify_admins=False,
    )
    return {"ok": True}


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
    publish_user_event(
        int(current_user["id"]),
        "data.changed",
        data={"resource": "notifications"},
        notify_admins=False,
    )
    return {"ok": True}
