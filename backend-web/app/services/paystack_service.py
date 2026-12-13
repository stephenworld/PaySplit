import hashlib
import hmac
import json
import logging
import sqlite3
import sys
from urllib import error as urllib_error, parse as urllib_parse, request as urllib_request
import uuid

from fastapi import HTTPException, status

from .. import config
from ..helpers import mask_account_number, utc_iso, validate_salary_payin_amount
from .bank_service import find_bank_match, list_supported_banks
from .email_service import dispatch_event_email
from .ledger_service import record_balanced_journal

logger = logging.getLogger("paysplit.paystack")
if not logger.handlers:
    _handler = logging.StreamHandler(sys.stdout)
    _handler.setFormatter(
        logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")
    )
    logger.addHandler(_handler)
    logger.setLevel(logging.INFO)
    logger.propagate = False


def get_shared_account_info() -> dict:
    """Return Paystack collection mode and shared fallback/checkout metadata."""
    bank_name = config.PAYSTACK_SHARED_BANK_NAME
    account_number = config.PAYSTACK_SHARED_ACCOUNT_NUMBER
    account_name = config.PAYSTACK_SHARED_ACCOUNT_NAME
    is_dedicated = config.is_dedicated_dva_enabled()
    return {
        "mode": "dedicated" if is_dedicated else "shared",
        "dedicatedEnabled": is_dedicated,
        "transfersEnabled": config.is_paystack_transfers_enabled(),
        "checkoutEnabled": bool(config.PAYSTACK_SECRET_KEY),
        "publicKeyConfigured": bool(config.PAYSTACK_PUBLIC_KEY),
        "preferredDvaBank": config.PAYSTACK_DVA_PREFERRED_BANK,
        "bankName": bank_name,
        "accountNumber": account_number,
        "accountName": account_name,
        "hasDisplayAccount": bool(bank_name and account_number),
    }


def verify_paystack_signature(raw_body: bytes, signature: str | None) -> bool:
    """Validate Paystack x-paystack-signature header using HMAC SHA-512."""
    secret = config.PAYSTACK_SECRET_KEY or ""
    if not secret or not signature:
        return False
    expected = hmac.new(
        secret.encode("utf-8"),
        raw_body,
        hashlib.sha512,
    ).hexdigest().lower()
    return hmac.compare_digest(expected, signature.strip().lower())


def _paystack_api_request(
    method: str,
    path: str,
    payload: dict | None = None,
    timeout: int = 15,
) -> tuple[int, dict]:
    if not config.PAYSTACK_SECRET_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Paystack payment service is not configured on the server.",
        )

    url = f"{config.PAYSTACK_API_URL}{path}"
    data_bytes = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {
        "Authorization": f"Bearer {config.PAYSTACK_SECRET_KEY}",
        "Accept": "application/json",
        "User-Agent": "PaySplit-API/1.0",
    }
    if payload is not None:
        headers["Content-Type"] = "application/json"

    req = urllib_request.Request(
        url,
        data=data_bytes,
        headers=headers,
        method=method.upper(),
    )
    try:
        with urllib_request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw)
    except urllib_error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(body) if body else {}
        except json.JSONDecodeError:
            parsed = {"message": body}
        return exc.code, parsed
    except (urllib_error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.error("Paystack API network error on %s %s: %s", method, path, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach Paystack payment service. Please try again.",
        ) from exc


def initialize_checkout_transaction(
    conn: sqlite3.Connection,
    *,
    user: dict,
    amount: float,
    callback_url: str | None = None,
) -> dict:
    """Initialize a Paystack Checkout transaction tagged to the authenticated user."""
    amount_ngn = round(float(amount), 2)
    amount_kobo = int(round(amount_ngn * 100))
    if amount_kobo <= 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Deposit amount must be greater than zero.",
        )
    validate_salary_payin_amount(conn, amount_ngn)

    reference = f"PS-{user['id']}-{uuid.uuid4().hex[:12].upper()}"
    resolved_callback = (callback_url or "").strip() or f"{config.get_frontend_url()}/dashboard"
    body = {
        "email": user["email"],
        "amount": amount_kobo,
        "currency": "NGN",
        "reference": reference,
        "callback_url": resolved_callback,
        "metadata": {
            "user_id": user["id"],
            "account_id": user.get("account_id") or "",
            "purpose": "salary_deposit",
        },
    }

    http_status, resp_payload = _paystack_api_request("POST", "/transaction/initialize", body)
    data = resp_payload.get("data") if isinstance(resp_payload, dict) else None
    if http_status not in (200, 201) or not resp_payload.get("status") or not isinstance(data, dict):
        provider_msg = (
            str(resp_payload.get("message") or "").strip()
            if isinstance(resp_payload, dict)
            else ""
        )
        logger.error(
            "Paystack /transaction/initialize failed (status=%s, user_id=%s): %s",
            http_status,
            user["id"],
            provider_msg,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=provider_msg or "Unable to initialize Paystack checkout.",
        )

    auth_url = str(data.get("authorization_url") or "").strip()
    access_code = str(data.get("access_code") or "").strip()
    provider_ref = str(data.get("reference") or reference).strip() or reference
    now_iso = utc_iso()

    conn.execute(
        """
        INSERT INTO paystack_payments (
            reference, user_id, amount, currency, status, authorization_url, created_at, updated_at
        )
        VALUES (?, ?, ?, 'NGN', 'pending', ?, ?, ?)
        ON CONFLICT(reference) DO UPDATE SET
            authorization_url = excluded.authorization_url,
            updated_at = excluded.updated_at
        """,
        (provider_ref, user["id"], amount_ngn, auth_url, now_iso, now_iso),
    )

    return {
        "reference": provider_ref,
        "authorizationUrl": auth_url,
        "accessCode": access_code,
        "amount": amount_ngn,
        "currency": "NGN",
    }


