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


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class PaySplitAdminApiTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmpdir = tempfile.TemporaryDirectory()
        cls._orig_db_path = config.DATABASE_PATH
        cls._orig_brevo_key = config.BREVO_API_KEY
        cls._orig_email_from = config.EMAIL_FROM
        cls._orig_admin_email = config.ADMIN_SEED_EMAIL
        cls._orig_admin_pw = config.ADMIN_SEED_PASSWORD

        config.DATABASE_PATH = Path(cls._tmpdir.name) / "paysplit_admin_test.db"
        config.BREVO_API_KEY = ""
        config.EMAIL_FROM = ""
        config.ADMIN_SEED_EMAIL = "admin@paysplit.test"
        config.ADMIN_SEED_PASSWORD = "AdminPassword123!"

        init_db()

        port = _find_free_port()
        cls.base_url = f"http://127.0.0.1:{port}"
        uvicorn_config = uvicorn.Config(
            app, host="127.0.0.1", port=port, log_level="warning"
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
            raise RuntimeError("Admin test server failed to start.")

    @classmethod
    def tearDownClass(cls):
        cls._server.should_exit = True
        cls._thread.join(timeout=5)
        config.DATABASE_PATH = cls._orig_db_path
        config.BREVO_API_KEY = cls._orig_brevo_key
        config.EMAIL_FROM = cls._orig_email_from
        config.ADMIN_SEED_EMAIL = cls._orig_admin_email
        config.ADMIN_SEED_PASSWORD = cls._orig_admin_pw
        cls._tmpdir.cleanup()

    def _register_verified_customer(self, email: str, first_name: str, last_name: str):
        res = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": first_name,
                "last_name": last_name,
                "email": email,
                "password": "CustomerPass123!",
            },
            timeout=5,
        )
        self.assertEqual(res.status_code, 201, res.text)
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
        return data["user"]["id"], data["accessToken"]

    def test_admin_rbac_kyc_pay_salary_and_audit_trail(self):
        # 1. Seeded admin can log in via /api/admin/auth/login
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
        admin_token = login_res.json()["accessToken"]
        self.assertIn(login_res.json()["user"]["role"], {"admin", "super_admin"})
        admin_headers = {"Authorization": f"Bearer {admin_token}"}

        # 2. Register a standard verified customer
        emp_id, emp_token = self._register_verified_customer(
            "samuel.test@paysplit.dev", "Samuel", "Osie"
        )
        emp_headers = {"Authorization": f"Bearer {emp_token}"}

        # 3. Standard customer must receive 403 on all /api/admin endpoints
        for endpoint in ["/api/admin/overview", "/api/admin/users", "/api/admin/audit-logs"]:
            forbidden = requests.get(
                f"{self.base_url}{endpoint}", headers=emp_headers, timeout=5
            )
            self.assertEqual(forbidden.status_code, 403)

        bad_admin_login = requests.post(
            f"{self.base_url}/api/admin/auth/login",
            json={"email": "samuel.test@paysplit.dev", "password": "CustomerPass123!"},
            timeout=5,
        )
        self.assertEqual(bad_admin_login.status_code, 403)

        # 4. Unverified KYC employee cannot receive admin Pay salary (422)
        unverified_payin = requests.post(
            f"{self.base_url}/api/admin/users/{emp_id}/pay-salary",
            headers=admin_headers,
            json={"amount": 100000},
            timeout=5,
        )
        self.assertEqual(unverified_payin.status_code, 422)

        # 5. Pre-KYC customer can save wallet, beneficiary, and draft rules (but active rules are blocked)
        wallet_res = requests.post(
            f"{self.base_url}/api/wallets",
            headers=emp_headers,
            json={"name": "Emergency Vault", "category": "Emergency", "target_amount": 500000},
            timeout=5,
        )
        self.assertEqual(wallet_res.status_code, 201, wallet_res.text)
        wallet_id = wallet_res.json()["wallet"]["id"]

        ben_res = requests.post(
            f"{self.base_url}/api/beneficiaries",
            headers=emp_headers,
            json={
                "name": "Adaeze Okafor",
                "bank_name": "GTBank",
                "account_number": "0123456789",
                "category": "Family",
            },
            timeout=5,
        )
        self.assertEqual(ben_res.status_code, 201, ben_res.text)
        ben_id = ben_res.json()["beneficiary"]["id"]

        blocked_r1 = requests.post(
            f"{self.base_url}/api/split-rules",
            headers=emp_headers,
            json={
                "name": "Emergency Buffer",
                "destination_type": "wallet",
                "wallet_id": wallet_id,
                "method": "fixed",
                "value": 60000,
                "priority": 1,
                "status": "active",
            },
            timeout=5,
        )
        self.assertEqual(blocked_r1.status_code, 403)

        r1 = requests.post(
            f"{self.base_url}/api/split-rules",
            headers=emp_headers,
            json={
                "name": "Emergency Buffer",
                "destination_type": "wallet",
                "wallet_id": wallet_id,
                "method": "fixed",
                "value": 60000,
                "priority": 1,
                "status": "draft",
            },
            timeout=5,
        )
        self.assertEqual(r1.status_code, 201, r1.text)
        r1_id = r1.json()["splitRule"]["id"]

        r2 = requests.post(
            f"{self.base_url}/api/split-rules",
            headers=emp_headers,
            json={
                "name": "Family Allowance",
                "destination_type": "beneficiary",
                "beneficiary_id": ben_id,
                "method": "fixed",
                "value": 80000,
                "priority": 2,
                "status": "draft",
            },
            timeout=5,
        )
        self.assertEqual(r2.status_code, 201, r2.text)
        r2_id = r2.json()["splitRule"]["id"]

        # 6. Admin approves employee KYC -> sets tier/account_number and unlocks rule activation
        approve_res = requests.patch(
            f"{self.base_url}/api/admin/users/{emp_id}/status",
            headers=admin_headers,
            json={"kyc_status": "approved"},
            timeout=5,
        )
        self.assertEqual(approve_res.status_code, 200, approve_res.text)
        self.assertEqual(approve_res.json()["user"]["kycStatus"], "approved")
        self.assertTrue(approve_res.json()["user"]["accountNumber"])

        # Customer can now activate the draft rules
        self.assertEqual(
            requests.patch(
                f"{self.base_url}/api/split-rules/{r1_id}/toggle",
                headers=emp_headers,
                timeout=5,
            ).status_code,
            200,
        )
        self.assertEqual(
            requests.patch(
                f"{self.base_url}/api/split-rules/{r2_id}/toggle",
                headers=emp_headers,
                timeout=5,
            ).status_code,
            200,
        )

        # 7. Admin executes Pay salary for N100,000 with Idempotency-Key -> Rule 1 (N60k) succeeds, Rule 2 (N80k) skipped
        admin_pay_headers = {**admin_headers, "Idempotency-Key": "idem-admin-pay-001"}
        pay_res = requests.post(
            f"{self.base_url}/api/admin/users/{emp_id}/pay-salary",
            headers=admin_pay_headers,
            json={"amount": 100000, "source": "Admin Test Payroll"},
            timeout=5,
        )
        self.assertEqual(pay_res.status_code, 200, pay_res.text)
        execution = pay_res.json()["execution"]
        self.assertEqual(execution["status"], "Partially Completed")
        self.assertTrue(execution["isTestPayin"])
        self.assertEqual(execution["allocatedWalletsTotal"], 60000)
        self.assertEqual(execution["allocatedBeneficiariesTotal"], 0)
        self.assertEqual(execution["remainingAmount"], 40000)
        self.assertEqual(execution["items"][0]["status"], "Success")
        self.assertEqual(execution["items"][1]["status"], "Skipped — Insufficient Funds")

        # Replaying the same Idempotency-Key returns the identical execution without double-splitting
        replay_pay = requests.post(
            f"{self.base_url}/api/admin/users/{emp_id}/pay-salary",
            headers=admin_pay_headers,
            json={"amount": 100000, "source": "Admin Test Payroll"},
            timeout=5,
        )
        self.assertEqual(replay_pay.status_code, 200)
        self.assertEqual(replay_pay.json()["execution"]["payId"], execution["payId"])

        # 8. Admin test pay-in must be isolated from live totalSalaryPaid until live salary arrives
        detail = requests.get(
            f"{self.base_url}/api/admin/users/{emp_id}",
            headers=admin_headers,
            timeout=5,
        )
        self.assertEqual(detail.status_code, 200, detail.text)
        self.assertEqual(detail.json()["employee"]["totalAmountPaid"], 0.0)

        overview = requests.get(
            f"{self.base_url}/api/admin/overview",
            headers=admin_headers,
            timeout=5,
        )
        self.assertEqual(overview.status_code, 200, overview.text)
        self.assertEqual(overview.json()["kpis"]["totalSalaryPaid"], 0.0)
        self.assertGreaterEqual(overview.json()["kpis"]["totalTestPayins"], 100000)

        # Record a live customer salary receipt and verify it increments totalSalaryPaid cleanly
        live_dep = requests.post(
            f"{self.base_url}/api/dashboard/salary/deposit",
            headers=emp_headers,
            json={"amount": 150000},
            timeout=5,
        )
        self.assertEqual(live_dep.status_code, 200, live_dep.text)
        overview_after_live = requests.get(
            f"{self.base_url}/api/admin/overview",
            headers=admin_headers,
            timeout=5,
        )
        self.assertEqual(overview_after_live.json()["kpis"]["totalSalaryPaid"], 150000.0)
        self.assertEqual(overview_after_live.json()["kpis"]["totalTestPayins"], 100000.0)

        exec_detail = requests.get(
            f"{self.base_url}/api/admin/splits/{execution['id']}",
            headers=admin_headers,
            timeout=5,
        )
        self.assertEqual(exec_detail.status_code, 200)
        self.assertEqual(len(exec_detail.json()["execution"]["items"]), 2)

        # 9. Admin pauses beneficiary via destinations oversight
        pause_ben = requests.patch(
            f"{self.base_url}/api/admin/destinations/beneficiaries/{ben_id}",
            headers=admin_headers,
            json={"status": "paused"},
            timeout=5,
        )
        self.assertEqual(pause_ben.status_code, 200, pause_ben.text)
        self.assertEqual(pause_ben.json()["beneficiary"]["status"], "paused")

        # 10. Create a Failed transaction and verify admin retry reconciles it
        with db_session() as conn:
            cur = conn.execute(
                """
                INSERT INTO transactions (
                    user_id, reference, destination, recipient_label, destination_type,
                    type, direction, category, status, amount, failure_reason, created_at
                )
                VALUES (?, 'PAY-FAIL-999', 'Adaeze Okafor', 'Adaeze Okafor', 'Beneficiary',
                        'beneficiary', 'outflow', 'Family', 'Failed', 25000, 'Bank timeout', '2026-12-10T10:00:00Z')
                """,
                (emp_id,),
            )
            failed_txn_id = cur.lastrowid

        retry_res = requests.post(
            f"{self.base_url}/api/admin/transactions/{failed_txn_id}/retry",
            headers=admin_headers,
            timeout=5,
        )
        self.assertEqual(retry_res.status_code, 200, retry_res.text)
        self.assertEqual(retry_res.json()["transaction"]["status"], "Success")
        self.assertEqual(retry_res.json()["transaction"]["retryCount"], 1)

        with db_session() as conn:
            ledger = conn.execute(
                """
                SELECT
                    COALESCE(SUM(CASE WHEN entry_side = 'debit' THEN amount ELSE 0 END), 0) AS debits,
                    COALESCE(SUM(CASE WHEN entry_side = 'credit' THEN amount ELSE 0 END), 0) AS credits
                FROM ledger_entries
                """
            ).fetchone()
            self.assertAlmostEqual(ledger["debits"], ledger["credits"], places=2)

        # 11. Suspending the employee blocks their live JWT token immediately (403)
        suspend_res = requests.patch(
            f"{self.base_url}/api/admin/users/{emp_id}/status",
            headers=admin_headers,
            json={"account_status": "suspended"},
            timeout=5,
        )
        self.assertEqual(suspend_res.status_code, 200, suspend_res.text)

        blocked_me = requests.get(
            f"{self.base_url}/api/auth/me", headers=emp_headers, timeout=5
        )
        self.assertEqual(blocked_me.status_code, 403)

        # Reactivate restores access
        requests.patch(
            f"{self.base_url}/api/admin/users/{emp_id}/status",
            headers=admin_headers,
            json={"account_status": "active"},
            timeout=5,
        )
        restored_me = requests.get(
            f"{self.base_url}/api/auth/me", headers=emp_headers, timeout=5
        )
        self.assertEqual(restored_me.status_code, 200)

        # 12. Admin updates platform settings and verifies audit logs contain actions
        settings_res = requests.patch(
            f"{self.base_url}/api/admin/settings",
            headers=admin_headers,
            json={
                "first_name": "Marcus",
                "transfer_fee_ngn": 50,
                "min_salary_payin_ngn": 5000,
            },
            timeout=5,
        )
        self.assertEqual(settings_res.status_code, 200, settings_res.text)
        self.assertEqual(settings_res.json()["platformSettings"]["transferFeeNgn"], 50)

        audit_res = requests.get(
            f"{self.base_url}/api/admin/audit-logs",
            headers=admin_headers,
            timeout=5,
        )
        self.assertEqual(audit_res.status_code, 200, audit_res.text)
        actions = [item["action"] for item in audit_res.json()["items"]]
        self.assertIn("ADMIN_SALARY_PAYIN", actions)
        self.assertIn("TRANSACTION_RECONCILED", actions)
        self.assertIn("BENEFICIARY_STATUS_UPDATED", actions)
        self.assertIn("ADMIN_SETTINGS_UPDATED", actions)


if __name__ == "__main__":
    unittest.main()
