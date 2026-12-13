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
from app.helpers import build_pagination_meta, utc_iso
from app.main import app
from app.services.activity_service import log_user_activity
from app.services.bank_service import clear_bank_cache
from app.services.realtime_service import realtime_broker


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class PaginationStandardizationTestCase(unittest.TestCase):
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

        config.DATABASE_PATH = Path(cls._tmpdir.name) / "paysplit_pagination_test.db"
        config.BREVO_API_KEY = ""
        config.EMAIL_FROM = ""
        config.PAYSTACK_SECRET_KEY = ""
        config.PAYSTACK_TRANSFERS_ENABLED = False
        config.ADMIN_SEED_EMAIL = "admin@paysplit.test"
        config.ADMIN_SEED_PASSWORD = "AdminPassword123!"
        clear_bank_cache()
        realtime_broker.clear()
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
        realtime_broker.clear()
        cls._tmpdir.cleanup()

    def test_build_pagination_meta_clamps_out_of_bounds_page(self):
        meta, offset = build_pagination_meta(total=23, page=99, limit=10)
        self.assertEqual(meta["page"], 3)
        self.assertEqual(meta["limit"], 10)
        self.assertEqual(meta["total"], 23)
        self.assertEqual(meta["totalPages"], 3)
        self.assertEqual(meta["total_pages"], 3)
        self.assertEqual(offset, 20)

        empty_meta, empty_offset = build_pagination_meta(total=0, page=5, limit=10)
        self.assertEqual(empty_meta["page"], 1)
        self.assertEqual(empty_meta["totalPages"], 1)
        self.assertEqual(empty_meta["total_pages"], 1)
        self.assertEqual(empty_offset, 0)

    def test_all_list_endpoints_default_to_10_and_clamp_pages(self):
        signup = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": "Kola",
                "last_name": "Bello",
                "email": "kola.page@paysplit.test",
                "password": "Password123!",
            },
            timeout=5,
        )
        self.assertEqual(signup.status_code, 201, signup.text)
        verify = requests.post(
            f"{self.base_url}/api/auth/verify-otp",
            json={
                "email": "kola.page@paysplit.test",
                "code": signup.json()["devOtp"],
                "purpose": "signup",
            },
            timeout=5,
        )
        self.assertEqual(verify.status_code, 200, verify.text)
        user_id = verify.json()["user"]["id"]
        user_headers = {"Authorization": f"Bearer {verify.json()['accessToken']}"}

        admin_login = requests.post(
            f"{self.base_url}/api/admin/auth/login",
            json={"email": "admin@paysplit.test", "password": "AdminPassword123!"},
            timeout=5,
        )
        self.assertEqual(admin_login.status_code, 200)
        admin_headers = {"Authorization": f"Bearer {admin_login.json()['accessToken']}"}

        # Seed 14 rows across transactions, split_executions, support_requests, user_activities, admin_audit_logs
        now_iso = utc_iso()
        with db_session() as conn:
            for idx in range(14):
                conn.execute(
                    """
                    INSERT INTO transactions (
                        user_id, reference, destination, recipient_label, destination_type,
                        type, direction, category, status, amount, created_at
                    )
                    VALUES (?, ?, 'Main Salary', 'Employer', 'Salary Inflow', 'inflow', 'inflow', 'Salary', 'Success', 10000, ?)
                    """,
                    (user_id, f"PG-TXN-{idx:03d}", now_iso),
                )
                conn.execute(
                    """
                    INSERT INTO split_executions (
                        pay_id, user_id, is_test_payin, execution_type, source_label,
                        submitted_amount, status, created_at
                    )
                    VALUES (?, ?, 0, 'automatic', 'Employer', 10000, 'Completed', ?)
                    """,
                    (f"PG-PAY-{idx:03d}", user_id, now_iso),
                )
                conn.execute(
                    """
                    INSERT INTO support_requests (
                        user_id, subject, category, message, status, admin_response, created_at, updated_at
                    )
                    VALUES (?, ?, 'general', 'Checking support pagination rows.', 'open', '', ?, ?)
                    """,
                    (user_id, f"Support Item {idx:02d}", now_iso, now_iso),
                )
                conn.execute(
                    """
                    INSERT INTO admin_audit_logs (
                        admin_user_id, admin_email, action, target_type, target_id, summary, details_json, created_at
                    )
                    VALUES (1, 'admin@paysplit.test', 'PAGINATION_TEST', 'user', ?, ?, '{}', ?)
                    """,
                    (str(user_id), f"Audit log {idx:02d}", now_iso),
                )
                log_user_activity(
                    conn,
                    user_id=user_id,
                    category="payments_splits",
                    action="test.activity",
                    description=f"Seeded activity {idx:02d}",
                    publish_realtime=False,
                )

        # User endpoints default limit=10 & page clamping
        tx_p1 = requests.get(f"{self.base_url}/api/transactions", headers=user_headers, timeout=5).json()
        self.assertEqual(tx_p1["limit"], 10)
        self.assertEqual(len(tx_p1["items"]), 10)
        self.assertEqual(tx_p1["totalPages"], 2)
        self.assertEqual(tx_p1["total_pages"], 2)

        tx_clamped = requests.get(f"{self.base_url}/api/transactions?page=99", headers=user_headers, timeout=5).json()
        self.assertEqual(tx_clamped["page"], 2)
        self.assertEqual(len(tx_clamped["items"]), 4)

        exec_p1 = requests.get(f"{self.base_url}/api/split-rules/executions", headers=user_headers, timeout=5).json()
        self.assertEqual(exec_p1["limit"], 10)
        self.assertEqual(len(exec_p1["executions"]), 10)
        self.assertEqual(exec_p1["total_pages"], 2)

        # Admin endpoints default limit=10 + total_pages + clamping
        for url in [
            f"{self.base_url}/api/admin/transactions",
            f"{self.base_url}/api/admin/support",
            f"{self.base_url}/api/admin/audit-logs",
            f"{self.base_url}/api/admin/users/{user_id}/activities",
        ]:
            res = requests.get(url, headers=admin_headers, timeout=5)
            self.assertEqual(res.status_code, 200, f"{url}: {res.text}")
            body = res.json()
            self.assertEqual(body["limit"], 10, url)
            self.assertEqual(len(body["items"]), 10, url)
            self.assertGreaterEqual(body["totalPages"], 2, url)
            self.assertEqual(body["total_pages"], body["totalPages"], url)

            clamped = requests.get(f"{url}?page=999", headers=admin_headers, timeout=5).json()
            self.assertEqual(clamped["page"], clamped["totalPages"], url)
            self.assertGreaterEqual(len(clamped["items"]), 1, url)

        admin_dest = requests.get(f"{self.base_url}/api/admin/destinations", headers=admin_headers, timeout=5).json()
        self.assertEqual(admin_dest["limit"], 10)
        self.assertIn("total_pages", admin_dest)


if __name__ == "__main__":
    unittest.main()