def parse_metadata(raw_metadata) -> dict:
    if isinstance(raw_metadata, dict):
        return raw_metadata
    if isinstance(raw_metadata, str) and raw_metadata.strip():
        try:
            parsed = json.loads(raw_metadata)
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            pass
    return {}


def _resolve_charge_user(
    conn: sqlite3.Connection,
    *,
    reference: str,
    charge_data: dict,
) -> sqlite3.Row | None:
    metadata = parse_metadata(charge_data.get("metadata"))
    raw_user_id = metadata.get("user_id")
    if raw_user_id is not None and str(raw_user_id).strip().isdigit():
        user = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (int(str(raw_user_id).strip()),),
        ).fetchone()
        if user:
            return user

    payment_row = conn.execute(
        "SELECT user_id FROM paystack_payments WHERE reference = ?",
        (reference,),
    ).fetchone()
    if payment_row:
        user = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (payment_row["user_id"],),
        ).fetchone()
        if user:
            return user

    auth_obj = (
        charge_data.get("authorization")
        if isinstance(charge_data.get("authorization"), dict)
        else {}
    )
    dva_obj = (
        charge_data.get("dedicated_account")
        if isinstance(charge_data.get("dedicated_account"), dict)
        else {}
    )
    receiver_acct = str(
        auth_obj.get("receiver_bank_account_number")
        or dva_obj.get("account_number")
        or ""
    ).strip()
    if receiver_acct:
        user = conn.execute(
            "SELECT * FROM users WHERE account_number = ?",
            (receiver_acct,),
        ).fetchone()
        if user:
            return user

    customer = charge_data.get("customer") if isinstance(charge_data.get("customer"), dict) else {}
    customer_code = str(customer.get("customer_code") or "").strip()
    if customer_code:
        user = conn.execute(
            "SELECT * FROM users WHERE paystack_customer_code = ?",
            (customer_code,),
        ).fetchone()
        if user:
            return user

    customer_email = str(customer.get("email") or "").strip().lower()
    if customer_email:
        return conn.execute(
            "SELECT * FROM users WHERE LOWER(email) = LOWER(?)",
            (customer_email,),
        ).fetchone()

    return None


