import json
import logging
from fastapi import APIRouter, Header, HTTPException, Request, status

from ..database import db_session
from ..services.paystack_service import (
    process_dva_webhook,
    process_successful_charge,
    process_transfer_webhook,
    verify_paystack_signature,
)
from ..services.realtime_service import publish_admin_event, publish_user_event

logger = logging.getLogger("paysplit.paystack")
router = APIRouter(tags=["webhooks"])

DVA_EVENTS = {
    "dedicatedaccount.assign.success",
    "dedicatedaccount.assign.failed",
    "customeridentification.success",
    "customeridentification.failed",
}
TRANSFER_EVENTS = {
    "transfer.success",
    "transfer.failed",
    "transfer.reversed",
}


@router.post("/webhooks/paystack")
async def paystack_webhook(
    request: Request,
    x_paystack_signature: str | None = Header(default=None, alias="x-paystack-signature"),
):
    raw_body = await request.body()
    if not verify_paystack_signature(raw_body, x_paystack_signature):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Paystack webhook signature.",
        )

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Malformed JSON webhook payload.",
        ) from exc

    event_name = str(payload.get("event") or "").strip().lower()
    data = payload.get("data") if isinstance(payload.get("data"), dict) else {}

    if event_name == "charge.success":
        with db_session(immediate=True) as conn:
            result = process_successful_charge(conn, data)
        if not result.get("alreadyProcessed") and result.get("userId"):
            target_user_id = int(result["userId"])
            publish_user_event(
                target_user_id,
                "payment.received",
                data={
                    "reference": result["reference"],
                    "amount": result["amount"],
                    "executionId": result["executionId"],
                },
            )
            publish_user_event(
                target_user_id,
                "split.executed",
                data={
                    "executionId": result["executionId"],
                    "reference": result["reference"],
                },
            )
        return {
            "received": True,
            "event": event_name,
            "reference": result["reference"],
            "alreadyProcessed": result["alreadyProcessed"],
            "executionId": result["executionId"],
        }

    if event_name in DVA_EVENTS:
        with db_session(immediate=True) as conn:
            result = process_dva_webhook(conn, event_name, data)
        if result.get("matched") and result.get("userId"):
            publish_user_event(
                int(result["userId"]),
                "kyc.updated",
                data={"event": event_name, "dvaStatus": result.get("dvaStatus")},
            )
        return {"received": True, **result}

    if event_name in TRANSFER_EVENTS:
        with db_session(immediate=True) as conn:
            result = process_transfer_webhook(conn, event_name, data)
        if result.get("matched") and not result.get("alreadyProcessed"):
            if result.get("userId"):
                publish_user_event(
                    int(result["userId"]),
                    "split.executed",
                    data={"event": event_name, "transactionId": result.get("transactionId")},
                )
            else:
                publish_admin_event(
                    "data.changed",
                    data={"event": event_name, "transactionId": result.get("transactionId")},
                )
        return {"received": True, **result}

    logger.info("Ignored unhandled Paystack webhook event=%s", event_name or "<empty>")
    return {"received": True, "event": event_name}
