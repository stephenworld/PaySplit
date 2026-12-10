from datetime import datetime
from fastapi import APIRouter, Depends, Header, HTTPException, status

from ..database import db_session
from ..helpers import (
    serialize_beneficiary,
    serialize_transaction,
    serialize_wallet,
    utc_iso,
)
from ..schemas import (
    BankResolveRequest,
    BeneficiaryCreateRequest,
    BeneficiaryUpdateRequest,
    WalletCreateRequest,
    WalletMoveRequest,
    WalletUpdateRequest,
)
from ..security import get_current_user, require_financial_eligibility
from ..services.ledger_service import (
    get_idempotent_response,
    record_balanced_journal,
    save_idempotent_response,
)

router = APIRouter(tags=["destinations"])


@router.get("/banks")
def list_banks():
    with db_session() as conn:
        rows = conn.execute("SELECT code, name FROM banks ORDER BY name ASC").fetchall()
    return {"banks": [dict(row) for row in rows]}


@router.post("/banks/resolve")
def resolve_bank_account(
    payload: BankResolveRequest,
    current_user: dict = Depends(get_current_user),
):
    bank_name = payload.bank_name.strip()
    account_number = payload.account_number.strip()

    with db_session() as conn:
        match = conn.execute(
            """
            SELECT account_name FROM bank_accounts_directory
            WHERE LOWER(bank_name) = LOWER(?) AND account_number = ?
            """,
            (bank_name, account_number),
        ).fetchone()

        if not match:
            user_match = conn.execute(
                """
                SELECT first_name, last_name FROM users
                WHERE account_number = ? AND LOWER(bank_name) = LOWER(?)
                """,
                (account_number, bank_name),
            ).fetchone()
            if user_match:
                return {
                    "bankName": bank_name,
                    "accountNumber": account_number,
                    "accountName": f"{user_match['first_name']} {user_match['last_name']}",
                }
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Account could not be resolved for the selected bank.",
            )

    return {
        "bankName": bank_name,
        "accountNumber": account_number,
        "accountName": match["account_name"],
    }


@router.get("/wallets")
def list_wallets(current_user: dict = Depends(get_current_user)):
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM wallets WHERE user_id = ? ORDER BY id DESC",
            (current_user["id"],),
        ).fetchall()
    return {"wallets": [serialize_wallet(row) for row in rows]}


@router.post("/wallets", status_code=status.HTTP_201_CREATED)
def create_wallet(
    payload: WalletCreateRequest,
    current_user: dict = Depends(get_current_user),
):
    now_iso = utc_iso()
    target = 0.0 if payload.no_target else float(payload.target_amount)

    with db_session() as conn:
        cursor = conn.execute(
            """
            INSERT INTO wallets (user_id, name, category, description, target_amount, accent, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                current_user["id"],
                payload.name.strip(),
                payload.category.strip(),
                payload.description.strip(),
                target,
                payload.accent,
                now_iso,
                now_iso,
            ),
        )
        created = conn.execute(
            "SELECT * FROM wallets WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()

    return {"wallet": serialize_wallet(created)}


@router.patch("/wallets/{wallet_id}")
def update_wallet(
    wallet_id: int,
    payload: WalletUpdateRequest,
    current_user: dict = Depends(get_current_user),
):
    now_iso = utc_iso()
    with db_session() as conn:
        existing = conn.execute(
            "SELECT * FROM wallets WHERE id = ? AND user_id = ?",
            (wallet_id, current_user["id"]),
        ).fetchone()
        if not existing:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Wallet not found.",
            )

        next_name = payload.name.strip() if payload.name is not None else existing["name"]
        next_cat = payload.category.strip() if payload.category is not None else existing["category"]
        next_desc = (
            payload.description.strip()
            if payload.description is not None
            else (existing["description"] if "description" in existing.keys() else "")
        )
        next_accent = payload.accent if payload.accent is not None else existing["accent"]
        if payload.no_target:
            next_target = 0.0
        elif payload.target_amount is not None:
            next_target = float(payload.target_amount)
        else:
            next_target = float(existing["target_amount"])

        conn.execute(
            """
            UPDATE wallets
            SET name = ?, category = ?, description = ?, target_amount = ?, accent = ?, updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (next_name, next_cat, next_desc, next_target, next_accent, now_iso, wallet_id, current_user["id"]),
        )
        conn.execute(
            """
            UPDATE split_rules
            SET destination_label = ?, updated_at = ?
            WHERE wallet_id = ? AND user_id = ?
            """,
            (f"{next_name} (wallet)", now_iso, wallet_id, current_user["id"]),
        )
        updated = conn.execute(
            "SELECT * FROM wallets WHERE id = ?",
            (wallet_id,),
        ).fetchone()

    return {"wallet": serialize_wallet(updated)}