def process_successful_charge(conn: sqlite3.Connection, charge_data: dict) -> dict:
    """Idempotently credit a Paystack charge.success deposit and run active split rules."""
    reference = str(charge_data.get("reference") or "").strip()
    if not reference:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing Paystack payment reference.",
        )

    existing = conn.execute(
        "SELECT * FROM paystack_payments WHERE reference = ?",
        (reference,),
    ).fetchone()
    if existing and existing["status"] == "success" and existing["execution_id"] is not None:
        return {
            "status": "success",
            "reference": reference,
            "userId": existing["user_id"],
            "amount": float(existing["amount"]),
            "currency": existing["currency"] or "NGN",
            "alreadyProcessed": True,
            "executionId": existing["execution_id"],
            "execution": None,
        }

    user_row = _resolve_charge_user(conn, reference=reference, charge_data=charge_data)
    if not user_row:
        logger.warning("Paystack charge.success user lookup failed for reference=%s", reference)
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Unable to match Paystack payment to a PaySplit account.",
        )

    raw_amount = charge_data.get("amount")
    try:
        amount_ngn = round(float(raw_amount) / 100.0, 2)
    except (TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid Paystack payment amount.",
        ) from exc

    if amount_ngn <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Paystack payment amount must be positive.",
        )

    channel = str(charge_data.get("channel") or "paystack").strip()
    currency = str(charge_data.get("currency") or "NGN").strip().upper() or "NGN"
    paid_at = str(charge_data.get("paid_at") or charge_data.get("paidAt") or utc_iso())
    now_iso = utc_iso()
    user_id = int(user_row["id"])

    salary_row = conn.execute(
        "SELECT employer FROM salary_profiles WHERE user_id = ?",
        (user_id,),
    ).fetchone()
    employer = salary_row["employer"].strip() if salary_row and salary_row["employer"] else ""
    source_label = employer or f"Paystack ({channel})"

    from .split_service import execute_salary_split

    execution = execute_salary_split(
        conn,
        user_id=user_id,
        amount=amount_ngn,
        source_label=source_label,
        is_test_payin=False,
    )

    conn.execute(
        """
        INSERT INTO paystack_payments (
            reference, user_id, amount, currency, status, channel, execution_id, paid_at, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, 'success', ?, ?, ?, ?, ?)
        ON CONFLICT(reference) DO UPDATE SET
            amount = excluded.amount,
            currency = excluded.currency,
            status = 'success',
            channel = excluded.channel,
            execution_id = excluded.execution_id,
            paid_at = excluded.paid_at,
            updated_at = excluded.updated_at
        """,
        (
            reference,
            user_id,
            amount_ngn,
            currency,
            channel,
            execution["id"],
            paid_at,
            now_iso,
            now_iso,
        ),
    )

    from .activity_service import log_user_activity

    log_user_activity(
        conn,
        user_id=user_id,
        category="payments_splits",
        action="deposit.verified",
        description=f"Verified Paystack deposit of ₦{amount_ngn:,.2f} ({reference})",
        metadata={
            "reference": reference,
            "amount": amount_ngn,
            "channel": channel,
            "executionId": execution["id"],
        },
        created_at=now_iso,
        publish_realtime=False,
    )

    logger.info(
        "Processed Paystack deposit reference=%s user_id=%s amount=%.2f execution_id=%s",
        reference,
        user_id,
        amount_ngn,
        execution["id"],
    )
    return {
        "status": "success",
        "reference": reference,
        "userId": user_id,
        "amount": amount_ngn,
        "currency": currency,
        "alreadyProcessed": False,
        "executionId": execution["id"],
        "execution": execution,
    }


def verify_checkout_transaction_remote(reference: str) -> dict:
    """Query Paystack /transaction/verify/{reference} outside any write transaction."""
    clean_ref = reference.strip()
    if not clean_ref:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Payment reference is required.",
        )

    encoded_ref = urllib_parse.quote(clean_ref, safe="")
    http_status, payload = _paystack_api_request("GET", f"/transaction/verify/{encoded_ref}")
    data = payload.get("data") if isinstance(payload, dict) else None
    if http_status == 200 and payload.get("status") and isinstance(data, dict):
        return data

    provider_msg = str(payload.get("message") or "").strip() if isinstance(payload, dict) else ""
    if http_status in (400, 404):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=provider_msg or "Paystack transaction reference was not found.",
        )
    logger.error(
        "Paystack /transaction/verify failed (status=%s, reference=%s): %s",
        http_status,
        clean_ref,
        provider_msg,
    )
    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=provider_msg or "Unable to verify payment with Paystack.",
    )


def _format_paystack_phone(dial_code: str, phone: str) -> str:
    raw = "".join(ch for ch in (phone or "") if ch.isdigit())
    clean_code = (dial_code or "+234").strip()
    if not clean_code.startswith("+"):
        clean_code = f"+{clean_code}"
    if clean_code == "+234" and len(raw) == 11 and raw.startswith("0"):
        raw = raw[1:]
    if not raw:
        return ""
    return f"{clean_code}{raw}"


