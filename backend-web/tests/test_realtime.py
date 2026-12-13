import asyncio
import json
from pathlib import Path
import queue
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
from app.services.realtime_service import RealtimeBroker, realtime_broker


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def _start_sse_reader(url: str, headers: dict):
    """Open an SSE stream on a background thread and push parsed frames to a queue."""
    events_q: queue.Queue = queue.Queue()
    meta_q: queue.Queue = queue.Queue()
    stop_event = threading.Event()
    response_holder: list[requests.Response] = []

    def _run():
        try:
            resp = requests.get(
                url,
                headers={"Accept": "text/event-stream", **headers},
                stream=True,
                timeout=(5, 10),
            )
            response_holder.append(resp)
            meta_q.put(
                {
                    "status_code": resp.status_code,
                    "headers": {k.lower(): v for k, v in resp.headers.items()},
                }
            )
            if resp.status_code != 200:
                resp.close()
                return

            event_name = "message"
            data_lines: list[str] = []
            for raw_line in resp.iter_lines(chunk_size=1, decode_unicode=True):
                if stop_event.is_set():
                    break
                if raw_line is None:
                    continue
                if raw_line == "":
                    if data_lines:
                        payload = json.loads("\n".join(data_lines))
                        events_q.put({"event": event_name, **payload})
                    event_name = "message"
                    data_lines = []
                    continue
                if raw_line.startswith(":"):
                    events_q.put({"comment": raw_line})
                    continue
                if raw_line.startswith("event:"):
                    event_name = raw_line.split(":", 1)[1].strip()
                elif raw_line.startswith("data:"):
                    data_lines.append(raw_line.split(":", 1)[1].lstrip())
        except Exception as exc:  # pragma: no cover - defensive test cleanup
            if not stop_event.is_set():
                meta_q.put({"error": repr(exc)})

    thread = threading.Thread(target=_run, daemon=True)
    thread.start()
    meta = meta_q.get(timeout=5)

    def _close():
        stop_event.set()
        for resp in response_holder:
            try:
                resp.close()
            except Exception:
                pass
        thread.join(timeout=2)

    return meta, events_q, _close


class RealtimeBrokerUnitTestCase(unittest.TestCase):
    def test_broker_user_isolation_and_queue_overflow(self):
        async def _exercise():
            broker = RealtimeBroker(max_queue_size=2)
            q_u1, unsub_1 = broker.subscribe(user_id=10, role="user")
            q_u2, unsub_2 = broker.subscribe(user_id=20, role="user")
            q_admin, unsub_admin = broker.subscribe(user_id=99, role="super_admin")
            try:
                broker.publish(event_type="e1", user_id=10, notify_admins=False, data={"n": 1})
                broker.publish(event_type="e2", user_id=10, notify_admins=False, data={"n": 2})
                broker.publish(event_type="e3", user_id=10, notify_admins=True, data={"n": 3})

                self.assertEqual(q_u2.qsize(), 0)
                # Bounded max_queue_size=2 drops oldest (e1) and keeps e2, e3
                items = [q_u1.get_nowait()["type"], q_u1.get_nowait()["type"]]
                self.assertEqual(items, ["e2", "e3"])
                self.assertEqual(q_admin.get_nowait()["type"], "e3")
            finally:
                unsub_1()
                unsub_2()
                unsub_admin()
                self.assertEqual(broker.subscriber_counts(), {"users": 0, "admins": 0})

        asyncio.run(_exercise())


class PaySplitRealtimeSseTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmpdir = tempfile.TemporaryDirectory()
        cls._orig_db_path = config.DATABASE_PATH
        cls._orig_brevo_key = config.BREVO_API_KEY
        cls._orig_email_from = config.EMAIL_FROM
        cls._orig_paystack_key = config.PAYSTACK_SECRET_KEY
        cls._orig_dva_mode = config.PAYSTACK_DVA_MODE
        cls._orig_transfers = config.PAYSTACK_TRANSFERS_ENABLED
        cls._orig_kyc_provider = config.KYC_PROVIDER
        cls._orig_admin_email = config.ADMIN_SEED_EMAIL
        cls._orig_admin_pw = config.ADMIN_SEED_PASSWORD

        config.DATABASE_PATH = Path(cls._tmpdir.name) / "paysplit_realtime_test.db"
        config.BREVO_API_KEY = ""
        config.EMAIL_FROM = ""
        config.PAYSTACK_SECRET_KEY = ""
        config.PAYSTACK_DVA_MODE = "shared"
        config.PAYSTACK_TRANSFERS_ENABLED = False
        config.KYC_PROVIDER = "local"
        clear_bank_cache()
        realtime_broker.clear()
        config.ADMIN_SEED_EMAIL = "admin@paysplit.test"
        config.ADMIN_SEED_PASSWORD = "AdminPassword123!"

        init_db()

        port = _find_free_port()
        cls.base_url = f"http://127.0.0.1:{port}"
        uvicorn_config = uvicorn.Config(
            app,
            host="127.0.0.1",
            port=port,
            log_level="warning",
            timeout_graceful_shutdown=1,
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
        else:
            raise RuntimeError("Realtime test server failed to start.")

    @classmethod
    def tearDownClass(cls):
        realtime_broker.clear()
        cls._server.should_exit = True
        cls._thread.join(timeout=5)
        config.DATABASE_PATH = cls._orig_db_path
        config.BREVO_API_KEY = cls._orig_brevo_key
        config.EMAIL_FROM = cls._orig_email_from
        config.PAYSTACK_SECRET_KEY = cls._orig_paystack_key
        config.PAYSTACK_DVA_MODE = cls._orig_dva_mode
        config.PAYSTACK_TRANSFERS_ENABLED = cls._orig_transfers
        config.KYC_PROVIDER = cls._orig_kyc_provider
        config.ADMIN_SEED_EMAIL = cls._orig_admin_email
        config.ADMIN_SEED_PASSWORD = cls._orig_admin_pw
        clear_bank_cache()
        cls._tmpdir.cleanup()

    def _register_verified_customer(self, email: str, first_name: str, last_name: str) -> tuple[int, str]:
        signup_res = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": first_name,
                "last_name": last_name,
                "email": email,
                "password": "CustomerPass123!",
            },
            timeout=5,
        )
        self.assertEqual(signup_res.status_code, 201, signup_res.text)
        with db_session() as conn:
            otp_row = conn.execute(
                "SELECT code FROM otp_codes WHERE email = ? AND purpose = 'signup' ORDER BY id DESC LIMIT 1",
                (email.lower(),),
            ).fetchone()
        code = otp_row["code"]
        verify_res = requests.post(
            f"{self.base_url}/api/auth/verify-otp",
            json={"email": email, "code": code, "purpose": "signup"},
            timeout=5,
        )
        self.assertEqual(verify_res.status_code, 200, verify_res.text)
        data = verify_res.json()
        return int(data["user"]["id"]), data["accessToken"]

    def _next_event_of_type(self, events_q: queue.Queue, expected_type: str, timeout: float = 5.0) -> dict:
        deadline = time.time() + timeout
        while time.time() < deadline:
            remaining = max(0.05, deadline - time.time())
            item = events_q.get(timeout=remaining)
            if item.get("type") == expected_type:
                return item
        raise AssertionError(f"Timed out waiting for SSE event '{expected_type}'")

    def test_stream_requires_authentication(self):
        unauth = requests.get(f"{self.base_url}/api/events/stream", timeout=5)
        self.assertEqual(unauth.status_code, 401)

    def test_sse_headers_live_events_and_disconnect_cleanup(self):
        login_res = requests.post(
            f"{self.base_url}/api/admin/auth/login",
            json={
                "email": "admin@paysplit.test",
                "password": "AdminPassword123!",
                "remember": True,
            },
            timeout=5,
        )
        self.assertEqual(login_res.status_code, 200, login_res.text)
        admin_headers = {"Authorization": f"Bearer {login_res.json()['accessToken']}"}

        emp_id, emp_token = self._register_verified_customer(
            "sse.employee@paysplit.dev", "Ada", "Okonkwo"
        )
        emp_headers = {"Authorization": f"Bearer {emp_token}"}

        user_meta, user_q, close_user = _start_sse_reader(
            f"{self.base_url}/api/events/stream", emp_headers
        )
        admin_meta, admin_q, close_admin = _start_sse_reader(
            f"{self.base_url}/api/events/stream", admin_headers
        )
        try:
            self.assertEqual(user_meta["status_code"], 200)
            self.assertIn("text/event-stream", user_meta["headers"].get("content-type", ""))
            self.assertIn("no-cache", user_meta["headers"].get("cache-control", ""))
            self.assertEqual(user_meta["headers"].get("x-accel-buffering"), "no")

            self.assertEqual(admin_meta["status_code"], 200)
            self.assertEqual(user_q.get(timeout=5).get("comment"), ": connected")
            self.assertEqual(admin_q.get(timeout=5).get("comment"), ": connected")

            # 1. User creates a wallet -> emits data.changed to user and admin
            wallet_res = requests.post(
                f"{self.base_url}/api/wallets",
                headers=emp_headers,
                json={"name": "Rent Reserve", "category": "Rent", "target_amount": 300000},
                timeout=5,
            )
            self.assertEqual(wallet_res.status_code, 201, wallet_res.text)
            user_wallet_evt = self._next_event_of_type(user_q, "data.changed")
            admin_wallet_evt = self._next_event_of_type(admin_q, "data.changed")
            self.assertEqual(user_wallet_evt["userId"], emp_id)
            self.assertEqual(admin_wallet_evt["data"].get("resource"), "wallets")

            # 2. Admin approves KYC -> emits kyc.updated to user and admin
            kyc_res = requests.patch(
                f"{self.base_url}/api/admin/users/{emp_id}/status",
                headers=admin_headers,
                json={"kyc_status": "approved"},
                timeout=5,
            )
            self.assertEqual(kyc_res.status_code, 200, kyc_res.text)
            user_kyc_evt = self._next_event_of_type(user_q, "kyc.updated")
            admin_kyc_evt = self._next_event_of_type(admin_q, "kyc.updated")
            self.assertEqual(user_kyc_evt["data"].get("kycStatus"), "approved")
            self.assertEqual(admin_kyc_evt["userId"], emp_id)

            # 3. Admin pays user salary -> emits salary.paid and split.executed
            pay_res = requests.post(
                f"{self.base_url}/api/admin/users/{emp_id}/pay-salary",
                headers=admin_headers,
                json={"amount": 150000, "source": "Acme Payroll"},
                timeout=5,
            )
            self.assertEqual(pay_res.status_code, 200, pay_res.text)
            user_paid_evt = self._next_event_of_type(user_q, "salary.paid")
            admin_split_evt = self._next_event_of_type(admin_q, "split.executed")
            self.assertEqual(user_paid_evt["data"].get("amount"), 150000)
            self.assertEqual(admin_split_evt["userId"], emp_id)
        finally:
            close_user()
            close_admin()

        # Verify disconnected subscribers are cleaned up
        deadline = time.time() + 3
        counts = realtime_broker.subscriber_counts()
        while time.time() < deadline and (counts["users"] > 0 or counts["admins"] > 0):
            time.sleep(0.05)
            counts = realtime_broker.subscriber_counts()
        self.assertEqual(counts, {"users": 0, "admins": 0})
