import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch

from app import config, database
from app.routers.auth import signup
from app.schemas import SignupRequest
from app.services.email_service import (
    EmailDeliveryError,
    dispatch_event_email,
    render_event_email,
    send_otp_email,
    validate_email_config,
)
from fastapi import HTTPException


class BrevoEmailServiceTestCase(unittest.TestCase):
    def setUp(self):
        self._orig_env = config.PAYSPLIT_ENV
        self._orig_key = config.BREVO_API_KEY
        self._orig_from = config.EMAIL_FROM
        self._orig_name = config.EMAIL_FROM_NAME
        self._orig_frontend = config.FRONTEND_URL
        self._orig_url = config.BREVO_API_URL
        self._orig_secret = config.SECRET_KEY
        self._orig_cors = config.CORS_ORIGINS
        self._orig_cors_regex = config.CORS_ORIGIN_REGEX

    def tearDown(self):
        config.PAYSPLIT_ENV = self._orig_env
        config.BREVO_API_KEY = self._orig_key
        config.EMAIL_FROM = self._orig_from
        config.EMAIL_FROM_NAME = self._orig_name
        config.FRONTEND_URL = self._orig_frontend
        config.BREVO_API_URL = self._orig_url
        config.SECRET_KEY = self._orig_secret
        config.CORS_ORIGINS = self._orig_cors
        config.CORS_ORIGIN_REGEX = self._orig_cors_regex

    def test_skips_in_development_when_unconfigured(self):
        config.PAYSPLIT_ENV = "development"
        config.BREVO_API_KEY = ""
        config.EMAIL_FROM = ""

        sent = send_otp_email(
            to_email="ada@example.com",
            otp_code="123456",
            purpose="signup",
            recipient_name="Ada",
        )
        self.assertFalse(sent)

    def test_raises_503_in_non_dev_when_unconfigured_or_invalid_from(self):
        config.PAYSPLIT_ENV = "staging"
        config.BREVO_API_KEY = "xkeysib-test-key"
        config.EMAIL_FROM = "invalid-sender"

        with self.assertRaises(EmailDeliveryError) as ctx:
            send_otp_email(
                to_email="ada@example.com",
                otp_code="123456",
                purpose="signup",
                recipient_name="Ada",
            )
        self.assertEqual(ctx.exception.status_code, 503)

    def test_detects_brevo_smtp_key_instead_of_v3_api_key(self):
        config.PAYSPLIT_ENV = "production"
        config.BREVO_API_KEY = "xsmtpsib-wrong-key-type"
        config.EMAIL_FROM = "noreply@paysplit.app"

        issues = validate_email_config()
        self.assertTrue(any("xsmtpsib-" in issue for issue in issues))

    def test_rejects_localhost_frontend_url_in_production(self):
        config.PAYSPLIT_ENV = "production"
        config.FRONTEND_URL = "http://localhost:5173"
        self.assertEqual(config.get_frontend_url(), "https://paysplit-pi.vercel.app")

    def test_normalizes_brevo_base_v3_url_to_smtp_email_endpoint(self):
        self.assertEqual(
            config.normalize_brevo_api_url('"https://api.brevo.com/v3"'),
            "https://api.brevo.com/v3/smtp/email",
        )
        self.assertEqual(
            config.normalize_brevo_api_url("https://api.brevo.com/v3/"),
            "https://api.brevo.com/v3/smtp/email",
        )

    def test_validate_startup_config_rejects_default_secret_in_production(self):
        config.PAYSPLIT_ENV = "production"
        config.SECRET_KEY = config.DEV_DEFAULT_SECRET_KEY
        config.CORS_ORIGINS = ["https://paysplit-pi.vercel.app"]
        config.CORS_ORIGIN_REGEX = None

        with self.assertRaises(RuntimeError):
            config.validate_startup_config()

        config.SECRET_KEY = "a" * 32
        config.BREVO_API_KEY = "xkeysib-test-key"
        config.EMAIL_FROM = "noreply@paysplit.app"
        warnings = config.validate_startup_config()
        self.assertIsInstance(warnings, list)

    @patch("app.services.email_service.requests.post")
    def test_sends_brevo_http_request_with_expected_payload(self, mock_post):
        config.PAYSPLIT_ENV = "production"
        config.BREVO_API_KEY = "xkeysib-test-key"
        config.EMAIL_FROM = "noreply@paysplit.app"
        config.EMAIL_FROM_NAME = "PaySplit"
        config.FRONTEND_URL = "https://paysplit-pi.vercel.app"

        mock_response = MagicMock()
        mock_response.status_code = 201
        mock_response.json.return_value = {"messageId": "<msg-123@brevo>"}
        mock_post.return_value = mock_response

        sent = send_otp_email(
            to_email="ada@example.com",
            otp_code="654321",
            purpose="signup",
            recipient_name="Ada",
        )

        self.assertTrue(sent)
        mock_post.assert_called_once()
        _, kwargs = mock_post.call_args
        self.assertEqual(kwargs["timeout"], (5, 10))
        self.assertEqual(kwargs["headers"]["api-key"], "xkeysib-test-key")
        self.assertEqual(kwargs["json"]["sender"]["name"], "PaySplit")
        self.assertEqual(kwargs["json"]["sender"]["email"], "noreply@paysplit.app")
        self.assertEqual(kwargs["json"]["to"][0]["email"], "ada@example.com")
        self.assertIn("654321", kwargs["json"]["htmlContent"])
        self.assertIn("max-width:560px", kwargs["json"]["htmlContent"])
        self.assertIn("Account Verification", kwargs["json"]["htmlContent"])
        self.assertIn("2026 PaySplit", kwargs["json"]["htmlContent"])
        self.assertIn("654321", kwargs["json"]["textContent"])
        self.assertIn("https://paysplit-pi.vercel.app", kwargs["json"]["htmlContent"])
        self.assertNotIn("localhost", kwargs["json"]["htmlContent"])

    @patch("app.services.email_service.requests.post")
    def test_raises_502_and_rolls_back_new_user_when_brevo_fails_on_signup(self, mock_post):
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "rollback_test.db"
            orig_db = config.DATABASE_PATH
            orig_db_mod = database.DATABASE_PATH
            config.DATABASE_PATH = db_path
            database.DATABASE_PATH = db_path
            database.init_db()

            try:
                config.PAYSPLIT_ENV = "production"
                config.BREVO_API_KEY = "xkeysib-test-key"
                config.EMAIL_FROM = "noreply@paysplit.app"

                mock_response = MagicMock()
                mock_response.status_code = 400
                mock_response.text = '{"code":"invalid_parameter","message":"Sender not verified"}'
                mock_post.return_value = mock_response

                with self.assertRaises(HTTPException) as ctx:
                    signup(
                        SignupRequest(
                            first_name="Ada",
                            last_name="Lovelace",
                            email="rollback@example.com",
                            password="Password123!",
                        )
                    )
                self.assertEqual(ctx.exception.status_code, 502)

                with database.db_session() as conn:
                    user_row = conn.execute(
                        "SELECT id FROM users WHERE email = ?",
                        ("rollback@example.com",),
                    ).fetchone()
                    otp_row = conn.execute(
                        "SELECT used FROM otp_codes WHERE email = ?",
                        ("rollback@example.com",),
                    ).fetchone()
                self.assertIsNone(user_row)
                self.assertEqual(otp_row["used"], 1)
            finally:
                config.DATABASE_PATH = orig_db
                database.DATABASE_PATH = orig_db_mod

    @patch("app.services.email_service.requests.post")
    def test_event_emails_respect_preferences_dedup_and_masking(self, mock_post):
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "events_test.db"
            orig_db = config.DATABASE_PATH
            orig_db_mod = database.DATABASE_PATH
            config.DATABASE_PATH = db_path
            database.DATABASE_PATH = db_path
            database.init_db()

            try:
                config.PAYSPLIT_ENV = "production"
                config.BREVO_API_KEY = "xkeysib-test-key"
                config.EMAIL_FROM = "noreply@paysplit.app"
                config.FRONTEND_URL = "https://paysplit-pi.vercel.app"

                mock_response = MagicMock()
                mock_response.status_code = 201
                mock_response.json.return_value = {"messageId": "<evt-1@brevo>"}
                mock_post.return_value = mock_response

                with database.db_session() as conn:
                    cur = conn.execute(
                        """
                        INSERT INTO users (
                            first_name, last_name, email, password_hash,
                            account_id, member_since, password_updated_at, created_at
                        )
                        VALUES ('Ada', 'Lovelace', 'ada.events@example.com', 'hash', 'USER99', 'Dec 2026', '10.12.2026', '2026-12-10T10:00:00Z')
                        """
                    )
                    from app.helpers import seed_new_user_records

                    user_id = cur.lastrowid
                    seed_new_user_records(conn, user_id)

                    # 1. Welcome email sends and deduplicates on repeated event_key
                    self.assertTrue(
                        dispatch_event_email(
                            conn,
                            user_id=user_id,
                            event_type="welcome",
                            event_key=f"welcome:{user_id}",
                            is_mandatory=True,
                        )
                    )
                    self.assertFalse(
                        dispatch_event_email(
                            conn,
                            user_id=user_id,
                            event_type="welcome",
                            event_key=f"welcome:{user_id}",
                            is_mandatory=True,
                        )
                    )
                    self.assertEqual(mock_post.call_count, 1)

                    # 2. Optional notification respects user opt-out
                    conn.execute(
                        "UPDATE notification_preferences SET enabled = 0 WHERE user_id = ? AND pref_key = 'email-salary-received'",
                        (user_id,),
                    )
                    self.assertFalse(
                        dispatch_event_email(
                            conn,
                            user_id=user_id,
                            event_type="salary_received",
                            event_key="salary:PAY-1",
                            details={"amount": 500000, "sourceLabel": "Acme", "payId": "PAY-1"},
                            preference_key="email-salary-received",
                        )
                    )
                    self.assertEqual(mock_post.call_count, 1)

                    # 3. KYC verification result masks account number
                    self.assertTrue(
                        dispatch_event_email(
                            conn,
                            user_id=user_id,
                            event_type="verification_result",
                            event_key="kyc:approved",
                            details={"kycStatus": "approved", "maskedAccountNumber": "*****4321"},
                            is_mandatory=True,
                        )
                    )
                    _, kwargs = mock_post.call_args
                    self.assertIn("*****4321", kwargs["json"]["htmlContent"])
            finally:
                config.DATABASE_PATH = orig_db
                database.DATABASE_PATH = orig_db_mod

    def test_executive_email_templates_and_split_breakdown_rendering(self):
        split_items = [
            {
                "destinationLabel": "Emergency Vault (wallet)",
                "ruleName": "Emergency Fund",
                "status": "Success",
                "allocatedAmount": 125000.0,
            },
            {
                "destinationLabel": "Rent Account <script>",
                "ruleName": "Rent Split",
                "status": "Completed",
                "allocatedAmount": 175000.0,
            },
        ]
        subject, html_body, text_body = render_event_email(
            event_type="admin_salary_payout",
            recipient_name="Chidi",
            details={
                "amount": 500000,
                "sourceLabel": "Acme Payroll",
                "payId": "PAY-20261213-ABCD",
                "status": "Completed",
                "remainingAmount": 200000,
                "date": "Dec 13, 2026",
                "splitItems": split_items,
            },
            frontend_url="https://paysplit-pi.vercel.app",
        )
        self.assertIn("PaySplit Salary Payout", subject)
        self.assertIn("Salary Payout", html_body)
        self.assertIn("PAY-20261213-ABCD", html_body)
        self.assertIn("₦500,000.00", html_body)
        self.assertIn("Emergency Vault (wallet)", html_body)
        self.assertIn("&lt;script&gt;", html_body)
        self.assertNotIn("<script>", html_body)
        self.assertIn("View Payout Receipt", html_body)
        self.assertIn("2026 PaySplit", html_body)
        self.assertIn("Emergency Vault (wallet): ₦125,000.00 (Success)", text_body)
        self.assertIn("https://paysplit-pi.vercel.app/dashboard/transactions", text_body)

        _, support_html, support_text = render_event_email(
            event_type="support_update",
            recipient_name="Chidi",
            details={
                "ticketId": "SUP-00014",
                "subject": "Split rule question",
                "status": "resolved",
                "adminResponse": "We verified your rule percentages.",
            },
            frontend_url="https://paysplit-pi.vercel.app",
        )
        self.assertIn("Support Update", support_html)
        self.assertIn("SUP-00014", support_html)
        self.assertIn("We verified your rule percentages.", support_text)