def ensure_paystack_customer(conn: sqlite3.Connection, *, user_row: sqlite3.Row | dict) -> str:
    """Ensure user has a Paystack customer_code (POST /customer)."""
    user = dict(user_row)
    existing_code = (user.get("paystack_customer_code") or "").strip()
    if existing_code:
        return existing_code

    body: dict = {
        "email": user["email"],
        "first_name": user["first_name"],
        "last_name": user["last_name"],
    }
    formatted_phone = _format_paystack_phone(user.get("dial_code", "+234"), user.get("phone", ""))
    if formatted_phone:
        body["phone"] = formatted_phone

    http_status, payload = _paystack_api_request("POST", "/customer", body)
    data = payload.get("data") if isinstance(payload, dict) else None
    customer_code = str(data.get("customer_code") or "").strip() if isinstance(data, dict) else ""
    if http_status not in (200, 201) or not payload.get("status") or not customer_code:
        provider_msg = str(payload.get("message") or "").strip() if isinstance(payload, dict) else ""
        logger.error(
            "Paystack /customer failed (status=%s, user_id=%s): %s",
            http_status,
            user["id"],
            provider_msg,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=provider_msg or "Unable to create Paystack customer profile.",
        )

    conn.execute(
        "UPDATE users SET paystack_customer_code = ? WHERE id = ?",
        (customer_code, user["id"]),
    )
    return customer_code


def list_available_dva_providers() -> list[dict]:
    """Fetch active DVA providers from Paystack GET /dedicated_account/available_providers."""
    http_status, payload = _paystack_api_request("GET", "/dedicated_account/available_providers")
    data = payload.get("data") if isinstance(payload, dict) else None
    if http_status == 200 and payload.get("status") and isinstance(data, list):
        return data
    return []


def _apply_assigned_dva(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    dva_data: dict,
    now_iso: str,
) -> dict:
    bank_obj = dva_data.get("bank") if isinstance(dva_data.get("bank"), dict) else {}
    acct_num = str(dva_data.get("account_number") or "").strip()
    acct_name = str(dva_data.get("account_name") or "").strip()
    bank_name = str(bank_obj.get("name") or dva_data.get("bank_name") or "").strip()
    bank_slug = str(bank_obj.get("slug") or dva_data.get("bank_slug") or "").strip()
    provider_id = str(dva_data.get("id") or dva_data.get("provider_id") or "").strip()

    conn.execute(
        """
        UPDATE users
        SET account_number = ?,
            dva_account_name = ?,
            bank_name = ?,
            dva_bank_slug = ?,
            dva_provider_id = ?,
            dva_status = 'active',
            dva_failure_reason = ''
        WHERE id = ?
        """,
        (acct_num, acct_name, bank_name, bank_slug, provider_id, user_id),
    )
    from .notifications_service import create_notification

    create_notification(
        conn,
        user_id=user_id,
        title="Dedicated Account Active",
        event_type="kyc.updated",
        message=f"Your dedicated PaySplit account ({acct_num} * {bank_name}) is active.",
        action_label="View Account",
        action_path="/dashboard",
        created_at=now_iso,
    )
    return {
        "dvaStatus": "active",
        "accountNumber": acct_num,
        "accountName": acct_name,
        "bankName": bank_name,
        "bankSlug": bank_slug,
    }


