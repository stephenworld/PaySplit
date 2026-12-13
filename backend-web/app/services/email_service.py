import logging
import re
import sys
import requests

from .. import config
from ..templates.email_layout import render_email_layout

_EMAIL_REGEX = re.compile(r"^[^@\s\"'<>]+@[^@\s\"'<>]+\.[^@\s\"'<>]+$")

logger = logging.getLogger("paysplit.email")
if not logger.handlers:
    _handler = logging.StreamHandler(sys.stdout)
    _handler.setFormatter(
        logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")
    )
    logger.addHandler(_handler)
    logger.setLevel(logging.INFO)
    logger.propagate = False


class EmailDeliveryError(Exception):
    """Raised when transactional email delivery fails or is misconfigured."""

    def __init__(self, detail: str, status_code: int = 502):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


OTP_EMAIL_COPY = {
    "signup": {
        "subject": "Verify your PaySplit account",
        "category": "Account Verification",
        "heading": "Confirm your email address",
        "intro": "Use the 6-digit verification code below to activate your PaySplit account and get started.",
        "action_label": "Email Verification",
        "cta_label": "Open PaySplit",
        "cta_path": "",
        "security_note": "If you did not create a PaySplit account, you can safely ignore this message.",
    },
    "reset": {
        "subject": "Reset your PaySplit password",
        "category": "Account Security",
        "heading": "Password reset verification code",
        "intro": "We received a request to reset your PaySplit password. Enter the 6-digit code below to continue.",
        "action_label": "Password Reset",
        "cta_label": "Return to PaySplit",
        "cta_path": "",
        "security_note": "Never share this verification code with anyone. If you did not request a reset, secure your account immediately.",
    },
    "kyc": {
        "subject": "Your PaySplit identity verification code",
        "category": "KYC Verification",
        "heading": "Identity verification code",
        "intro": "Enter the 6-digit code below to verify your identity during PaySplit onboarding.",
        "action_label": "KYC Confirmation",
        "cta_label": "Continue Onboarding",
        "cta_path": "/dashboard/onboarding",
        "security_note": "If you did not start identity verification, please contact support@paysplit.app immediately.",
    },
}


def is_valid_email(value: str) -> bool:
    """Return True when value looks like a syntactically valid email address."""
    return bool(value and _EMAIL_REGEX.match(value.strip()))


def validate_email_config() -> list[str]:
    """Return a list of configuration errors preventing Brevo email delivery."""
    issues = []
    api_key = config.BREVO_API_KEY.strip()
    if not api_key:
        issues.append("BREVO_API_KEY is missing")
    elif api_key.startswith("xsmtpsib-"):
        issues.append(
            "BREVO_API_KEY appears to be a Brevo SMTP key (xsmtpsib-); use a Brevo v3 API key (xkeysib-)"
        )
    if not is_valid_email(config.EMAIL_FROM):
        issues.append("EMAIL_FROM is missing or not a valid email address")
    if not config.BREVO_API_URL.startswith("https://") and not config.is_dev_env():
        issues.append("BREVO_API_URL must use https:// in production")
    return issues


def _render_otp_email(
    *,
    recipient_name: str,
    otp_code: str,
    purpose: str,
    frontend_url: str,
) -> tuple[str, str, str]:
    copy = OTP_EMAIL_COPY.get(purpose, OTP_EMAIL_COPY["signup"])
    greeting = f"Hi {recipient_name.strip()}," if recipient_name.strip() else "Hello,"
    base_url = frontend_url.rstrip("/")
    cta_url = f"{base_url}{copy['cta_path']}" if copy["cta_path"] else base_url
    html_body, text_body = render_email_layout(
        category=copy["category"],
        heading=copy["heading"],
        preheader=f"Your PaySplit verification code is {otp_code}. Valid for 15 minutes.",
        greeting=greeting,
        paragraphs=[copy["intro"]],
        otp_code=otp_code,
        otp_note="This verification code expires in 15 minutes.",
        detail_rows=[
            ("Verification Type", copy["action_label"]),
            ("Validity Window", "15 minutes"),
        ],
        cta_label=copy["cta_label"],
        cta_url=cta_url,
        security_note=copy["security_note"],
    )
    return copy["subject"], html_body, text_body


