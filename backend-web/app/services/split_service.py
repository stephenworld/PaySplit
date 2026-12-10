import secrets
import sqlite3

from ..helpers import compute_rule_amount, format_display_timestamp, utc_now
from .email_service import dispatch_event_email
from .ledger_service import record_balanced_journal


def serialize_execution(row: sqlite3.Row | dict, items: list[dict] | None = None, user_row: sqlite3.Row | dict | None = None) -> dict:
    data = dict(row)
    result = {
        "id": data["id"],
        "payId": data["pay_id"],
        "userId": data["user_id"],
        "initiatedByAdminId": data["initiated_by_admin_id"],
        "isTestPayin": bool(data["is_test_payin"]),
        "executionType": data.get("execution_type") or (
            "admin_test" if data.get("is_test_payin") else "automatic"
        ),
        "sourceLabel": data["source_label"],
        "submittedAmount": float(data["submitted_amount"]),
        "allocatedWalletsTotal": float(data["allocated_wallets_total"]),
        "allocatedBeneficiariesTotal": float(data["allocated_beneficiaries_total"]),
        "remainingAmount": float(data["remaining_amount"]),
        "status": data["status"],
        "date": format_display_timestamp(data["created_at"]),
        "createdAt": data["created_at"],
    }
    if user_row is not None:
        u = dict(user_row)
        result["employeeName"] = f"{u.get('first_name', '')} {u.get('last_name', '')}".strip()
        result["employeeEmail"] = u.get("email", "")
        result["employeeAvatar"] = u.get("avatar_url", "")
    if items is not None:
        result["items"] = items
    return result


def serialize_execution_item(row: sqlite3.Row | dict) -> dict:
    data = dict(row)
    return {
        "id": data["id"],
        "executionId": data["execution_id"],
        "ruleId": data["rule_id"],
        "ruleName": data["rule_name"],
        "destinationType": data["destination_type"],
        "destinationLabel": data["destination_label"],
        "method": data["method"],
        "value": float(data["value"]),
        "priority": data["priority"],
        "requestedAmount": float(data["requested_amount"]),
        "allocatedAmount": float(data["allocated_amount"]),
        "availableBefore": float(data["available_before"]),
        "status": data["status"],
        "reason": data["reason"],
        "transactionId": data["transaction_id"],
        "createdAt": data["created_at"],
    }


