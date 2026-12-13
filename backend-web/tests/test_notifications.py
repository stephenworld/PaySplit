from pathlib import Path
import socket
import tempfile
import threading
import time
import unittest

import requests
import uvicorn

from app import config
from app.database import db_session, init_db
from app.main import app
from app.services.bank_service import clear_bank_cache


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class NotificationsEndpointTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmpdir = tempfile.TemporaryDirectory()
        cls._orig_db_path = config.DATABASE_PATH
        cls._orig_brevo_key = config.BREVO_API_KEY
        cls._orig_email_from = config.EMAIL_FROM
        cls._orig_paystack_key = config.PAYSTACK_SECRET_KEY
        cls._orig_transfers = config.PAYSTACK_TRANSFERS_ENABLED
        cls._orig_admin_email = config.ADMIN_SEED_EMAIL
        cls._orig_admin_pw = config.ADMIN_SEED_PASSWORD

        config.DATABASE_PATH = Path(cls._tmpdir.name) / "paysplit_notifs_test.db"
        config.BREVO_API_KEY = ""
        config.EMAIL_FROM = ""
        config.PAYSTACK_SECRET_KEY = ""
        config.PAYSTACK_TRANSFERS_ENABLED = False
        config.ADMIN_SEED_EMAIL = "admin@paysplit.test"
        config.ADMIN_SEED_PASSWORD = "AdminPassword123!"
        clear_bank_cache()
        init_db()

        port = _find_free_port()
        cls.base_url = f"http://127.0.0.1:{port}"
        uvicorn_config = uvicorn.Config(
            app, host="127.0.0.1", port=port, log_level="warning", timeout_graceful_shutdown=1
        )
        cls._server = uvicorn.Server(uvicorn_config)
        cls._thread = threading.Thread(target=cls._server.run, daemon=True)
        cls._thread.start()

        deadline = time.time() + 10
        while time.time() < deadline:
            try:
                res = requests.get(f"{cls.base_url}/api/health", timeout=0.5)
                if res.status_code == 200:
                    break
            except requests.RequestException:
                time.sleep(0.1)

    @classmethod
    def tearDownClass(cls):
        cls._server.should_exit = True
        cls._thread.join(timeout=5)
        config.DATABASE_PATH = cls._orig_db_path
        config.BREVO_API_KEY = cls._orig_brevo_key
        config.EMAIL_FROM = cls._orig_email_from
        config.PAYSTACK_SECRET_KEY = cls._orig_paystack_key
        config.PAYSTACK_TRANSFERS_ENABLED = cls._orig_transfers
        config.ADMIN_SEED_EMAIL = cls._orig_admin_email
        config.ADMIN_SEED_PASSWORD = cls._orig_admin_pw
        clear_bank_cache()
        cls._tmpdir.cleanup()

    def test_notification_feed_persistence_filtering_and_events(self):
        unauth = requests.get(f"{self.base_url}/api/notifications", timeout=5)
        self.assertEqual(unauth.status_code, 401)

        admin_login = requests.post(
            f"{self.base_url}/api/admin/auth/login",
            json={"email": "admin@paysplit.test", "password": "AdminPassword123!"},
            timeout=5,
        )
        self.assertEqual(admin_login.status_code, 200)
        admin_headers = {"Authorization": f"Bearer {admin_login.json()['accessToken']}"}

        signup = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": "Chidi",
                "last_name": "Alerts",
                "email": "chidi.alerts@paysplit.dev",
                "password": "CustomerPass123!",
            },
            timeout=5,
        )
        self.assertEqual(signup.status_code, 201)
        with db_session() as conn:
            code = conn.execute(
                "SELECT code FROM otp_codes WHERE email = 'chidi.alerts@paysplit.dev' ORDER BY id DESC LIMIT 1"
            ).fetchone()["code"]
        verify = requests.post(
            f"{self.base_url}/api/auth/verify-otp",
            json={"email": "chidi.alerts@paysplit.dev", "code": code, "purpose": "signup"},
            timeout=5,
        )
        emp_id = verify.json()["user"]["id"]
        emp_headers = {"Authorization": f"Bearer {verify.json()['accessToken']}"}

        # Initial welcome KYC notification
        initial = requests.get(f"{self.base_url}/api/notifications", headers=emp_headers, timeout=5)
        self.assertEqual(initial.status_code, 200)
        init_body = initial.json()
        self.assertEqual(init_body["unreadCount"], 1)
        self.assertEqual(init_body["items"][0]["eventType"], "kyc.updated")
        self.assertFalse(init_body["items"][0]["isRead"])

        # Admin approves KYC -> creates persistent kyc.updated notification
        approve = requests.patch(
            f"{self.base_url}/api/admin/users/{emp_id}/status",
            headers=admin_headers,
            json={"kyc_status": "approved"},
            timeout=5,
        )
        self.assertEqual(approve.status_code, 200)

        # Admin pays salary -> creates persistent salary.paid notification
        pay = requests.post(
            f"{self.base_url}/api/admin/users/{emp_id}/pay-salary",
            headers=admin_headers,
            json={"amount": 100000, "source": "Acme Payroll"},
            timeout=5,
        )
        self.assertEqual(pay.status_code, 200)

        feed_res = requests.get(f"{self.base_url}/api/notifications", headers=emp_headers, timeout=5)
        self.assertEqual(feed_res.status_code, 200)
        feed = feed_res.json()
        self.assertEqual(feed["unreadCount"], 2)
        self.assertEqual(feed["items"][0]["eventType"], "salary.paid")
        self.assertEqual(feed["items"][1]["eventType"], "kyc.updated")

        # Mark single notification read -> remains in All filter, hidden in Unread filter
        first_id = feed["items"][0]["id"]
        mark_one = requests.patch(
            f"{self.base_url}/api/notifications/{first_id}/read",
            headers=emp_headers,
            timeout=5,
        )
        self.assertEqual(mark_one.status_code, 200)
        self.assertEqual(mark_one.json()["unreadCount"], 1)
        self.assertTrue(mark_one.json()["notification"]["isRead"])

        unread_only = requests.get(
            f"{self.base_url}/api/notifications",
            params={"filter": "unread"},
            headers=emp_headers,
            timeout=5,
        ).json()
        self.assertEqual(len(unread_only["items"]), 1)
        self.assertEqual(unread_only["items"][0]["eventType"], "kyc.updated")

        all_items = requests.get(
            f"{self.base_url}/api/notifications",
            params={"filter": "all"},
            headers=emp_headers,
            timeout=5,
        ).json()
        self.assertGreaterEqual(len(all_items["items"]), 2)
        self.assertEqual(all_items["unreadCount"], 1)

        # Mark all read -> unreadCount becomes 0 across refreshes
        mark_all = requests.post(
            f"{self.base_url}/api/notifications/read-all",
            headers=emp_headers,
            timeout=5,
        )
        self.assertEqual(mark_all.status_code, 200)
        self.assertEqual(mark_all.json()["unreadCount"], 0)

        after_all = requests.get(
            f"{self.base_url}/api/notifications",
            params={"filter": "unread"},
            headers=emp_headers,
            timeout=5,
        ).json()
        self.assertEqual(after_all["unreadCount"], 0)
        self.assertEqual(after_all["items"], [])
