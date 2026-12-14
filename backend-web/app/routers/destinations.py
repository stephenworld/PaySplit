import sqlite3
from datetime import datetime
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status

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
from ..services.activity_service import log_user_activity
from ..services.bank_service import list_supported_banks, resolve_bank_account_live
from ..services.ledger_service import (
    get_idempotent_response,
    record_balanced_journal,
    save_idempotent_response,
)
from ..services.realtime_service import publish_user_event

router = APIRouter(tags=["destinations"])

DUPLICATE_WALLET_NAME_DETAIL = (
    "You already have a wallet with this name. Please choose a different name."
)


def _ensure_unique_wallet_name(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    name: str,
    exclude_wallet_id: int | None = None,
) -> None:
    query = "SELECT id FROM wallets WHERE user_id = ? AND LOWER(name) = LOWER(?)"
    params: list[object] = [user_id, name]
    if exclude_wallet_id is not None:
        query += " AND id != ?"
        params.append(exclude_wallet_id)
    if conn.execute(query, tuple(params)).fetchone():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=DUPLICATE_WALLET_NAME_DETAIL,
        )


@router.get("/banks")
def list_banks():
    with db_session() as conn:
        banks = list_supported_banks(conn)
    return {"banks": banks}


@router.get("/banks/resolve")
def resolve_bank_account_get(
    request: Request,
    account_number: str = Query(..., pattern=r"^\d{10}$"),
    bank_code: str = Query(default="", max_length=24),
    bank_name: str = Query(default="", max_length=120),
    current_user: dict = Depends(get_current_user),
):
    if not bank_code.strip() and not bank_name.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Provide bank_code or bank_name to verify the account.",
        )
    with db_session() as conn:
        resolved = resolve_bank_account_live(
            conn,
            bank_code=bank_code,
            bank_name=bank_name,
            account_number=account_number,
        )
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="rules_destinations",
            action="bank.verified",
            description=f"Verified bank account {resolved['accountName']} ({resolved['bankName']})",
            metadata={"bankName": resolved["bankName"], "accountLast4": account_number[-4:]},
            request=request,
        )
        return resolved