@router.delete("/wallets/{wallet_id}")
def delete_wallet(
    wallet_id: int,
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        existing = conn.execute(
            "SELECT id, balance FROM wallets WHERE id = ? AND user_id = ?",
            (wallet_id, current_user["id"]),
        ).fetchone()
        if not existing:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Wallet not found.",
            )
        if float(existing["balance"]) > 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Move remaining funds out of the wallet before deleting it.",
            )
        pending_txn = conn.execute(
            "SELECT 1 FROM transactions WHERE wallet_id = ? AND status = 'Pending' LIMIT 1",
            (wallet_id,),
        ).fetchone()
        if pending_txn:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Cannot delete a wallet while it has pending transactions.",
            )
        conn.execute("DELETE FROM wallets WHERE id = ?", (wallet_id,))
    return {"deleted": True}


@router.post("/wallets/{wallet_id}/move")
def move_wallet_funds(
    wallet_id: int,
    payload: WalletMoveRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    current_user: dict = Depends(require_financial_eligibility),
):
    now_iso = utc_iso()
    amount = round(float(payload.amount), 2)
    user_id = current_user["id"]

    with db_session(immediate=True) as conn:
        cached = get_idempotent_response(
            conn,
            user_id=user_id,
            scope=f"wallet_move:{wallet_id}",
            idempotency_key=idempotency_key,
        )
        if cached is not None:
            return cached

        wallet = conn.execute(
            "SELECT * FROM wallets WHERE id = ? AND user_id = ?",
            (wallet_id, user_id),
        ).fetchone()
        if not wallet:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Wallet not found.",
            )

        salary_row = conn.execute(
            "SELECT salary_balance FROM salary_profiles WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        salary_balance = float(salary_row["salary_balance"]) if salary_row else 0.0

        if payload.direction == "to_salary":
            if amount > float(wallet["balance"]):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Insufficient wallet balance for this transfer.",
                )
            conn.execute(
                """
                UPDATE wallets
                SET balance = balance - ?, total_moved_back = total_moved_back + ?, updated_at = ?
                WHERE id = ?
                """,
                (amount, amount, now_iso, wallet_id),
            )
            conn.execute(
                "UPDATE salary_profiles SET salary_balance = salary_balance + ?, updated_at = ? WHERE user_id = ?",
                (amount, now_iso, user_id),
            )
            txn_dest = "Moved to Main Salary"
            txn_dir = "inflow"
        else:
            if amount > salary_balance:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Insufficient salary balance to fund this wallet.",
                )
            conn.execute(
                """
                UPDATE wallets
                SET balance = balance + ?, total_allocated = total_allocated + ?, updated_at = ?
                WHERE id = ?
                """,
                (amount, amount, now_iso, wallet_id),
            )
            conn.execute(
                "UPDATE salary_profiles SET salary_balance = salary_balance - ?, updated_at = ? WHERE user_id = ?",
                (amount, now_iso, user_id),
            )
            txn_dest = f"{wallet['name']} Wallet"
            txn_dir = "outflow"

        import secrets

        reference = f"PAY-{int(datetime.now().timestamp())}-{secrets.token_hex(2).upper()}"
        cursor = conn.execute(
            """
            INSERT INTO transactions (
                user_id, reference, destination, recipient_label, destination_type,
                type, direction, category, status, amount, wallet_id, created_at
            )
            VALUES (?, ?, ?, ?, 'Wallet', 'wallet', ?, ?, 'Success', ?, ?, ?)
            """,
            (
                user_id,
                reference,
                txn_dest,
                wallet["name"],
                txn_dir,
                wallet["category"],
                amount,
                wallet_id,
                now_iso,
            ),
        )
        txn_id = cursor.lastrowid
        record_balanced_journal(
            conn,
            journal_ref=reference,
            user_id=user_id,
            transaction_id=txn_id,
            debit_account_type="wallet" if payload.direction == "to_salary" else "salary_account",
            debit_account_id=wallet_id if payload.direction == "to_salary" else user_id,
            credit_account_type="salary_account" if payload.direction == "to_salary" else "wallet",
            credit_account_id=user_id if payload.direction == "to_salary" else wallet_id,
            amount=amount,
            description=(
                f"Internal move from wallet {wallet['name']} to salary account"
                if payload.direction == "to_salary"
                else f"Internal top-up from salary account to wallet {wallet['name']}"
            ),
            created_at=now_iso,
        )
        updated_wallet = conn.execute(
            "SELECT * FROM wallets WHERE id = ?",
            (wallet_id,),
        ).fetchone()
        created_txn = conn.execute(
            "SELECT * FROM transactions WHERE id = ?",
            (txn_id,),
        ).fetchone()

        result_payload = {
            "wallet": serialize_wallet(updated_wallet),
            "transaction": serialize_transaction(created_txn),
        }
        save_idempotent_response(
            conn,
            user_id=user_id,
            scope=f"wallet_move:{wallet_id}",
            idempotency_key=idempotency_key,
            payload=result_payload,
            resource_id=txn_id,
        )

    return result_payload