def _process_active_rules(
    conn: sqlite3.Connection,
    *,
    execution_id: int,
    pay_id: str,
    user_id: int,
    base_amount: float,
    available_amount: float,
    is_test_payin: bool,
    now_iso: str,
) -> tuple[float, float, float, str, list[dict]]:
    """Evaluate active split rules in priority order against available_amount."""
    active_rules = conn.execute(
        """
        SELECT * FROM split_rules
        WHERE user_id = ? AND status = 'active'
        ORDER BY priority ASC, id ASC
        """,
        (user_id,),
    ).fetchall()

    is_test_flag = 1 if is_test_payin else 0
    remaining = round(float(available_amount), 2)
    wallets_total = 0.0
    beneficiaries_total = 0.0
    success_count = 0
    skipped_count = 0
    item_rows: list[dict] = []

    for idx, rule in enumerate(active_rules, start=1):
        requested = compute_rule_amount(rule, base_amount)
        available_before = remaining
        ref = f"{pay_id}-{idx:02d}"

        if requested <= 0 or requested > remaining:
            skipped_count += 1
            reason = (
                "Allocation amount must be positive."
                if requested <= 0
                else f"Requested ₦{requested:,.2f} exceeds remaining ₦{remaining:,.2f}."
            )
            item_cursor = conn.execute(
                """
                INSERT INTO split_execution_items (
                    execution_id, rule_id, rule_name, destination_type, destination_label,
                    method, value, priority, requested_amount, allocated_amount,
                    available_before, status, reason, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'Skipped — Insufficient Funds', ?, ?)
                """,
                (
                    execution_id,
                    rule["id"],
                    rule["name"],
                    rule["destination_type"],
                    rule["destination_label"],
                    rule["method"],
                    float(rule["value"]),
                    rule["priority"],
                    requested,
                    available_before,
                    reason,
                    now_iso,
                ),
            )
            item = conn.execute(
                "SELECT * FROM split_execution_items WHERE id = ?",
                (item_cursor.lastrowid,),
            ).fetchone()
            item_rows.append(serialize_execution_item(item))
            continue

        txn_id = None
        if rule["destination_type"] == "wallet" and rule["wallet_id"]:
            wallet = conn.execute(
                "SELECT * FROM wallets WHERE id = ? AND user_id = ?",
                (rule["wallet_id"], user_id),
            ).fetchone()
            if not wallet:
                skipped_count += 1
                item_cursor = conn.execute(
                    """
                    INSERT INTO split_execution_items (
                        execution_id, rule_id, rule_name, destination_type, destination_label,
                        method, value, priority, requested_amount, allocated_amount,
                        available_before, status, reason, created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'Skipped — Destination Missing', 'Target wallet no longer exists.', ?)
                    """,
                    (
                        execution_id,
                        rule["id"],
                        rule["name"],
                        rule["destination_type"],
                        rule["destination_label"],
                        rule["method"],
                        float(rule["value"]),
                        rule["priority"],
                        requested,
                        available_before,
                        now_iso,
                    ),
                )
                item = conn.execute(
                    "SELECT * FROM split_execution_items WHERE id = ?",
                    (item_cursor.lastrowid,),
                ).fetchone()
                item_rows.append(serialize_execution_item(item))
                continue

            conn.execute(
                """
                UPDATE wallets
                SET balance = balance + ?, total_allocated = total_allocated + ?, updated_at = ?
                WHERE id = ?
                """,
                (requested, requested, now_iso, wallet["id"]),
            )
            txn_cursor = conn.execute(
                """
                INSERT INTO transactions (
                    user_id, reference, destination, recipient_label, destination_type,
                    type, direction, category, status, amount, wallet_id, execution_id, is_test, provider_ref, created_at
                )
                VALUES (?, ?, ?, ?, 'Wallet', 'wallet', 'outflow', ?, 'Success', ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    ref,
                    f"{wallet['name']} Wallet",
                    wallet["name"],
                    wallet["category"],
                    requested,
                    wallet["id"],
                    execution_id,
                    is_test_flag,
                    f"PRV-{ref}",
                    now_iso,
                ),
            )
            txn_id = txn_cursor.lastrowid
            record_balanced_journal(
                conn,
                journal_ref=ref,
                user_id=user_id,
                transaction_id=txn_id,
                execution_id=execution_id,
                debit_account_type="salary_account",
                debit_account_id=user_id,
                credit_account_type="wallet",
                credit_account_id=wallet["id"],
                amount=requested,
                description=f"Salary split allocation to wallet {wallet['name']}",
                is_test=is_test_payin,
                created_at=now_iso,
            )
            wallets_total = round(wallets_total + requested, 2)

        elif rule["destination_type"] == "beneficiary" and rule["beneficiary_id"]:
            ben = conn.execute(
                "SELECT * FROM beneficiaries WHERE id = ? AND user_id = ?",
                (rule["beneficiary_id"], user_id),
            ).fetchone()
            if not ben or ben["status"] != "active":
                skipped_count += 1
                reason = (
                    "Target beneficiary no longer exists."
                    if not ben
                    else "Beneficiary is currently paused."
                )
                item_cursor = conn.execute(
                    """
                    INSERT INTO split_execution_items (
                        execution_id, rule_id, rule_name, destination_type, destination_label,
                        method, value, priority, requested_amount, allocated_amount,
                        available_before, status, reason, created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'Skipped — Destination Inactive', ?, ?)
                    """,
                    (
                        execution_id,
                        rule["id"],
                        rule["name"],
                        rule["destination_type"],
                        rule["destination_label"],
                        rule["method"],
                        float(rule["value"]),
                        rule["priority"],
                        requested,
                        available_before,
                        reason,
                        now_iso,
                    ),
                )
                item = conn.execute(
                    "SELECT * FROM split_execution_items WHERE id = ?",
                    (item_cursor.lastrowid,),
                ).fetchone()
                item_rows.append(serialize_execution_item(item))
                continue

            conn.execute(
                """
                UPDATE beneficiaries
                SET total_allocated = total_allocated + ?, updated_at = ?
                WHERE id = ?
                """,
                (requested, now_iso, ben["id"]),
            )
            txn_cursor = conn.execute(
                """
                INSERT INTO transactions (
                    user_id, reference, destination, recipient_label, destination_type,
                    type, direction, category, status, amount, beneficiary_id, execution_id, is_test, provider_ref, created_at
                )
                VALUES (?, ?, ?, ?, 'Beneficiary', 'beneficiary', 'outflow', ?, 'Success', ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    ref,
                    f"Transfer to {ben['name']}",
                    ben["name"],
                    ben["category"],
                    requested,
                    ben["id"],
                    execution_id,
                    is_test_flag,
                    f"PRV-{ref}",
                    now_iso,
                ),
            )
            txn_id = txn_cursor.lastrowid
            record_balanced_journal(
                conn,
                journal_ref=ref,
                user_id=user_id,
                transaction_id=txn_id,
                execution_id=execution_id,
                debit_account_type="salary_account",
                debit_account_id=user_id,
                credit_account_type="external_payout",
                credit_account_id=ben["id"],
                amount=requested,
                description=f"Salary split disbursement to beneficiary {ben['name']}",
                is_test=is_test_payin,
                created_at=now_iso,
            )
            beneficiaries_total = round(beneficiaries_total + requested, 2)

        remaining = round(remaining - requested, 2)
        success_count += 1
        item_cursor = conn.execute(
            """
            INSERT INTO split_execution_items (
                execution_id, rule_id, rule_name, destination_type, destination_label,
                method, value, priority, requested_amount, allocated_amount,
                available_before, status, transaction_id, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Success', ?, ?)
            """,
            (
                execution_id,
                rule["id"],
                rule["name"],
                rule["destination_type"],
                rule["destination_label"],
                rule["method"],
                float(rule["value"]),
                rule["priority"],
                requested,
                requested,
                available_before,
                txn_id,
                now_iso,
            ),
        )
        item = conn.execute(
            "SELECT * FROM split_execution_items WHERE id = ?",
            (item_cursor.lastrowid,),
        ).fetchone()
        item_rows.append(serialize_execution_item(item))

    if not active_rules or skipped_count == 0:
        final_status = "Completed"
    elif success_count > 0:
        final_status = "Partially Completed"
    else:
        final_status = "Failed"

    conn.execute(
        """
        UPDATE split_executions
        SET allocated_wallets_total = ?,
            allocated_beneficiaries_total = ?,
            remaining_amount = ?,
            status = ?
        WHERE id = ?
        """,
        (wallets_total, beneficiaries_total, remaining, final_status, execution_id),
    )
    return wallets_total, beneficiaries_total, remaining, final_status, item_rows