def provision_user_dva(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    preferred_bank: str | None = None,
    raise_on_error: bool = True,
) -> dict:
    """Provision a Paystack Dedicated Virtual Account for an eligible KYC-approved user."""
    user_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    if not user_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if (user_row["kyc_status"] or "") != "approved":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Complete KYC verification before provisioning a dedicated salary account.",
        )

    if (user_row["dva_status"] or "") == "active" and (user_row["account_number"] or "").strip():
        return {
            "dvaStatus": "active",
            "accountNumber": user_row["account_number"],
            "accountName": user_row["dva_account_name"] or f"{user_row['first_name']} {user_row['last_name']}".strip(),
            "bankName": user_row["bank_name"],
            "bankSlug": user_row["dva_bank_slug"] or "",
            "alreadyProvisioned": True,
        }

    now_iso = utc_iso()
    try:
        customer_code = ensure_paystack_customer(conn, user_row=user_row)
    except HTTPException as exc:
        reason = str(exc.detail or "Unable to register Paystack customer.")
        conn.execute(
            "UPDATE users SET dva_status = 'failed', dva_failure_reason = ? WHERE id = ?",
            (reason, user_id),
        )
        conn.commit()
        if raise_on_error:
            raise
        return {"dvaStatus": "failed", "failureReason": reason}

    chosen_bank = (preferred_bank or "").strip() or config.PAYSTACK_DVA_PREFERRED_BANK
    if not chosen_bank:
        providers = list_available_dva_providers()
        if providers and isinstance(providers[0], dict):
            chosen_bank = str(providers[0].get("provider_slug") or providers[0].get("slug") or "titan-paystack")

    body = {"customer": customer_code, "preferred_bank": chosen_bank}
    try:
        http_status, payload = _paystack_api_request("POST", "/dedicated_account", body)
    except HTTPException as exc:
        reason = str(exc.detail or "Unable to reach Paystack DVA service.")
        conn.execute(
            "UPDATE users SET dva_status = 'failed', dva_failure_reason = ? WHERE id = ?",
            (reason, user_id),
        )
        conn.commit()
        if raise_on_error:
            raise
        return {"dvaStatus": "failed", "failureReason": reason}

    data = payload.get("data") if isinstance(payload, dict) else None
    if http_status in (200, 201) and isinstance(payload, dict) and payload.get("status"):
        if isinstance(data, dict) and str(data.get("account_number") or "").strip():
            result = _apply_assigned_dva(conn, user_id=user_id, dva_data=data, now_iso=now_iso)
            result["alreadyProvisioned"] = False
            return result

        conn.execute(
            """
            UPDATE users
            SET dva_status = 'pending', dva_bank_slug = ?, dva_failure_reason = ''
            WHERE id = ?
            """,
            (chosen_bank, user_id),
        )
        return {
            "dvaStatus": "pending",
            "bankSlug": chosen_bank,
            "alreadyProvisioned": False,
        }

    provider_msg = (
        str(payload.get("message") or "").strip() if isinstance(payload, dict) else ""
    ) or "Paystack rejected Dedicated Virtual Account provisioning."
    logger.error(
        "Paystack /dedicated_account failed (status=%s, user_id=%s): %s",
        http_status,
        user_id,
        provider_msg,
    )
    conn.execute(
        "UPDATE users SET dva_status = 'failed', dva_failure_reason = ? WHERE id = ?",
        (provider_msg, user_id),
    )
    conn.commit()
    if raise_on_error:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=provider_msg,
        )
    return {"dvaStatus": "failed", "failureReason": provider_msg}


def process_dva_webhook(conn: sqlite3.Connection, event_name: str, data: dict) -> dict:
    """Handle Paystack dedicatedaccount.assign.* and customeridentification.* webhooks."""
    now_iso = utc_iso()
    user_row = _resolve_charge_user(conn, reference="", charge_data=data)
    if not user_row:
        logger.warning("Paystack %s user lookup failed.", event_name)
        return {"matched": False, "event": event_name}

    user_id = int(user_row["id"])
    if event_name == "dedicatedaccount.assign.success":
        dva_obj = (
            data.get("dedicated_account")
            if isinstance(data.get("dedicated_account"), dict)
            else data
        )
        acct_num = str(dva_obj.get("account_number") or "").strip()
        if not acct_num:
            return {"matched": True, "userId": user_id, "dvaStatus": user_row["dva_status"] or "pending"}
        result = _apply_assigned_dva(conn, user_id=user_id, dva_data=dva_obj, now_iso=now_iso)
        dispatch_event_email(
            conn,
            user_id=user_id,
            event_type="verification_result",
            event_key=f"dva_active:{user_id}:{acct_num}",
            details={
                "kycStatus": "approved",
                "maskedAccountNumber": mask_account_number(acct_num),
            },
            is_mandatory=True,
        )
        return {"matched": True, "userId": user_id, **result}

    if event_name in {"dedicatedaccount.assign.failed", "customeridentification.failed"}:
        reason = (
            str(data.get("reason") or data.get("message") or "").strip()
            or "Dedicated account assignment failed verification."
        )
        conn.execute(
            "UPDATE users SET dva_status = 'failed', dva_failure_reason = ? WHERE id = ?",
            (reason, user_id),
        )
        from .notifications_service import create_notification

        create_notification(
            conn,
            user_id=user_id,
            title="Receiving Account Failed",
            event_type="account.alert",
            message=f"Receiving account setup failed: {reason}",
            action_label="Retry Setup",
            action_path="/dashboard",
            created_at=now_iso,
        )
        return {"matched": True, "userId": user_id, "dvaStatus": "failed", "reason": reason}

    if event_name == "customeridentification.success":
        return {"matched": True, "userId": user_id, "identified": True}

    return {"matched": True, "userId": user_id}


