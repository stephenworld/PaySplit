import json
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
from app.services.realtime_service import realtime_broker


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class SupportActivityAdminTestCase(unittest.TestCase):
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

        config.DATABASE_PATH = Path(cls._tmpdir.name) / "paysplit_support_activity_test.db"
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

    def test_signup_admin_notice_support_workflow_and_user_activity_log(self):
        # 1. Admin logs in and opens an SSE stream to capture real-time admin events
        admin_login = requests.post(
            f"{self.base_url}/api/admin/auth/login",
            json={"email": "admin@paysplit.test", "password": "AdminPassword123!"},
            timeout=5,
        )
        self.assertEqual(admin_login.status_code, 200, admin_login.text)
        admin_headers = {
            "Authorization": f"Bearer {admin_login.json()['accessToken']}",
        }

        captured_events = []
        stream_ready = threading.Event()

        def read_admin_sse():
            with requests.get(
                f"{self.base_url}/api/events/stream",
                headers=admin_headers,
                stream=True,
                timeout=10,
            ) as resp:
                self.assertEqual(resp.status_code, 200)
                stream_ready.set()
                for raw_line in resp.iter_lines(decode_unicode=True):
                    if not raw_line:
                        continue
                    if raw_line.startswith("data: "):
                        payload = json.loads(raw_line[6:])
                        captured_events.append(payload)
                        if payload.get("type") == "support.updated":
                            break

        sse_thread = threading.Thread(target=read_admin_sse, daemon=True)
        sse_thread.start()
        self.assertTrue(stream_ready.wait(timeout=4), "Admin SSE stream failed to open")
        time.sleep(0.15)

        # 2. New user signs up -> admin notification + SSE user.registered + auth.registered activity
        signup_res = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": "Ngozi",
                "last_name": "Okafor",
                "email": "ngozi.support@paysplit.test",
                "password": "Password123!",
            },
            timeout=5,
        )
        self.assertEqual(signup_res.status_code, 201, signup_res.text)
        dev_otp = signup_res.json()["devOtp"]

        verify_res = requests.post(
            f"{self.base_url}/api/auth/verify-otp",
            json={
                "email": "ngozi.support@paysplit.test",
                "code": dev_otp,
                "purpose": "signup",
            },
            timeout=5,
        )
        self.assertEqual(verify_res.status_code, 200, verify_res.text)
        user_token = verify_res.json()["accessToken"]
        user_id = verify_res.json()["user"]["id"]
        user_headers = {"Authorization": f"Bearer {user_token}"}

        # Verify persistent admin signup notification exists and deep-links to user detail
        admin_notifs = requests.get(
            f"{self.base_url}/api/notifications",
            headers=admin_headers,
            timeout=5,
        )
        self.assertEqual(admin_notifs.status_code, 200)
        signup_notices = [
            n for n in admin_notifs.json()["items"]
            if n["eventType"] == "user.registered" and f"/admin/users/{user_id}" in n["actionPath"]
        ]
        self.assertGreaterEqual(len(signup_notices), 1)
        self.assertIn("Ngozi Okafor", signup_notices[0]["message"])

        # 3. RBAC check: regular user cannot access admin support or activity endpoints
        self.assertEqual(
            requests.get(f"{self.base_url}/api/admin/support", headers=user_headers, timeout=5).status_code,
            403,
        )
        self.assertEqual(
            requests.get(
                f"{self.base_url}/api/admin/users/{user_id}/activities",
                headers=user_headers,
                timeout=5,
            ).status_code,
            403,
        )

        # 4. User performs key actions (wallet creation + login + support ticket)
        wallet_res = requests.post(
            f"{self.base_url}/api/wallets",
            headers=user_headers,
            json={"name": "Emergency Vault", "category": "Savings", "target_amount": 250000},
            timeout=5,
        )
        self.assertEqual(wallet_res.status_code, 201, wallet_res.text)

        ticket_res = requests.post(
            f"{self.base_url}/api/support",
            headers=user_headers,
            json={
                "subject": "Split percentage clarification",
                "category": "splits",
                "message": "Please help confirm why my emergency vault allocation was rounded.",
            },
            timeout=5,
        )
        self.assertEqual(ticket_res.status_code, 201, ticket_res.text)
        created_ticket = ticket_res.json()["ticket"]
        self.assertEqual(created_ticket["category"], "splits")
        self.assertEqual(created_ticket["status"], "open")

        my_tickets = requests.get(
            f"{self.base_url}/api/support/my-tickets",
            headers=user_headers,
            timeout=5,
        )
        self.assertEqual(my_tickets.status_code, 200)
        self.assertEqual(len(my_tickets.json()["items"]), 1)

        # 5. Admin views Overview KPI, Support queue, details, and resolves ticket
        overview = requests.get(f"{self.base_url}/api/admin/overview", headers=admin_headers, timeout=5)
        self.assertEqual(overview.status_code, 200)
        self.assertGreaterEqual(overview.json()["kpis"]["openSupportTickets"], 1)

        support_list = requests.get(
            f"{self.base_url}/api/admin/support?status=open&search=clarification",
            headers=admin_headers,
            timeout=5,
        )
        self.assertEqual(support_list.status_code, 200, support_list.text)
        self.assertEqual(support_list.json()["total"], 1)
        ticket_row_id = support_list.json()["items"][0]["id"]

        resolve_res = requests.patch(
            f"{self.base_url}/api/admin/support/{ticket_row_id}",
            headers=admin_headers,
            json={
                "status": "resolved",
                "admin_response": "Allocations round to the nearest kobo and keep the remainder in your salary balance.",
            },
            timeout=5,
        )
        self.assertEqual(resolve_res.status_code, 200, resolve_res.text)
        self.assertEqual(resolve_res.json()["ticket"]["status"], "resolved")
        self.assertIn("nearest kobo", resolve_res.json()["ticket"]["adminResponse"])

        # Verify user received persistent notification and sees adminResponse in my-tickets
        user_notifs = requests.get(f"{self.base_url}/api/notifications", headers=user_headers, timeout=5)
        self.assertTrue(
            any(n["eventType"] == "support.updated" for n in user_notifs.json()["items"])
        )
        my_tickets_after = requests.get(
            f"{self.base_url}/api/support/my-tickets",
            headers=user_headers,
            timeout=5,
        )
        self.assertEqual(my_tickets_after.json()["items"][0]["status"], "resolved")

        # 6. Admin inspects Per-User Activity Log with category filtering & search
        all_act = requests.get(
            f"{self.base_url}/api/admin/users/{user_id}/activities",
            headers=admin_headers,
            timeout=5,
        )
        self.assertEqual(all_act.status_code, 200, all_act.text)
        actions = [item["action"] for item in all_act.json()["items"]]
        self.assertIn("auth.registered", actions)
        self.assertIn("auth.verified", actions)
        self.assertIn("destination.wallet_created", actions)
        self.assertIn("support.ticket_created", actions)
        self.assertIn("support.ticket_updated", actions)

        filtered_support = requests.get(
            f"{self.base_url}/api/admin/users/{user_id}/activities?category=support",
            headers=admin_headers,
            timeout=5,
        )
        self.assertEqual(filtered_support.status_code, 200)
        self.assertTrue(all(i["category"] == "support" for i in filtered_support.json()["items"]))
        self.assertEqual(filtered_support.json()["total"], 2)

        # Wait briefly for SSE thread to collect events
        sse_thread.join(timeout=3)
        event_types = {ev["type"] for ev in captured_events}
        self.assertIn("user.registered", event_types)
        self.assertIn("user.activity", event_types)
        self.assertIn("support.created", event_types)
        self.assertIn("support.updated", event_types)


if __name__ == "__main__":
    unittest.main()