def _dispatch_execution_emails(
    conn: sqlite3.Connection,
    execution: dict,
    *,
    include_salary_received: bool,
) -> None:
    """Dispatch FR-24 transactional emails for non-test split executions."""
    if execution.get("isTestPayin"):
        return

    user_id = execution["userId"]
    pay_id = execution["payId"]
    if include_salary_received:
        dispatch_event_email(
            conn,
            user_id=user_id,
            event_type="salary_received",
            event_key=f"salary_received:{pay_id}",
            details={
                "amount": execution["submittedAmount"],
                "sourceLabel": execution["sourceLabel"],
                "payId": pay_id,
            },
            preference_key="email-salary-received",
        )

    for item in execution.get("items") or []:
        if item["status"] == "Success":
            dispatch_event_email(
                conn,
                user_id=user_id,
                event_type="disbursement_receipt",
                event_key=f"disbursement_receipt:{pay_id}:{item['id']}",
                details={
                    "amount": item["allocatedAmount"],
                    "destination": item["destinationLabel"],
                    "reference": pay_id,
                },
                preference_key="email-disbursement-receipt",
            )
        else:
            dispatch_event_email(
                conn,
                user_id=user_id,
                event_type="failed_transfer_alert",
                event_key=f"failed_transfer_alert:{pay_id}:{item['id']}",
                details={
                    "destination": item["destinationLabel"],
                    "reason": item.get("reason") or item["status"],
                    "reference": pay_id,
                },
                preference_key="email-failed-transfer",
            )

    dispatch_event_email(
        conn,
        user_id=user_id,
        event_type="monthly_summary",
        event_key=f"monthly_summary:{pay_id}",
        details={
            "submittedAmount": execution["submittedAmount"],
            "walletsTotal": execution["allocatedWalletsTotal"],
            "beneficiariesTotal": execution["allocatedBeneficiariesTotal"],
            "remainingAmount": execution["remainingAmount"],
            "status": execution["status"],
        },
        preference_key="email-monthly-statement",
    )


