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


def is_email_configured() -> bool:
    """Return True when Brevo API credentials and a valid sender email are set."""
    return len(validate_email_config()) == 0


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


def send_otp_email(
    *,
    to_email: str,
    otp_code: str,
    purpose: str = "signup",
    recipient_name: str = "",
) -> bool:
    """Send an OTP verification email through Brevo's HTTPS transactional API.

    Returns True when an email was sent via Brevo, or False when unconfigured in
    non-production environments. Raises EmailDeliveryError in production when
    email settings are missing/invalid or when Brevo rejects the request.
    """
    target_email = to_email.strip()
    is_prod = not config.is_dev_env()

    if not is_valid_email(target_email):
        logger.warning(
            "Skipping email dispatch for invalid/non-email target (purpose=%s, target=%s)",
            purpose,
            target_email,
        )
        if is_prod and purpose in {"signup", "reset"}:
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
            raise EmailDeliveryError(
                "Email verification service is not properly configured on the server.",
                status_code=503,
            )
        logger.info(
            "Brevo email skipped in %s environment (%s; purpose=%s, to=%s)",
            config.PAYSPLIT_ENV,
            issues_str,
            purpose,
            target_email,
        )
        return False

    subject, html_body, text_body = _render_otp_email(
        recipient_name=recipient_name,
        otp_code=otp_code,
        purpose=purpose,
        frontend_url=config.get_frontend_url(),
    )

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
        raise EmailDeliveryError(
            "Could not reach the email delivery provider. Please try again shortly.",
            status_code=502,
        ) from exc

    if response.status_code >= 400:
        logger.error(
            "Brevo API error (status=%s, purpose=%s, to=%s, from=%s, body=%s)",
            response.status_code,
            purpose,
            target_email,
            config.EMAIL_FROM,
            response.text[:500],
        )
        raise EmailDeliveryError(
            "Unable to deliver verification email right now. Please try again later.",
            status_code=502,
        )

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