def _post_brevo_email(
    *,
    to_email: str,
    recipient_name: str,
    subject: str,
    html_body: str,
    text_body: str,
    purpose: str,
    raise_on_failure: bool = True,
) -> bool:
    """Send a single email through Brevo's HTTPS transactional API."""
    target_email = (to_email or "").strip()
    is_prod = not config.is_dev_env()

    if not is_valid_email(target_email):
        logger.warning(
            "Skipping email dispatch for invalid/non-email target (purpose=%s, target=%s)",
            purpose,
            target_email,
        )
        if raise_on_failure and is_prod and purpose in {"signup", "reset"}:
            raise EmailDeliveryError(
                "Please enter a valid email address to receive your verification code.",
                status_code=422,
            )
        return False

    config_issues = validate_email_config()
    if config_issues:
        issues_str = "; ".join(config_issues)
        if is_prod:
            logger.error(
                "Brevo email service misconfigured in %s; %s (purpose=%s, to=%s)",
                config.PAYSPLIT_ENV,
                issues_str,
                purpose,
                target_email,
            )
            if raise_on_failure:
                raise EmailDeliveryError(
                    "Email verification service is not properly configured on the server.",
                    status_code=503,
                )
            return False
        logger.info(
            "Brevo email skipped in %s environment (%s; purpose=%s, to=%s)",
            config.PAYSPLIT_ENV,
            issues_str,
            purpose,
            target_email,
        )
        return False

    payload = {
        "sender": {
            "name": config.EMAIL_FROM_NAME,
            "email": config.EMAIL_FROM,
        },
        "to": [
            {
                "email": target_email,
                "name": recipient_name.strip() or target_email,
            }
        ],
        "subject": subject,
        "htmlContent": html_body,
        "textContent": text_body,
    }
    headers = {
        "api-key": config.BREVO_API_KEY,
        "accept": "application/json",
        "content-type": "application/json",
    }

    try:
        response = requests.post(
            config.BREVO_API_URL,
            json=payload,
            headers=headers,
            timeout=(5, 10),
        )
    except requests.RequestException as exc:
        logger.error(
            "Brevo request failed (purpose=%s, to=%s, error=%s)",
            purpose,
            target_email,
            exc,
        )
        if raise_on_failure:
            raise EmailDeliveryError(
                "Could not reach the email delivery provider. Please try again shortly.",
                status_code=502,
            ) from exc
        return False

    if response.status_code >= 400:
        logger.error(
            "Brevo API error (status=%s, purpose=%s, to=%s, from=%s, body=%s)",
            response.status_code,
            purpose,
            target_email,
            config.EMAIL_FROM,
            response.text[:500],
        )
        if raise_on_failure:
            raise EmailDeliveryError(
                "Unable to deliver verification email right now. Please try again later.",
                status_code=502,
            )
        return False

    message_id = None
    try:
        message_id = response.json().get("messageId")
    except ValueError:
        pass

    logger.info(
        "Brevo email sent (status=%s, purpose=%s, to=%s, messageId=%s)",
        response.status_code,
        purpose,
        target_email,
        message_id,
    )
    return True


def send_otp_email(
    *,
    to_email: str,
    otp_code: str,
    purpose: str = "signup",
    recipient_name: str = "",
) -> bool:
    """Send an OTP verification email through Brevo's HTTPS transactional API."""
    subject, html_body, text_body = _render_otp_email(
        recipient_name=recipient_name,
        otp_code=otp_code,
        purpose=purpose,
        frontend_url=config.get_frontend_url(),
    )
    return _post_brevo_email(
        to_email=to_email,
        recipient_name=recipient_name,
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        purpose=purpose,
        raise_on_failure=True,
    )


