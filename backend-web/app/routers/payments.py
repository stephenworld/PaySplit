from fastapi import APIRouter, Depends, HTTPException, Request, status

from .. import config
from ..database import db_session
from ..helpers import serialize_user, utc_iso
from ..schemas import DvaProvisionRequest, PaystackInitializeRequest
from ..security import get_current_user, require_financial_eligibility
from ..services.activity_service import log_user_activity
from ..services.paystack_service import (
    get_shared_account_info,
    initialize_checkout_transaction,
    list_available_dva_providers,
    parse_metadata,
    process_successful_charge,
    provision_user_dva,
    verify_checkout_transaction_remote,
)
from ..services.realtime_service import publish_user_event

router = APIRouter(prefix="/payments", tags=["payments"])


@router.get("/shared-account")
def get_shared_receiving_account(current_user: dict = Depends(get_current_user)):
    return {"sharedPaystackAccount": get_shared_account_info()}


@router.get("/dva/providers")
def get_dva_providers(current_user: dict = Depends(get_current_user)):
    return {
        "dedicatedEnabled": config.is_dedicated_dva_enabled(),
        "providers": list_available_dva_providers() if config.PAYSTACK_SECRET_KEY else [],
    }


@router.post("/dva/provision")
def provision_dedicated_virtual_account(
    payload: DvaProvisionRequest | None = None,
    current_user: dict = Depends(require_financial_eligibility),
):
    if not config.is_dedicated_dva_enabled():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Dedicated Virtual Account provisioning is disabled while PAYSTACK_DVA_MODE is set to shared.",
        )

    preferred_bank = payload.preferred_bank if payload else None
    with db_session() as conn:
        dva_result = provision_user_dva(
            conn,
            user_id=int(current_user["id"]),
            preferred_bank=preferred_bank,
            raise_on_error=True,
        )
        updated_user = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (current_user["id"],),
        ).fetchone()
    publish_user_event(int(current_user["id"]), "kyc.updated", data={"source": "dva_provision"})
    return {"user": serialize_user(updated_user), "dva": dva_result}


@router.post("/initialize")
def initialize_paystack_payment(
    payload: PaystackInitializeRequest,
    request: Request = None,
    current_user: dict = Depends(get_current_user),
):
    with db_session() as conn:
        result = initialize_checkout_transaction(
            conn,
            user=current_user,
            amount=payload.amount,
            callback_url=payload.callback_url,
        )
        log_user_activity(
            conn,
            user_id=int(current_user["id"]),
            category="payments_splits",
            action="payment.initialized",
            description=f"Initialized Paystack deposit of ₦{float(payload.amount):,.2f} ({result['reference']})",
            metadata={"reference": result["reference"], "amount": float(payload.amount)},
            request=request,
        )
    return result


@router.get("/verify/{reference}")
def verify_paystack_payment(
    reference: str,
    current_user: dict = Depends(get_current_user),
):
    clean_ref = reference.strip()
    user_id = int(current_user["id"])

    with db_session() as conn:
        existing = conn.execute(
            "SELECT * FROM paystack_payments WHERE reference = ?",
            (clean_ref,),
        ).fetchone()
        if existing and int(existing["user_id"]) != user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This payment reference belongs to another account.",
            )
        if existing and existing["status"] == "success" and existing["execution_id"] is not None:
            return {
                "status": "success",
                "reference": clean_ref,
                "userId": user_id,
                "amount": float(existing["amount"]),
                "currency": existing["currency"] or "NGN",
                "alreadyProcessed": True,
                "executionId": existing["execution_id"],
                "execution": None,
            }

    charge_data = verify_checkout_transaction_remote(clean_ref)
    tx_status = str(charge_data.get("status") or "pending").strip().lower()

    if tx_status == "success":
        with db_session(immediate=True) as conn:
            metadata = parse_metadata(charge_data.get("metadata"))
            if metadata.get("user_id") is not None:
                if str(metadata.get("user_id")).strip() != str(user_id):
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="This payment reference belongs to another account.",
                    )
            charge_result = process_successful_charge(conn, charge_data)
        if not charge_result.get("alreadyProcessed"):
            publish_user_event(
                user_id,
                "payment.received",
                data={
                    "reference": charge_result.get("reference"),
                    "amount": charge_result.get("amount"),
                    "executionId": charge_result.get("executionId"),
                },
            )
            publish_user_event(
                user_id,
                "split.executed",
                data={
                    "executionId": charge_result.get("executionId"),
                    "reference": charge_result.get("reference"),
                },
            )
        return charge_result

    now_iso = utc_iso()
    with db_session() as conn:
        conn.execute(
            """
            UPDATE paystack_payments
            SET status = ?, updated_at = ?
            WHERE reference = ? AND user_id = ? AND status != 'success'
            """,
            (tx_status, now_iso, clean_ref, user_id),
        )

    return {
        "status": tx_status,
        "reference": clean_ref,
        "userId": user_id,
        "amount": round(float(charge_data.get("amount") or 0) / 100.0, 2),
        "currency": str(charge_data.get("currency") or "NGN").upper(),
        "alreadyProcessed": False,
        "message": str(
            charge_data.get("gateway_response")
            or f"Payment status is '{tx_status}'."
        ),
    }