def ensure_transfer_recipient(conn: sqlite3.Connection, *, beneficiary_row: sqlite3.Row | dict) -> str:
    """Create or return cached Paystack transfer recipient code for a beneficiary."""
    ben = dict(beneficiary_row)
    existing_code = (ben.get("paystack_recipient_code") or "").strip()
    if existing_code:
        return existing_code

    banks = list_supported_banks(conn)
    matched = find_bank_match(
        banks,
        bank_code=(ben.get("bank_code") or "").strip(),
        bank_name=(ben.get("bank_name") or "").strip(),
    )
    bank_code = matched["code"] if matched else (ben.get("bank_code") or "").strip()
    if not bank_code:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Unable to determine Paystack bank code for {ben['bank_name']}.",
        )

    body = {
        "type": "nuban",
        "name": ben["name"],
        "account_number": ben["account_number"],
        "bank_code": bank_code,
        "currency": "NGN",
    }
    http_status, payload = _paystack_api_request("POST", "/transferrecipient", body)
    data = payload.get("data") if isinstance(payload, dict) else None
    recipient_code = str(data.get("recipient_code") or "").strip() if isinstance(data, dict) else ""
    if http_status not in (200, 201) or not payload.get("status") or not recipient_code:
        provider_msg = (
            str(payload.get("message") or "").strip() if isinstance(payload, dict) else ""
        ) or "Unable to register Paystack transfer recipient."
        logger.error(
            "Paystack /transferrecipient failed (status=%s, beneficiary_id=%s): %s",
            http_status,
            ben["id"],
            provider_msg,
        )
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=provider_msg)

    conn.execute(
        "UPDATE beneficiaries SET paystack_recipient_code = ?, bank_code = ? WHERE id = ?",
        (recipient_code, bank_code, ben["id"]),
    )
    return recipient_code


def initiate_beneficiary_transfer(
    conn: sqlite3.Connection,
    *,
    beneficiary_row: sqlite3.Row | dict,
    amount_ngn: float,
    reference: str,
    reason: str = "",
) -> dict:
    """Dispatch a single NGN transfer to a saved beneficiary via Paystack Transfers API."""
    amount_kobo = int(round(float(amount_ngn) * 100))
    if amount_kobo <= 0:
        return {
            "ok": False,
            "status": "Failed",
            "transferCode": "",
            "recipientCode": "",
            "providerRef": reference,
            "failureReason": "Transfer amount must be greater than zero.",
        }

    try:
        recipient_code = ensure_transfer_recipient(conn, beneficiary_row=beneficiary_row)
    except HTTPException as exc:
        return {
            "ok": False,
            "status": "Failed",
            "transferCode": "",
            "recipientCode": "",
            "providerRef": reference,
            "failureReason": str(exc.detail or "Failed to create transfer recipient."),
        }

    body = {
        "source": "balance",
        "amount": amount_kobo,
        "recipient": recipient_code,
        "reference": reference,
        "reason": reason or beneficiary_row.get("narration") or f"PaySplit transfer ({reference})",
    }
    try:
        http_status, payload = _paystack_api_request("POST", "/transfer", body)
    except HTTPException as exc:
        return {
            "ok": False,
            "status": "Failed",
            "transferCode": "",
            "recipientCode": recipient_code,
            "providerRef": reference,
            "failureReason": str(exc.detail or "Unable to reach Paystack Transfers API."),
        }

    data = payload.get("data") if isinstance(payload, dict) else None
    if http_status in (200, 201) and isinstance(payload, dict) and payload.get("status") and isinstance(data, dict):
        raw_status = str(data.get("status") or "pending").strip().lower()
        transfer_code = str(data.get("transfer_code") or "").strip()
        provider_ref = str(data.get("reference") or reference).strip() or reference
        mapped_status = "Success" if raw_status == "success" else "Pending"
        return {
            "ok": True,
            "status": mapped_status,
            "transferCode": transfer_code,
            "recipientCode": recipient_code,
            "providerRef": provider_ref,
            "failureReason": "",
        }

    provider_msg = (
        str(payload.get("message") or "").strip() if isinstance(payload, dict) else ""
    ) or "Paystack transfer rejected."
    logger.error(
        "Paystack /transfer failed (status=%s, reference=%s): %s",
        http_status,
        reference,
        provider_msg,
    )
    return {
        "ok": False,
        "status": "Failed",
        "transferCode": "",
        "recipientCode": recipient_code,
        "providerRef": reference,
        "failureReason": provider_msg,
    }