@router.post("/banks/resolve")
@router.post("/banks/verify")
def resolve_bank_account(
    payload: BankResolveRequest,
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    if not (payload.bank_code or "").strip() and not (payload.bank_name or "").strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Provide bank_code or bank_name to verify the account.",
        )
    with db_session() as conn:
        resolved = resolve_bank_account_live(
            conn,
            bank_code=payload.bank_code or "",
            bank_name=payload.bank_name or "",
            account_number=payload.account_number,
        )
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="rules_destinations",
            action="bank.verified",
            description=f"Verified bank account {resolved['accountName']} ({resolved['bankName']})",
            metadata={"bankName": resolved["bankName"], "accountLast4": payload.account_number[-4:]},
            request=request,
        )
        return resolved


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
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    now_iso = utc_iso()
    target = 0.0 if payload.no_target else float(payload.target_amount)
    wallet_name = " ".join(payload.name.strip().split())

    with db_session() as conn:
        _ensure_unique_wallet_name(
            conn,
            user_id=int(current_user["id"]),
            name=wallet_name,
        )
        try:
            cursor = conn.execute(
                """
                INSERT INTO wallets (user_id, name, category, description, target_amount, accent, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    current_user["id"],
                    wallet_name,
                    payload.category.strip(),
                    payload.description.strip(),
                    target,
                    payload.accent,
                    now_iso,
                    now_iso,
                ),
            )
        except sqlite3.IntegrityError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=DUPLICATE_WALLET_NAME_DETAIL,
            ) from exc
        created = conn.execute(
            "SELECT * FROM wallets WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="rules_destinations",
            action="destination.wallet_created",
            description=f"Created wallet '{wallet_name}' ({payload.category.strip()})",
            metadata={"walletId": int(cursor.lastrowid), "category": payload.category.strip()},
            request=request,
            created_at=now_iso,
        )

    publish_user_event(int(current_user["id"]), "data.changed", data={"resource": "wallets"})
    return {"wallet": serialize_wallet(created)}


@router.patch("/wallets/{wallet_id}")
def update_wallet(
    wallet_id: int,
    payload: WalletUpdateRequest,
    request: Request,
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

        next_name = (
            " ".join(payload.name.strip().split())
            if payload.name is not None
            else " ".join(str(existing["name"]).strip().split())
        )
        _ensure_unique_wallet_name(
            conn,
            user_id=int(current_user["id"]),
            name=next_name,
            exclude_wallet_id=wallet_id,
        )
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

        try:
            conn.execute(
                """
                UPDATE wallets
                SET name = ?, category = ?, description = ?, target_amount = ?, accent = ?, updated_at = ?
                WHERE id = ? AND user_id = ?
                """,
                (next_name, next_cat, next_desc, next_target, next_accent, now_iso, wallet_id, current_user["id"]),
            )
        except sqlite3.IntegrityError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=DUPLICATE_WALLET_NAME_DETAIL,
            ) from exc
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
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="rules_destinations",
            action="destination.wallet_updated",
            description=f"Updated wallet '{next_name}'",
            metadata={"walletId": wallet_id},
            request=request,
            created_at=now_iso,
        )

    publish_user_event(int(current_user["id"]), "data.changed", data={"resource": "wallets"})
    return {"wallet": serialize_wallet(updated)}


@router.delete("/wallets/{wallet_id}")
def delete_wallet(
    wallet_id: int,
    request: Request,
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
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="rules_destinations",
            action="destination.wallet_deleted",
            description=f"Deleted wallet #{wallet_id}",
            metadata={"walletId": wallet_id},
            request=request,
        )
    publish_user_event(int(current_user["id"]), "data.changed", data={"resource": "wallets"})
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

    publish_user_event(user_id, "data.changed", data={"resource": "wallets", "transactionId": txn_id})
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
    request: Request,
    current_user: dict = Depends(get_current_user),
):
    now_iso = utc_iso()
    account_number = payload.account_number.strip()

    with db_session() as conn:
        resolved = resolve_bank_account_live(
            conn,
            bank_code=payload.bank_code or "",
            bank_name=payload.bank_name,
            account_number=account_number,
        )
        resolved_name = resolved["accountName"]
        verified_bank_code = resolved["bankCode"]
        verified_bank_name = resolved["bankName"]

        salary_row = conn.execute(
            "SELECT expected_payday FROM salary_profiles WHERE user_id = ?",
            (current_user["id"],),
        ).fetchone()
        next_split = salary_row["expected_payday"] if salary_row else "28th"

        cursor = conn.execute(
            """
            INSERT INTO beneficiaries (
                user_id, name, bank_code, bank_name, account_number, category,
                narration, status, next_split, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)
            """,
            (
                current_user["id"],
                resolved_name,
                verified_bank_code,
                verified_bank_name,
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
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="rules_destinations",
            action="destination.beneficiary_created",
            description=f"Added beneficiary {resolved_name} ({verified_bank_name})",
            metadata={
                "beneficiaryId": int(cursor.lastrowid),
                "bankName": verified_bank_name,
                "accountLast4": account_number[-4:],
            },
            request=request,
            created_at=now_iso,
        )

    publish_user_event(int(current_user["id"]), "data.changed", data={"resource": "beneficiaries"})
    return {"beneficiary": serialize_beneficiary(created)}


@router.patch("/beneficiaries/{beneficiary_id}")
def update_beneficiary(
    beneficiary_id: int,
    payload: BeneficiaryUpdateRequest,
    request: Request,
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
        next_code = payload.bank_code.strip() if payload.bank_code is not None else (existing["bank_code"] or "")
        next_acct = payload.account_number.strip() if payload.account_number is not None else existing["account_number"]
        next_cat = payload.category.strip() if payload.category is not None else existing["category"]
        next_narr = payload.narration.strip() if payload.narration is not None else existing["narration"]

        bank_or_acct_changed = (
            next_bank.lower() != existing["bank_name"].lower()
            or next_code != (existing["bank_code"] or "")
            or next_acct != existing["account_number"]
        )
        if bank_or_acct_changed:
            resolved = resolve_bank_account_live(
                conn,
                bank_code=next_code,
                bank_name=next_bank,
                account_number=next_acct,
            )
            next_name = resolved["accountName"]
            next_code = resolved["bankCode"]
            next_bank = resolved["bankName"]
            next_acct = resolved["accountNumber"]
        else:
            next_name = payload.name.strip() if payload.name is not None else existing["name"]

        conn.execute(
            """
            UPDATE beneficiaries
            SET name = ?,
                bank_code = ?,
                bank_name = ?,
                account_number = ?,
                category = ?,
                narration = ?,
                paystack_recipient_code = CASE WHEN ? THEN '' ELSE paystack_recipient_code END,
                updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (
                next_name,
                next_code,
                next_bank,
                next_acct,
                next_cat,
                next_narr,
                1 if bank_or_acct_changed else 0,
                now_iso,
                beneficiary_id,
                current_user["id"],
            ),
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
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="rules_destinations",
            action="destination.beneficiary_updated",
            description=f"Updated beneficiary {next_name} ({next_bank})",
            metadata={"beneficiaryId": beneficiary_id},
            request=request,
            created_at=now_iso,
        )

    publish_user_event(int(current_user["id"]), "data.changed", data={"resource": "beneficiaries"})
    return {"beneficiary": serialize_beneficiary(updated)}


@router.patch("/beneficiaries/{beneficiary_id}/toggle")
def toggle_beneficiary_status(
    beneficiary_id: int,
    request: Request,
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
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="rules_destinations",
            action="destination.beneficiary_toggled",
            description=f"Set beneficiary '{existing['name']}' status to {next_status}",
            metadata={"beneficiaryId": beneficiary_id, "status": next_status},
            request=request,
            created_at=now_iso,
        )
    publish_user_event(int(current_user["id"]), "data.changed", data={"resource": "beneficiaries"})
    return {"beneficiary": serialize_beneficiary(updated)}


@router.delete("/beneficiaries/{beneficiary_id}")
def delete_beneficiary(
    beneficiary_id: int,
    request: Request,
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
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="rules_destinations",
            action="destination.beneficiary_deleted",
            description=f"Deleted beneficiary #{beneficiary_id}",
            metadata={"beneficiaryId": beneficiary_id},
            request=request,
        )
    publish_user_event(int(current_user["id"]), "data.changed", data={"resource": "beneficiaries"})
    return {"deleted": True}