def execute_salary_split(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    amount: float,
    source_label: str,
    initiated_by_admin_id: int | None = None,
    is_test_payin: bool = False,
) -> dict:
    """Record a salary inflow and evaluate active split rules in priority order."""
    now = utc_now()
    now_iso = now.isoformat()
    deposit_amount = round(float(amount), 2)
    pay_id = f"PAY-{now.strftime('%Y%m%d%H%M%S')}-{secrets.token_hex(2).upper()}"
    is_test_flag = 1 if is_test_payin else 0
    exec_type = "admin_test" if is_test_payin else "automatic"

    exec_cursor = conn.execute(
        """
        INSERT INTO split_executions (
            pay_id, user_id, initiated_by_admin_id, is_test_payin, execution_type,
            source_label, submitted_amount, status, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 'Processing', ?)
        """,
        (
            pay_id,
            user_id,
            initiated_by_admin_id,
            is_test_flag,
            exec_type,
            source_label,
            deposit_amount,
            now_iso,
        ),
    )
    execution_id = exec_cursor.lastrowid

    inflow_cursor = conn.execute(
        """
        INSERT INTO transactions (
            user_id, reference, destination, recipient_label, destination_type,
            type, direction, category, status, amount, execution_id, is_test, provider_ref, created_at
        )
        VALUES (?, ?, ?, ?, 'Salary Inflow', 'inflow', 'inflow', 'Salary', 'Success', ?, ?, ?, ?, ?)
        """,
        (
            user_id,
            f"{pay_id}-00",
            f"Transfer from {source_label}",
            source_label,
            deposit_amount,
            execution_id,
            is_test_flag,
            f"PRV-{pay_id}-00",
            now_iso,
        ),
    )
    record_balanced_journal(
        conn,
        journal_ref=f"{pay_id}-00",
        user_id=user_id,
        transaction_id=inflow_cursor.lastrowid,
        execution_id=execution_id,
        debit_account_type="external_inflow",
        debit_account_id=source_label,
        credit_account_type="salary_account",
        credit_account_id=user_id,
        amount=deposit_amount,
        description=f"Confirmed salary inflow from {source_label}",
        is_test=is_test_payin,
        created_at=now_iso,
    )

    _, _, remaining, _, item_rows = _process_active_rules(
        conn,
        execution_id=execution_id,
        pay_id=pay_id,
        user_id=user_id,
        base_amount=deposit_amount,
        available_amount=deposit_amount,
        is_test_payin=is_test_payin,
        now_iso=now_iso,
    )

    conn.execute(
        """
        UPDATE salary_profiles
        SET salary_balance = salary_balance + ?, updated_at = ?
        WHERE user_id = ?
        """,
        (remaining, now_iso, user_id),
    )

    exec_row = conn.execute(
        "SELECT * FROM split_executions WHERE id = ?",
        (execution_id,),
    ).fetchone()
    serialized = serialize_execution(exec_row, items=item_rows)
    _dispatch_execution_emails(
        conn,
        serialized,
        include_salary_received=not is_test_payin,
    )
    return serialized


def run_manual_split(conn: sqlite3.Connection, *, user_id: int) -> dict:
    """FR-18: Evaluate active rules against current unallocated salary_balance."""
    now = utc_now()
    now_iso = now.isoformat()
    salary_row = conn.execute(
        "SELECT salary_balance FROM salary_profiles WHERE user_id = ?",
        (user_id,),
    ).fetchone()
    available = round(float(salary_row["salary_balance"]) if salary_row else 0.0, 2)
    pay_id = f"RUN-{now.strftime('%Y%m%d%H%M%S')}-{secrets.token_hex(2).upper()}"

    exec_cursor = conn.execute(
        """
        INSERT INTO split_executions (
            pay_id, user_id, initiated_by_admin_id, is_test_payin, execution_type,
            source_label, submitted_amount, status, created_at
        )
        VALUES (?, ?, NULL, 0, 'manual', 'Manual Run Now', ?, 'Processing', ?)
        """,
        (pay_id, user_id, available, now_iso),
    )
    execution_id = exec_cursor.lastrowid

    _, _, remaining, _, item_rows = _process_active_rules(
        conn,
        execution_id=execution_id,
        pay_id=pay_id,
        user_id=user_id,
        base_amount=available,
        available_amount=available,
        is_test_payin=False,
        now_iso=now_iso,
    )

    conn.execute(
        """
        UPDATE salary_profiles
        SET salary_balance = ?, updated_at = ?
        WHERE user_id = ?
        """,
        (remaining, now_iso, user_id),
    )

    exec_row = conn.execute(
        "SELECT * FROM split_executions WHERE id = ?",
        (execution_id,),
    ).fetchone()
    serialized = serialize_execution(exec_row, items=item_rows)
    _dispatch_execution_emails(conn, serialized, include_salary_received=False)
    return serialized