def verify_transfer_remote(reference_or_code: str) -> dict:
    """Query Paystack /transfer/verify/{reference} (or /transfer/{code})."""
    clean = reference_or_code.strip()
    if not clean:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Transfer reference is required.",
        )
    encoded = urllib_parse.quote(clean, safe="")
    path = f"/transfer/{encoded}" if clean.startswith("TRF_") else f"/transfer/verify/{encoded}"
    http_status, payload = _paystack_api_request("GET", path)
    data = payload.get("data") if isinstance(payload, dict) else None
    if http_status == 200 and payload.get("status") and isinstance(data, dict):
        return data

    provider_msg = str(payload.get("message") or "").strip() if isinstance(payload, dict) else ""
    logger.error("Paystack %s failed (status=%s): %s", path, http_status, provider_msg)
    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=provider_msg or "Unable to verify transfer status with Paystack.",
    )


def apply_transfer_settlement_result(
    conn: sqlite3.Connection,
    *,
    txn_row: sqlite3.Row | dict,
    outcome: str,
    reason: str = "",
    transfer_code: str = "",
    provider_ref: str = "",
) -> dict:
    """Idempotently settle or reverse a Paystack beneficiary payout transaction."""
    txn = dict(txn_row)
    txn_id = int(txn["id"])
    user_id = int(txn["user_id"])
    previous_status = txn["status"]
    amount = float(txn["amount"])
    fee_amount = float(txn.get("fee_amount") or 0.0)
    now_iso = utc_iso()
    from .split_service import recalculate_execution_status

    if outcome == "Success":
        if previous_status == "Success":
            return {"status": "Success", "alreadyProcessed": True, "transactionId": txn_id}

        conn.execute(
            """
            UPDATE transactions
            SET status = 'Success',
                failure_reason = '',
                transfer_code = COALESCE(NULLIF(?, ''), transfer_code),
                provider_ref = COALESCE(NULLIF(?, ''), provider_ref)
            WHERE id = ?
            """,
            (transfer_code, provider_ref, txn_id),
        )
        if txn.get("beneficiary_id"):
            conn.execute(
                """
                UPDATE beneficiaries
                SET total_allocated = total_allocated + ?, updated_at = ?
                WHERE id = ?
                """,
                (amount, now_iso, txn["beneficiary_id"]),
            )
        conn.execute(
            """
            UPDATE split_execution_items
            SET status = 'Success', allocated_amount = ?, reason = ''
            WHERE transaction_id = ?
            """,
            (amount, txn_id),
        )
        if txn.get("execution_id"):
            recalculate_execution_status(conn, int(txn["execution_id"]))
        dispatch_event_email(
            conn,
            user_id=user_id,
            event_type="disbursement_receipt",
            event_key=f"disbursement_settled:{txn['reference']}",
            details={
                "amount": amount,
                "destination": txn["destination"],
                "reference": txn["reference"],
            },
            preference_key="email-disbursement-receipt",
        )
        return {"status": "Success", "alreadyProcessed": False, "transactionId": txn_id}

    # outcome in {"Failed", "Reversed"}
    if previous_status == "Failed":
        return {"status": "Failed", "alreadyProcessed": True, "transactionId": txn_id}

    clean_reason = reason.strip() or (
        "Transfer reversed by Paystack." if outcome == "Reversed" else "Transfer failed at Paystack."
    )
    refund_total = round(amount + fee_amount, 2)
    is_test_flag = bool(txn.get("is_test"))
    conn.execute(
        """
        UPDATE transactions
        SET status = 'Failed',
            failure_reason = ?,
            transfer_code = COALESCE(NULLIF(?, ''), transfer_code)
        WHERE id = ?
        """,
        (clean_reason, transfer_code, txn_id),
    )
    if txn.get("beneficiary_id"):
        record_balanced_journal(
            conn,
            journal_ref=f"{txn['reference']}-REV",
            user_id=user_id,
            transaction_id=txn_id,
            execution_id=txn.get("execution_id"),
            debit_account_type="external_payout",
            debit_account_id=txn["beneficiary_id"],
            credit_account_type="salary_account",
            credit_account_id=user_id,
            amount=amount,
            description=f"Reversal for failed/reversed transfer {txn['reference']}: {clean_reason}",
            is_test=is_test_flag,
            created_at=now_iso,
        )
        if fee_amount > 0:
            record_balanced_journal(
                conn,
                journal_ref=f"{txn['reference']}-REV-FEE",
                user_id=user_id,
                transaction_id=txn_id,
                execution_id=txn.get("execution_id"),
                debit_account_type="platform_fees",
                debit_account_id="paysplit_fees",
                credit_account_type="salary_account",
                credit_account_id=user_id,
                amount=fee_amount,
                description=f"Fee refund for failed transfer {txn['reference']}",
                is_test=is_test_flag,
                created_at=now_iso,
            )
    conn.execute(
        "UPDATE salary_profiles SET salary_balance = salary_balance + ?, updated_at = ? WHERE user_id = ?",
        (refund_total, now_iso, user_id),
    )
    if previous_status == "Success" and txn.get("beneficiary_id"):
        conn.execute(
            """
            UPDATE beneficiaries
            SET total_allocated = MAX(0, total_allocated - ?), updated_at = ?
            WHERE id = ?
            """,
            (amount, now_iso, txn["beneficiary_id"]),
        )
    conn.execute(
        """
        UPDATE split_execution_items
        SET status = ?, allocated_amount = 0, reason = ?
        WHERE transaction_id = ?
        """,
        (
            "Failed — Transfer Reversed" if outcome == "Reversed" else "Failed — Transfer Failed",
            clean_reason,
            txn_id,
        ),
    )
    if txn.get("execution_id"):
        recalculate_execution_status(conn, int(txn["execution_id"]), refund_amount=refund_total)
    from .notifications_service import create_admin_notifications, create_notification

    create_notification(
        conn,
        user_id=user_id,
        title="Transfer Reversed / Failed",
        event_type="account.alert",
        message=f"Payout {txn['reference']} to {txn['recipient_label']} did not settle and ₦{refund_total:,.2f} was returned to your salary balance.",
        action_label="View Transaction",
        action_path="/dashboard/transactions",
        created_at=now_iso,
    )
    create_admin_notifications(
        conn,
        title="Payout Settlement Alert",
        event_type="account.alert",
        message=f"Transfer {txn['reference']} settled as {outcome}; ₦{refund_total:,.2f} refunded.",
        action_label="Open Ledger",
        action_path="/admin/transactions",
        created_at=now_iso,
    )
    dispatch_event_email(
        conn,
        user_id=user_id,
        event_type="failed_transfer_alert",
        event_key=f"transfer_failed:{txn['reference']}:{outcome}",
        details={
            "destination": txn["destination"],
            "reason": clean_reason,
            "reference": txn["reference"],
        },
        preference_key="email-failed-transfer",
    )
    return {"status": "Failed", "alreadyProcessed": False, "transactionId": txn_id}


