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
        self.assertEqual(kwargs["json"]["sender"]["email"], "noreply@paysplit.app")
        self.assertEqual(kwargs["json"]["to"][0]["email"], "ada@example.com")
        self.assertIn("654321", kwargs["json"]["htmlContent"])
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