@router.get("/beneficiaries")
def list_beneficiaries(current_user: dict = Depends(get_current_user)):
    with db_session() as conn:
        rows = conn.execute(
            "SELECT * FROM beneficiaries WHERE user_id = ? ORDER BY id DESC",
            (current_user["id"],),
        ).fetchall()
    return {"beneficiaries": [serialize_beneficiary(row) for row in rows]}


@router.post("/beneficiaries", status_code=status.HTTP_201_CREATED)
def create_beneficiary(
    payload: BeneficiaryCreateRequest,
    current_user: dict = Depends(get_current_user),
):
    now_iso = utc_iso()
    bank_name = payload.bank_name.strip()
    account_number = payload.account_number.strip()

    with db_session() as conn:
        resolved_name = payload.name.strip() if payload.name else None
        if not resolved_name:
            match = conn.execute(
                """
                SELECT account_name FROM bank_accounts_directory
                WHERE LOWER(bank_name) = LOWER(?) AND account_number = ?
                """,
                (bank_name, account_number),
            ).fetchone()
            if not match:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Could not resolve recipient name for this bank account.",
                )
            resolved_name = match["account_name"]

        salary_row = conn.execute(
            "SELECT expected_payday FROM salary_profiles WHERE user_id = ?",
            (current_user["id"],),
        ).fetchone()
        next_split = salary_row["expected_payday"] if salary_row else "28th"

        cursor = conn.execute(
            """
            INSERT INTO beneficiaries (
                user_id, name, bank_name, account_number, category,
                narration, status, next_split, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
            """,
            (
                current_user["id"],
                resolved_name,
                bank_name,
                account_number,
                payload.category.strip(),
                payload.narration.strip(),
                next_split,
                now_iso,
                now_iso,
            ),
        )
        created = conn.execute(
            "SELECT * FROM beneficiaries WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()

    return {"beneficiary": serialize_beneficiary(created)}


@router.patch("/beneficiaries/{beneficiary_id}")
def update_beneficiary(
    beneficiary_id: int,
    payload: BeneficiaryUpdateRequest,
    current_user: dict = Depends(get_current_user),
):
    now_iso = utc_iso()
    with db_session() as conn:
        existing = conn.execute(
            "SELECT * FROM beneficiaries WHERE id = ? AND user_id = ?",
            (beneficiary_id, current_user["id"]),
        ).fetchone()
        if not existing:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Beneficiary not found.",
            )

        next_bank = payload.bank_name.strip() if payload.bank_name is not None else existing["bank_name"]
        next_acct = payload.account_number.strip() if payload.account_number is not None else existing["account_number"]
        next_cat = payload.category.strip() if payload.category is not None else existing["category"]
        next_narr = payload.narration.strip() if payload.narration is not None else existing["narration"]

        bank_or_acct_changed = (
            next_bank.lower() != existing["bank_name"].lower()
            or next_acct != existing["account_number"]
        )
        if bank_or_acct_changed:
            match = conn.execute(
                """
                SELECT account_name FROM bank_accounts_directory
                WHERE LOWER(bank_name) = LOWER(?) AND account_number = ?
                """,
                (next_bank, next_acct),
            ).fetchone()
            if not match:
                user_match = conn.execute(
                    """
                    SELECT first_name, last_name FROM users
                    WHERE account_number = ? AND LOWER(bank_name) = LOWER(?)
                    """,
                    (next_acct, next_bank),
                ).fetchone()
                if not user_match:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Updated bank or account number could not be verified.",
                    )
                next_name = f"{user_match['first_name']} {user_match['last_name']}".strip()
            else:
                next_name = match["account_name"]
        else:
            next_name = payload.name.strip() if payload.name is not None else existing["name"]

        conn.execute(
            """
            UPDATE beneficiaries
            SET name = ?, bank_name = ?, account_number = ?, category = ?, narration = ?, updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (next_name, next_bank, next_acct, next_cat, next_narr, now_iso, beneficiary_id, current_user["id"]),
        )
        conn.execute(
            """
            UPDATE split_rules
            SET destination_label = ?, updated_at = ?
            WHERE beneficiary_id = ? AND user_id = ?
            """,
            (f"{next_name} ({next_bank})", now_iso, beneficiary_id, current_user["id"]),
        )
        updated = conn.execute(
            "SELECT * FROM beneficiaries WHERE id = ?",
            (beneficiary_id,),
        ).fetchone()

    return {"beneficiary": serialize_beneficiary(updated)}


@router.patch("/beneficiaries/{beneficiary_id}/toggle")
def toggle_beneficiary_status(
    beneficiary_id: int,
    current_user: dict = Depends(get_current_user),
):
    now_iso = utc_iso()
    with db_session() as conn:
        existing = conn.execute(
            "SELECT * FROM beneficiaries WHERE id = ? AND user_id = ?",
            (beneficiary_id, current_user["id"]),
        ).fetchone()
        if not existing:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Beneficiary not found.",
            )
        next_status = "paused" if existing["status"] == "active" else "active"
        conn.execute(
            "UPDATE beneficiaries SET status = ?, updated_at = ? WHERE id = ?",
            (next_status, now_iso, beneficiary_id),
        )
        updated = conn.execute(
            "SELECT * FROM beneficiaries WHERE id = ?",
            (beneficiary_id,),
        ).fetchone()
    return {"beneficiary": serialize_beneficiary(updated)}


@router.delete("/beneficiaries/{beneficiary_id}")
def delete_beneficiary(
    beneficiary_id: int,
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        cursor = conn.execute(
            "DELETE FROM beneficiaries WHERE id = ? AND user_id = ?",
            (beneficiary_id, current_user["id"]),
        )
        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Beneficiary not found.",
            )
    return {"deleted": True}
