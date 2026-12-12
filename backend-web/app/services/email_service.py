import html
import logging
import re
import sys
import requests

from .. import config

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
        "heading": "Confirm your email address",
        "intro": "Use the 6-digit verification code below to activate your PaySplit account:",
    },
    "reset": {
        "subject": "Reset your PaySplit password",
        "heading": "Password reset code",
        "intro": "Use the 6-digit code below to reset your PaySplit password:",
    },
    "kyc": {
        "subject": "Your PaySplit identity verification code",
        "heading": "Identity verification code",
        "intro": "Use the 6-digit code below to complete your PaySplit identity check:",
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
    safe_greeting = html.escape(greeting)
    safe_heading = html.escape(copy["heading"])
    safe_intro = html.escape(copy["intro"])
    safe_code = html.escape(otp_code)
    safe_url = html.escape(frontend_url)

    text_body = (
        f"{greeting}\n\n"
        f"{copy['intro']}\n\n"
        f"{otp_code}\n\n"
        f"This code expires in 15 minutes.\n"
        f"Open PaySplit: {frontend_url}\n\n"
        "If you did not request this code, you can safely ignore this email."
    )

    html_body = f"""\
<!doctype html>
<html>
  <body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#101828;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #eaecf0;border-radius:16px;padding:32px;">
      <tr>
        <td>
          <p style="margin:0 0 8px;font-size:14px;font-weight:600;color:#33a7f5;">PaySplit</p>
          <h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#101828;">{safe_heading}</h1>
          <p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#475467;">{safe_greeting}</p>
          <p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#475467;">{safe_intro}</p>
          <div style="margin:0 0 20px;padding:16px 20px;background:#f2f8fd;border:1px solid #d1e9ff;border-radius:12px;text-align:center;">
            <span style="font-size:30px;font-weight:700;letter-spacing:8px;color:#0b3f6c;">{safe_code}</span>
          </div>
          <p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#667085;">
            This verification code expires in 15 minutes.
          </p>
          <p style="margin:0;font-size:13px;line-height:1.5;color:#667085;">
            Returning to PaySplit? <a href="{safe_url}" style="color:#33a7f5;text-decoration:none;font-weight:600;">Open PaySplit</a>
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>"""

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
    """Render subject, HTML, and plain-text copy for FR-24 transactional events."""
    greeting = f"Hi {recipient_name.strip()}," if recipient_name.strip() else "Hello,"
    if event_type == "welcome":
        subject = "Welcome to PaySplit"
        heading = "Your PaySplit account is active"
        summary = (
            "Your email address is verified. Complete your KYC onboarding to unlock your "
            "dedicated salary collection account and automated split rules."
        )
    elif event_type == "verification_result":
        kyc_status = str(details.get("kycStatus", "approved")).replace("_", " ").title()
        masked_acct = details.get("maskedAccountNumber") or "Pending"
        rejection_reason = (details.get("rejectionReason") or "").strip()
        subject = f"PaySplit KYC Verification Update: {kyc_status}"
        heading = f"Identity verification: {kyc_status}"
        if kyc_status.lower() == "approved":
            summary = f"Your verification status is now {kyc_status}. Dedicated salary account: {masked_acct}."
        elif kyc_status.lower() in {"rejected", "action required", "reverification required"} and rejection_reason:
            summary = f"Your verification requires attention ({kyc_status}): {rejection_reason}. Sign in to update and resubmit your details."
        else:
            summary = f"Your verification status is now {kyc_status}. Sign in to review your next step."
    elif event_type == "salary_received":
        amount = float(details.get("amount") or 0)
        source = details.get("sourceLabel") or "Employer"
        pay_id = details.get("payId") or ""
        subject = f"Salary Received: ₦{amount:,.2f}"
        heading = "Confirmed salary deposit received"
        summary = (
            f"₦{amount:,.2f} from {source} (Ref: {pay_id}) has been credited and queued for your split rules."
        )
    elif event_type == "disbursement_receipt":
        amount = float(details.get("amount") or 0)
        dest = details.get("destination") or "Destination"
        ref = details.get("reference") or ""
        subject = f"PaySplit Receipt: ₦{amount:,.2f} to {dest}"
        heading = "Split disbursement receipt"
        summary = f"₦{amount:,.2f} was successfully sent to {dest} (Ref: {ref})."
    elif event_type == "failed_transfer_alert":
        dest = details.get("destination") or "Destination"
        reason = details.get("reason") or "Transfer could not be completed."
        ref = details.get("reference") or ""
        subject = f"PaySplit Transfer Alert: {dest}"
        heading = "Action or attention needed on split rule"
        summary = f"{dest} ({ref}): {reason}"
    else:  # monthly_summary
        submitted = float(details.get("submittedAmount") or 0)
        wallets_total = float(details.get("walletsTotal") or 0)
        ben_total = float(details.get("beneficiariesTotal") or 0)
        remaining = float(details.get("remainingAmount") or 0)
        status_label = details.get("status") or "Completed"
        subject = "Your PaySplit Salary Split Summary"
        heading = f"Salary Split Summary ({status_label})"
        summary = (
            f"Processed ₦{submitted:,.2f}: ₦{wallets_total:,.2f} to Wallets, "
            f"₦{ben_total:,.2f} to Beneficiaries, and ₦{remaining:,.2f} retained in your salary account."
        )

    safe_greeting = html.escape(greeting)
    safe_heading = html.escape(heading)
    safe_summary = html.escape(summary)
    safe_url = html.escape(frontend_url)

    text_body = (
        f"{greeting}\n\n"
        f"{summary}\n\n"
        f"Open PaySplit: {frontend_url}\n"
    )
    html_body = f"""\
<!doctype html>
<html>
  <body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#101828;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #eaecf0;border-radius:16px;padding:32px;">
      <tr>
        <td>
          <p style="margin:0 0 8px;font-size:14px;font-weight:600;color:#33a7f5;">PaySplit</p>
          <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#101828;">{safe_heading}</h1>
          <p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#475467;">{safe_greeting}</p>
          <p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#475467;">{safe_summary}</p>
          <p style="margin:0;font-size:13px;line-height:1.5;color:#667085;">
            <a href="{safe_url}" style="color:#33a7f5;text-decoration:none;font-weight:600;">View in PaySplit &rarr;</a>
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>"""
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