def render_event_email(
    *,
    event_type: str,
    recipient_name: str,
    details: dict,
    frontend_url: str,
) -> tuple[str, str, str]:
    """Render subject, HTML, and plain-text copy for transactional events."""
    greeting = f"Hi {recipient_name.strip()}," if recipient_name.strip() else "Hello,"
    base_url = frontend_url.rstrip("/")

    category = "Notification"
    status_badge: str | None = None
    detail_rows: list[tuple[str, str]] = []
    breakdown_rows: list[dict] = []
    breakdown_title = "Split Execution Breakdown"
    cta_label = "Open Dashboard"
    cta_url = f"{base_url}/dashboard"
    security_note = (
        "This is an automated account update from PaySplit. If something looks unexpected, contact support@paysplit.app."
    )

    if event_type == "welcome":
        subject = "Welcome to PaySplit"
        category = "Account Active"
        status_badge = "Verified"
        heading = "Your PaySplit account is active"
        preheader = "Your email is verified. Complete onboarding to unlock automated salary splitting."
        paragraphs = [
            "Your email address has been confirmed and your PaySplit workspace is ready.",
            "Complete your KYC onboarding next to unlock automated salary splits across your wallets and external beneficiaries.",
        ]
        cta_label = "Complete Onboarding"
        cta_url = f"{base_url}/dashboard/onboarding"
    elif event_type == "verification_result":
        kyc_status = str(details.get("kycStatus", "approved")).replace("_", " ").title()
        masked_acct = details.get("maskedAccountNumber") or "Pending"
        rejection_reason = (details.get("rejectionReason") or "").strip()
        subject = f"PaySplit KYC Verification Update: {kyc_status}"
        category = "KYC Update"
        status_badge = kyc_status
        heading = f"Identity verification: {kyc_status}"
        detail_rows = [
            ("Verification Status", kyc_status),
            ("Salary Collection Account", masked_acct),
        ]
        if kyc_status.lower() == "approved":
            preheader = f"Your PaySplit KYC verification is approved. Account: {masked_acct}."
            paragraphs = [
                "Great news—your identity verification has been approved and full PaySplit features are now unlocked.",
            ]
            cta_label = "Go to Dashboard"
            cta_url = f"{base_url}/dashboard"
        elif kyc_status.lower() in {"rejected", "action required", "reverification required"}:
            preheader = f"Action needed on your PaySplit KYC verification ({kyc_status})."
            if rejection_reason:
                detail_rows.append(("Review Note", rejection_reason))
            paragraphs = [
                f"Your verification requires attention ({kyc_status}).",
                "Sign in to review the feedback above and resubmit your details.",
            ]
            cta_label = "Review & Resubmit"
            cta_url = f"{base_url}/dashboard/onboarding"
        else:
            preheader = f"Your PaySplit KYC status is currently {kyc_status}."
            paragraphs = [
                f"Your verification status has been updated to {kyc_status}.",
                "Sign in anytime to track progress or review your onboarding checklist.",
            ]
            cta_label = "View Status"
            cta_url = f"{base_url}/dashboard/onboarding"
    elif event_type == "salary_received":
        amount = float(details.get("amount") or 0)
        source = details.get("sourceLabel") or "Employer"
        pay_id = details.get("payId") or ""
        split_items = details.get("splitItems") or []
        subject = f"Salary Received: ₦{amount:,.2f}"
        category = "Deposit Received"
        status_badge = str(details.get("status") or "Confirmed")
        heading = "Confirmed salary deposit received"
        preheader = f"₦{amount:,.2f} from {source} (Ref: {pay_id}) was credited to PaySplit."
        paragraphs = [
            f"A confirmed salary deposit from {source} has been credited and processed through your active split rules.",
        ]
        detail_rows = [
            ("Gross Deposit", f"₦{amount:,.2f}"),
            ("Source", source),
            ("Reference", pay_id or "—"),
        ]
        if details.get("remainingAmount") is not None:
            detail_rows.append(
                ("Retained in Salary Account", f"₦{float(details['remainingAmount']):,.2f}")
            )
        breakdown_rows = split_items
        cta_label = "View Transaction"
        cta_url = f"{base_url}/dashboard/transactions"
    elif event_type == "admin_salary_payout":
        amount = float(details.get("amount") or 0)
        source = details.get("sourceLabel") or "Payroll Disbursement"
        pay_id = details.get("payId") or ""
        status_label = str(details.get("status") or "Completed")
        remaining = float(details.get("remainingAmount") or 0)
        date_label = str(details.get("date") or "")
        split_items = details.get("splitItems") or []
        subject = f"PaySplit Salary Payout: ₦{amount:,.2f} ({pay_id})"
        category = "Salary Payout"
        status_badge = status_label
        heading = "Your salary payout has been processed"
        preheader = f"₦{amount:,.2f} salary payout ({pay_id}) processed and split across your rules."
        paragraphs = [
            f"A salary disbursement of ₦{amount:,.2f} from {source} has been executed on your PaySplit account.",
        ]
        detail_rows = [
            ("Gross Salary Paid", f"₦{amount:,.2f}"),
            ("Payroll Source", source),
            ("Payout Reference", pay_id or "—"),
            ("Retained Balance", f"₦{remaining:,.2f}"),
        ]
        if date_label:
            detail_rows.append(("Processed At", date_label))
        breakdown_rows = split_items
        cta_label = "View Payout Receipt"
        cta_url = f"{base_url}/dashboard/transactions"
    elif event_type == "disbursement_receipt":
        amount = float(details.get("amount") or 0)
        dest = details.get("destination") or "Destination"
        ref = details.get("reference") or ""
        subject = f"PaySplit Receipt: ₦{amount:,.2f} to {dest}"
        category = "Payment Receipt"
        status_badge = "Completed"
        heading = "Split disbursement receipt"
        preheader = f"₦{amount:,.2f} was sent to {dest} (Ref: {ref})."
        paragraphs = [
            f"Your automated split transfer to {dest} completed cleanly.",
        ]
        detail_rows = [
            ("Amount Sent", f"₦{amount:,.2f}"),
            ("Destination", dest),
            ("Reference", ref or "—"),
            ("Settlement Status", "Completed"),
        ]
        cta_label = "View Transaction"
        cta_url = f"{base_url}/dashboard/transactions"
    elif event_type == "failed_transfer_alert":
        dest = details.get("destination") or "Destination"
        reason = details.get("reason") or "Transfer could not be completed."
        ref = details.get("reference") or ""
        subject = f"PaySplit Transfer Alert: {dest}"
        category = "Transfer Alert"
        status_badge = "Failed"
        heading = "Action needed on split transfer"
        preheader = f"Transfer to {dest} ({ref}) did not complete: {reason}"
        paragraphs = [
            "A scheduled split payout could not be settled and requires your review.",
        ]
        detail_rows = [
            ("Destination", dest),
            ("Reference", ref or "—"),
            ("Failure Reason", reason),
        ]
        cta_label = "Inspect Transactions"
        cta_url = f"{base_url}/dashboard/transactions"
    elif event_type == "support_update":
        ticket_id = details.get("ticketId") or "Support Ticket"
        ticket_subject = details.get("subject") or "Your inquiry"
        status_label = str(details.get("status") or "Updated").replace("_", " ").title()
        admin_response = (details.get("adminResponse") or "").strip()
        subject = f"PaySplit Support Update ({ticket_id}): {status_label}"
        category = "Support Update"
        status_badge = status_label
        heading = f"Support ticket {ticket_id} updated"
        preheader = f"Ticket {ticket_id} ({ticket_subject}) is now {status_label}."
        paragraphs = [
            f'Our support team updated your request "{ticket_subject}".',
        ]
        if admin_response:
            paragraphs.append(f"Support Reply: {admin_response}")
        detail_rows = [
            ("Ticket Reference", ticket_id),
            ("Subject", ticket_subject),
            ("Current Status", status_label),
        ]
        cta_label = "View Ticket"
        cta_url = f"{base_url}/dashboard/profile"
    else:  # monthly_summary
        submitted = float(details.get("submittedAmount") or 0)
        wallets_total = float(details.get("walletsTotal") or 0)
        ben_total = float(details.get("beneficiariesTotal") or 0)
        remaining = float(details.get("remainingAmount") or 0)
        status_label = str(details.get("status") or "Completed")
        split_items = details.get("splitItems") or []
        subject = "Your PaySplit Salary Split Summary"
        category = "Split Summary"
        status_badge = status_label
        heading = f"Salary Split Summary ({status_label})"
        preheader = f"Processed ₦{submitted:,.2f}: ₦{wallets_total:,.2f} to Wallets, ₦{ben_total:,.2f} to Beneficiaries."
        paragraphs = [
            "Here is the summary of how your latest inflow was distributed across your PaySplit rules.",
        ]
        detail_rows = [
            ("Total Processed", f"₦{submitted:,.2f}"),
            ("Allocated to Wallets", f"₦{wallets_total:,.2f}"),
            ("Paid to Beneficiaries", f"₦{ben_total:,.2f}"),
            ("Retained in Salary Account", f"₦{remaining:,.2f}"),
        ]
        breakdown_rows = split_items
        cta_label = "Open Dashboard"
        cta_url = f"{base_url}/dashboard"

    html_body, text_body = render_email_layout(
        category=category,
        heading=heading,
        preheader=preheader,
        greeting=greeting,
        paragraphs=paragraphs,
        status_badge=status_badge,
        detail_rows=detail_rows,
        breakdown_title=breakdown_title,
        breakdown_rows=breakdown_rows,
        cta_label=cta_label,
        cta_url=cta_url,
        security_note=security_note,
    )
    return subject, html_body, text_body