def process_transfer_webhook(conn: sqlite3.Connection, event_name: str, data: dict) -> dict:
    """Handle Paystack transfer.success, transfer.failed, and transfer.reversed events."""
    ref = str(data.get("reference") or "").strip()
    transfer_code = str(data.get("transfer_code") or "").strip()
    txn = None
    if ref or transfer_code:
        txn = conn.execute(
            """
            SELECT * FROM transactions
            WHERE (? != '' AND (reference = ? OR provider_ref = ?))
               OR (? != '' AND transfer_code = ?)
            ORDER BY id DESC LIMIT 1
            """,
            (ref, ref, ref, transfer_code, transfer_code),
        ).fetchone()
    if not txn:
        logger.warning(
            "Paystack %s unmatched reference=%s transfer_code=%s",
            event_name,
            ref,
            transfer_code,
        )
        return {"matched": False, "event": event_name}

    outcome = {
        "transfer.success": "Success",
        "transfer.failed": "Failed",
        "transfer.reversed": "Reversed",
    }.get(event_name, "Failed")
    reason = str(data.get("reason") or data.get("gateway_response") or "").strip()
    result = apply_transfer_settlement_result(
        conn,
        txn_row=txn,
        outcome=outcome,
        reason=reason,
        transfer_code=transfer_code,
        provider_ref=ref,
    )
    return {"matched": True, "event": event_name, "userId": int(txn["user_id"]), **result}
