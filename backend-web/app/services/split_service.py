import secrets
import sqlite3

from .. import config
from ..helpers import (
    compute_rule_amount,
    format_display_timestamp,
    get_platform_limits,
    utc_now,
)
from .activity_service import log_user_activity
from .email_service import dispatch_event_email
from .ledger_service import record_balanced_journal
from .paystack_service import initiate_beneficiary_transfer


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
    transfer_fee = round(get_platform_limits(conn)["transferFeeNgn"], 2)
    wallets_total = 0.0
    beneficiaries_total = 0.0
    success_count = 0
    pending_count = 0
    skipped_count = 0
    item_rows: list[dict] = []

    for idx, rule in enumerate(active_rules, start=1):
        requested = compute_rule_amount(rule, base_amount)
        rule_fee = (
            transfer_fee
            if rule["destination_type"] == "beneficiary" and transfer_fee > 0
            else 0.0
        )
        total_required = round(requested + rule_fee, 2)
        available_before = remaining
        ref = f"{pay_id}-{idx:02d}"

        if requested <= 0 or total_required > remaining:
            skipped_count += 1
            if requested <= 0:
                reason = "Allocation amount must be positive."
            elif rule_fee > 0:
                reason = (
                    f"Requested ₦{requested:,.2f} + ₦{rule_fee:,.2f} fee "
                    f"exceeds remaining ₦{remaining:,.2f}."
                )
            else:
                reason = f"Requested ₦{requested:,.2f} exceeds remaining ₦{remaining:,.2f}."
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

            use_live_transfers = (
                (not is_test_payin) and config.is_paystack_transfers_enabled()
            )
            transfer_code = ""
            recipient_code = ben["paystack_recipient_code"] if "paystack_recipient_code" in ben.keys() else ""
            provider_ref = f"PRV-{ref}"
            txn_status = "Success"
            item_status = "Success"
            failure_reason = ""

            if use_live_transfers:
                dispatch_res = initiate_beneficiary_transfer(
                    conn,
                    beneficiary_row=ben,
                    amount_ngn=requested,
                    reference=ref,
                    reason=ben["narration"] or f"PaySplit: {rule['name']}",
                )
                transfer_code = dispatch_res.get("transferCode") or ""
                recipient_code = dispatch_res.get("recipientCode") or recipient_code
                provider_ref = dispatch_res.get("providerRef") or ref
                if not dispatch_res.get("ok"):
                    txn_status = "Failed"
                    item_status = "Failed — Provider Rejected"
                    failure_reason = dispatch_res.get("failureReason") or "Transfer rejected by Paystack."
                    txn_cursor = conn.execute(
                        """
                        INSERT INTO transactions (
                            user_id, reference, destination, recipient_label, destination_type,
                            type, direction, category, status, amount, beneficiary_id, execution_id,
                            is_test, provider_ref, transfer_code, transfer_recipient_code, failure_reason,
                            fee_amount, created_at
                        )
                        VALUES (?, ?, ?, ?, 'Beneficiary', 'beneficiary', 'outflow', ?, 'Failed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                            provider_ref,
                            transfer_code,
                            recipient_code,
                            failure_reason,
                            rule_fee,
                            now_iso,
                        ),
                    )
                    txn_id = txn_cursor.lastrowid
                    skipped_count += 1
                    item_cursor = conn.execute(
                        """
                        INSERT INTO split_execution_items (
                            execution_id, rule_id, rule_name, destination_type, destination_label,
                            method, value, priority, requested_amount, allocated_amount,
                            available_before, status, reason, transaction_id, created_at
                        )
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)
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
                            item_status,
                            failure_reason,
                            txn_id,
                            now_iso,
                        ),
                    )
                    item = conn.execute(
                        "SELECT * FROM split_execution_items WHERE id = ?",
                        (item_cursor.lastrowid,),
                    ).fetchone()
                    item_rows.append(serialize_execution_item(item))
                    continue

                if dispatch_res.get("status") == "Pending":
                    txn_status = "Pending"
                    item_status = "Pending Settlement"

            if txn_status == "Success":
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
                    type, direction, category, status, amount, beneficiary_id, execution_id,
                    is_test, provider_ref, transfer_code, transfer_recipient_code, fee_amount, created_at
                )
                VALUES (?, ?, ?, ?, 'Beneficiary', 'beneficiary', 'outflow', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    ref,
                    f"Transfer to {ben['name']}",
                    ben["name"],
                    ben["category"],
                    txn_status,
                    requested,
                    ben["id"],
                    execution_id,
                    is_test_flag,
                    provider_ref,
                    transfer_code,
                    recipient_code,
                    rule_fee,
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
            if rule_fee > 0:
                record_balanced_journal(
                    conn,
                    journal_ref=f"{ref}-FEE",
                    user_id=user_id,
                    transaction_id=txn_id,
                    execution_id=execution_id,
                    debit_account_type="salary_account",
                    debit_account_id=user_id,
                    credit_account_type="platform_fees",
                    credit_account_id="paysplit_fees",
                    amount=rule_fee,
                    description=f"External transfer fee for {ben['name']}",
                    is_test=is_test_payin,
                    created_at=now_iso,
                )
            beneficiaries_total = round(beneficiaries_total + requested, 2)

            deducted = round(requested + rule_fee, 2)
            remaining = round(remaining - deducted, 2)
            if txn_status == "Pending":
                pending_count += 1
            else:
                success_count += 1
            item_cursor = conn.execute(
                """
                INSERT INTO split_execution_items (
                    execution_id, rule_id, rule_name, destination_type, destination_label,
                    method, value, priority, requested_amount, allocated_amount,
                    available_before, status, transaction_id, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                    item_status,
                    txn_id,
                    now_iso,
                ),
            )
            item = conn.execute(
                "SELECT * FROM split_execution_items WHERE id = ?",
                (item_cursor.lastrowid,),
            ).fetchone()
            item_rows.append(serialize_execution_item(item))
            continue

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

    if not active_rules or (skipped_count == 0 and pending_count == 0):
        final_status = "Completed"
    elif pending_count > 0 and skipped_count == 0:
        final_status = "Processing"
    elif success_count > 0 or pending_count > 0:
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


def recalculate_execution_status(
    conn: sqlite3.Connection,
    execution_id: int,
    *,
    refund_amount: float = 0.0,
) -> str:
    """Recompute split_executions totals and status after async transfer webhook/retry."""
    items = conn.execute(
        "SELECT destination_type, status, allocated_amount FROM split_execution_items WHERE execution_id = ?",
        (execution_id,),
    ).fetchall()
    ex = conn.execute(
        "SELECT remaining_amount, allocated_wallets_total, allocated_beneficiaries_total FROM split_executions WHERE id = ?",
        (execution_id,),
    ).fetchone()
    if not ex:
        return "Completed"

    wallets_total = round(
        sum(
            float(i["allocated_amount"])
            for i in items
            if i["destination_type"] == "wallet" and i["status"] == "Success"
        ),
        2,
    )
    beneficiaries_total = round(
        sum(
            float(i["allocated_amount"])
            for i in items
            if i["destination_type"] == "beneficiary" and i["status"] in {"Success", "Pending Settlement"}
        ),
        2,
    )
    success_count = sum(1 for i in items if i["status"] == "Success")
    pending_count = sum(1 for i in items if i["status"] == "Pending Settlement")
    failed_count = sum(1 for i in items if i["status"].startswith(("Skipped", "Failed")))

    if not items or (failed_count == 0 and pending_count == 0):
        next_status = "Completed"
    elif pending_count > 0 and failed_count == 0:
        next_status = "Processing"
    elif success_count > 0 or pending_count > 0:
        next_status = "Partially Completed"
    else:
        next_status = "Failed"

    next_remaining = round(float(ex["remaining_amount"]) + float(refund_amount or 0.0), 2)
    conn.execute(
        """
        UPDATE split_executions
        SET allocated_wallets_total = ?,
            allocated_beneficiaries_total = ?,
            remaining_amount = ?,
            status = ?
        WHERE id = ?
        """,
        (wallets_total, beneficiaries_total, next_remaining, next_status, execution_id),
    )
    return next_status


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
    split_items = execution.get("items") or []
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
                "status": execution["status"],
                "remainingAmount": execution["remainingAmount"],
                "splitItems": split_items,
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
        elif item["status"] != "Pending Settlement":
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
            "splitItems": split_items,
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
    from .notifications_service import create_admin_notifications, create_notification

    if is_test_payin:
        create_notification(
            conn,
            user_id=user_id,
            title="Salary Paid",
            event_type="salary.paid",
            message=f"Salary pay-in of ₦{deposit_amount:,.2f} from {source_label} completed ({serialized['status']}).",
            action_label="View Ledger",
            action_path="/dashboard/transactions",
            created_at=now_iso,
        )
    else:
        create_notification(
            conn,
            user_id=user_id,
            title="Deposit Received",
            event_type="payment.received",
            message=f"Deposit of ₦{deposit_amount:,.2f} from {source_label} credited and split ({serialized['status']}).",
            action_label="View Activity",
            action_path="/dashboard/transactions",
            created_at=now_iso,
        )
        create_admin_notifications(
            conn,
            title="New User Deposit",
            event_type="payment.received",
            message=f"Customer #{user_id} received ₦{deposit_amount:,.2f} from {source_label} ({serialized['status']}).",
            action_label="Inspect User",
            action_path=f"/admin/users/{user_id}",
            created_at=now_iso,
        )
    _dispatch_execution_emails(
        conn,
        serialized,
        include_salary_received=not is_test_payin,
    )
    log_user_activity(
        conn,
        user_id=user_id,
        category="payments_splits",
        action="split.executed",
        description=f"Executed salary split {pay_id} for ₦{deposit_amount:,.2f} ({serialized['status']})",
        metadata={
            "executionId": execution_id,
            "payId": pay_id,
            "amount": deposit_amount,
            "status": serialized["status"],
            "isTestPayin": is_test_payin,
        },
        created_at=now_iso,
        publish_realtime=False,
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
    from .notifications_service import create_notification

    create_notification(
        conn,
        user_id=user_id,
        title="Split Executed",
        event_type="split.executed",
        message=f"Manual split {pay_id} completed ({serialized['status']}): ₦{serialized['allocatedWalletsTotal']:,.0f} to wallets, ₦{serialized['allocatedBeneficiariesTotal']:,.0f} to beneficiaries.",
        action_label="View Split Rules",
        action_path="/dashboard/split-rules",
        created_at=now_iso,
    )
    _dispatch_execution_emails(conn, serialized, include_salary_received=False)
    return serialized