def dispatch_event_email(
    conn,
    *,
    user_id: int,
    event_type: str,
    event_key: str,
    details: dict | None = None,
    preference_key: str | None = None,
    is_mandatory: bool = False,
) -> bool:
    """Non-blocking, idempotent dispatcher for FR-24 transactional email notifications."""
    from datetime import datetime, timezone

    already_sent = conn.execute(
        "SELECT 1 FROM notification_email_logs WHERE user_id = ? AND event_key = ?",
        (user_id, event_key),
    ).fetchone()
    if already_sent:
        return False

    user_row = conn.execute(
        "SELECT email, first_name FROM users WHERE id = ?",
        (user_id,),
    ).fetchone()
    if not user_row or not is_valid_email(user_row["email"]):
        return False

    if preference_key and not is_mandatory:
        pref = conn.execute(
            """
            SELECT enabled FROM notification_preferences
            WHERE user_id = ? AND pref_key = ?
            """,
            (user_id, preference_key),
        ).fetchone()
        if pref is not None and not bool(pref["enabled"]):
            conn.execute(
                """
                INSERT OR IGNORE INTO notification_email_logs (user_id, event_type, event_key, status, created_at)
                VALUES (?, ?, ?, 'opted_out', ?)
                """,
                (user_id, event_type, event_key, datetime.now(timezone.utc).isoformat()),
            )
            return False

    subject, html_body, text_body = render_event_email(
        event_type=event_type,
        recipient_name=user_row["first_name"] or "",
        details=details or {},
        frontend_url=config.get_frontend_url(),
    )
    sent = _post_brevo_email(
        to_email=user_row["email"],
        recipient_name=user_row["first_name"] or "",
        subject=subject,
        html_body=html_body,
        text_body=text_body,
        purpose=event_type,
        raise_on_failure=False,
    )
    conn.execute(
        """
        INSERT OR IGNORE INTO notification_email_logs (user_id, event_type, event_key, status, created_at)
        VALUES (?, ?, ?, ?, ?)
        """,
        (
            user_id,
            event_type,
            event_key,
            "sent" if sent else "skipped_or_failed",
            datetime.now(timezone.utc).isoformat(),
        ),
    )
    return sent
