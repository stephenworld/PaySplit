import json
import sqlite3

from ..helpers import utc_iso


def record_balanced_journal(
    conn: sqlite3.Connection,
    *,
    journal_ref: str,
    user_id: int,
    debit_account_type: str,
    debit_account_id: str | int = "",
    credit_account_type: str,
    credit_account_id: str | int = "",
    amount: float,
    description: str,
    transaction_id: int | None = None,
    execution_id: int | None = None,
    is_test: bool = False,
    created_at: str | None = None,
) -> None:
    """Write a matched double-entry debit + credit posting for a financial movement."""
    rounded = round(float(amount), 2)
    if rounded <= 0:
        return

    ts = created_at or utc_iso()
    test_flag = 1 if is_test else 0
    rows = [
        (
            journal_ref,
            user_id,
            transaction_id,
            execution_id,
            debit_account_type,
            str(debit_account_id),
            "debit",
            rounded,
            description,
            test_flag,
            ts,
        ),
        (
            journal_ref,
            user_id,
            transaction_id,
            execution_id,
            credit_account_type,
            str(credit_account_id),
            "credit",
            rounded,
            description,
            test_flag,
            ts,
        ),
    ]
    conn.executemany(
        """
        INSERT INTO ledger_entries (
            journal_ref, user_id, transaction_id, execution_id,
            account_type, account_id, entry_side, amount, description, is_test, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        rows,
    )


def get_idempotent_response(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    scope: str,
    idempotency_key: str | None,
) -> dict | None:
    """Return a previously stored response payload for an idempotent request key."""
    cleaned = (idempotency_key or "").strip()
    if not cleaned:
        return None
    row = conn.execute(
        """
        SELECT response_json FROM idempotency_records
        WHERE user_id = ? AND scope = ? AND idempotency_key = ?
        """,
        (user_id, scope, cleaned),
    ).fetchone()
    if not row:
        return None
    try:
        return json.loads(row["response_json"])
    except json.JSONDecodeError:
        return None


def save_idempotent_response(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    scope: str,
    idempotency_key: str | None,
    payload: dict,
    resource_id: int | None = None,
) -> None:
    """Persist an idempotent operation result atomically inside the active transaction."""
    cleaned = (idempotency_key or "").strip()
    if not cleaned:
        return
    conn.execute(
        """
        INSERT OR IGNORE INTO idempotency_records (
            user_id, scope, idempotency_key, resource_id, response_json, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            user_id,
            scope,
            cleaned,
            resource_id,
            json.dumps(payload),
            utc_iso(),
        ),
    )
