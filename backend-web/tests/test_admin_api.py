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


class PaySplitAdminApiTestCase(unittest.TestCase):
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

        config.DATABASE_PATH = Path(cls._tmpdir.name) / "paysplit_admin_test.db"
        config.BREVO_API_KEY = ""
        config.EMAIL_FROM = ""
        config.PAYSTACK_SECRET_KEY = ""
        config.PAYSTACK_DVA_MODE = "shared"
        config.PAYSTACK_TRANSFERS_ENABLED = False
        config.KYC_PROVIDER = "local"
        clear_bank_cache()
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
        config.PAYSTACK_SECRET_KEY = cls._orig_paystack_key
        config.PAYSTACK_DVA_MODE = cls._orig_dva_mode
        config.PAYSTACK_TRANSFERS_ENABLED = cls._orig_transfers
        config.KYC_PROVIDER = cls._orig_kyc_provider
        clear_bank_cache()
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
                "bank_code": "058",
                "bank_name": "GTBank",
                "account_number": "0192837465",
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
        self.assertEqual(approve_res.json()["user"]["tier"], "Tier 2")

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
        self.assertEqual(execution["employeeName"], "Samuel Osie")
        self.assertEqual(execution["employeeEmail"], "samuel.test@paysplit.dev")
        self.assertEqual(execution["transactionReference"], f"{execution['payId']}-00")
        self.assertTrue(bool(execution["date"]))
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

    def test_international_kyc_document_review_reject_and_resubmit(self):
        login_res = requests.post(
            f"{self.base_url}/api/admin/auth/login",
            json={"email": "admin@paysplit.test", "password": "AdminPassword123!"},
            timeout=5,
        )
        self.assertEqual(login_res.status_code, 200)
        admin_headers = {"Authorization": f"Bearer {login_res.json()['accessToken']}"}

        cust_id, cust_token = self._register_verified_customer(
            "intl.user@paysplit.dev", "Clara", "Oswald"
        )
        cust_headers = {"Authorization": f"Bearer {cust_token}"}

        self.assertEqual(
            requests.put(
                f"{self.base_url}/api/onboarding/profile-basics",
                headers=cust_headers,
                json={"country": "United Kingdom", "dial_code": "+44", "phone": "7700900456"},
                timeout=5,
            ).status_code,
            200,
        )

        intl_fields = {
            "legal_name": "International Applicant",
            "date_of_birth": "1990-08-19",
            "residential_address": "221B Baker Street, London",
        }
        pdf_bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n"
        doc_res = requests.post(
            f"{self.base_url}/api/onboarding/identity/document",
            headers=cust_headers,
            data={"method": "license", **intl_fields},
            files={"file": ("driver-license.pdf", pdf_bytes, "application/pdf")},
            timeout=5,
        )
        self.assertEqual(doc_res.status_code, 201, doc_res.text)
        doc_id = doc_res.json()["document"]["id"]

        detail_res = requests.get(
            f"{self.base_url}/api/admin/users/{cust_id}",
            headers=admin_headers,
            timeout=5,
        )
        self.assertEqual(detail_res.status_code, 200)
        docs = detail_res.json()["profileVerification"]["kycDocuments"]
        self.assertEqual(len(docs), 1)
        self.assertEqual(docs[0]["fileName"], "driver-license.pdf")
        self.assertEqual(
            detail_res.json()["profileVerification"]["legalName"],
            "International Applicant",
        )

        # Customer must not access admin KYC document endpoint (403)
        self.assertEqual(
            requests.get(
                f"{self.base_url}/api/admin/users/{cust_id}/kyc-documents/{doc_id}",
                headers=cust_headers,
                timeout=5,
            ).status_code,
            403,
        )
        admin_file_res = requests.get(
            f"{self.base_url}/api/admin/users/{cust_id}/kyc-documents/{doc_id}",
            headers=admin_headers,
            timeout=5,
        )
        self.assertEqual(admin_file_res.status_code, 200)
        self.assertEqual(admin_file_res.content, pdf_bytes)

        # Rejecting without a reason must fail validation (422)
        no_reason = requests.patch(
            f"{self.base_url}/api/admin/users/{cust_id}/status",
            headers=admin_headers,
            json={"kyc_status": "rejected"},
            timeout=5,
        )
        self.assertEqual(no_reason.status_code, 422)

        reject_res = requests.patch(
            f"{self.base_url}/api/admin/users/{cust_id}/status",
            headers=admin_headers,
            json={"kyc_status": "rejected", "rejection_reason": "Image is blurry"},
            timeout=5,
        )
        self.assertEqual(reject_res.status_code, 200)
        self.assertEqual(reject_res.json()["user"]["kycStatus"], "rejected")
        self.assertEqual(reject_res.json()["user"]["kycRejectionReason"], "Image is blurry")

        # Customer resubmits -> uploads PNG -> Admin approves
        resub_res = requests.post(
            f"{self.base_url}/api/onboarding/resubmit",
            headers=cust_headers,
            timeout=5,
        )
        self.assertEqual(resub_res.status_code, 200)
        self.assertEqual(resub_res.json()["user"]["kycStatus"], "in_progress")
        self.assertEqual(resub_res.json()["user"]["kycRejectionReason"], "")

        png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
        reupload_res = requests.post(
            f"{self.base_url}/api/onboarding/identity/document",
            headers=cust_headers,
            data={"method": "passport", **intl_fields},
            files={"file": ("passport-clear.png", png_bytes, "image/png")},
            timeout=5,
        )
        self.assertEqual(reupload_res.status_code, 201)
        self.assertEqual(reupload_res.json()["user"]["kycStatus"], "pending_review")

        action_req_res = requests.patch(
            f"{self.base_url}/api/admin/users/{cust_id}/status",
            headers=admin_headers,
            json={
                "kyc_status": "action_required",
                "rejection_reason": "Please confirm address proof",
            },
            timeout=5,
        )
        self.assertEqual(action_req_res.status_code, 200)
        self.assertEqual(action_req_res.json()["user"]["kycStatus"], "action_required")
        self.assertEqual(action_req_res.json()["user"]["kycStep"], 1)

        approve_res = requests.patch(
            f"{self.base_url}/api/admin/users/{cust_id}/status",
            headers=admin_headers,
            json={"kyc_status": "approved"},
            timeout=5,
        )
        self.assertEqual(approve_res.status_code, 200)
        self.assertEqual(approve_res.json()["user"]["kycStatus"], "approved")
        self.assertTrue(approve_res.json()["user"]["onboardingCompleted"])
        self.assertEqual(approve_res.json()["user"]["tier"], "Tier 2")

        reverify_res = requests.patch(
            f"{self.base_url}/api/admin/users/{cust_id}/status",
            headers=admin_headers,
            json={
                "kyc_status": "reverification_required",
                "rejection_reason": "Passport expired, upload renewed copy",
            },
            timeout=5,
        )
        self.assertEqual(reverify_res.status_code, 200)
        self.assertEqual(reverify_res.json()["user"]["kycStatus"], "reverification_required")
        self.assertFalse(reverify_res.json()["user"]["onboardingCompleted"])

    def test_admin_live_transfer_retry_and_provider_reconciliation(self):
        import json
        from unittest import mock

        class _FakeResp:
            def __init__(self, status_code: int, payload: dict):
                self.status = status_code
                self._raw = json.dumps(payload).encode("utf-8")

            def read(self):
                return self._raw

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

        login_res = requests.post(
            f"{self.base_url}/api/admin/auth/login",
            json={
                "email": "admin@paysplit.test",
                "password": "AdminPassword123!",
                "remember": True,
            },
            timeout=5,
        )
        admin_headers = {"Authorization": f"Bearer {login_res.json()['accessToken']}"}

        cust_id, cust_token = self._register_verified_customer(
            "retry.payout@paysplit.test", "Bola", "Retry"
        )
        cust_headers = {"Authorization": f"Bearer {cust_token}"}
        requests.patch(
            f"{self.base_url}/api/admin/users/{cust_id}/status",
            headers=admin_headers,
            json={"kyc_status": "approved"},
            timeout=5,
        )
        ben_id = requests.post(
            f"{self.base_url}/api/beneficiaries",
            headers=cust_headers,
            json={
                "bank_code": "044",
                "bank_name": "Access Bank",
                "account_number": "0123456789",
                "category": "Family",
            },
            timeout=5,
        ).json()["beneficiary"]["id"]

        with db_session() as conn:
            conn.execute(
                "UPDATE salary_profiles SET salary_balance = 50000 WHERE user_id = ?",
                (cust_id,),
            )
            cursor = conn.execute(
                """
                INSERT INTO transactions (
                    user_id, reference, destination, recipient_label, destination_type,
                    type, direction, category, status, amount, beneficiary_id,
                    is_test, failure_reason, created_at
                )
                VALUES (?, 'PAY-RETRY-001', 'Transfer to Chinedu Okafor', 'Chinedu Okafor',
                        'Beneficiary', 'beneficiary', 'outflow', 'Family', 'Failed',
                        20000, ?, 0, 'Initial timeout', '2026-12-11T10:00:00+00:00')
                """,
                (cust_id, ben_id),
            )
            failed_txn_id = cursor.lastrowid

        orig_key = config.PAYSTACK_SECRET_KEY
        orig_transfers = config.PAYSTACK_TRANSFERS_ENABLED
        config.PAYSTACK_SECRET_KEY = "sk_test_admin_retry"
        config.PAYSTACK_TRANSFERS_ENABLED = True

        def _fake_transfer_retry(req, timeout=15):
            if req.full_url.endswith("/transferrecipient"):
                return _FakeResp(201, {"status": True, "data": {"recipient_code": "RCP_ADMIN_01"}})
            if req.full_url.endswith("/transfer"):
                body = json.loads(req.data.decode("utf-8"))
                return _FakeResp(
                    200,
                    {
                        "status": True,
                        "data": {
                            "status": "pending",
                            "transfer_code": "TRF_ADMIN_RETRY_1",
                            "reference": body["reference"],
                        },
                    },
                )
            if "/transfer/verify/" in req.full_url:
                return _FakeResp(
                    200,
                    {
                        "status": True,
                        "data": {
                            "status": "success",
                            "transfer_code": "TRF_ADMIN_RETRY_1",
                            "reference": "PAY-RETRY-001-R1",
                        },
                    },
                )
            return _FakeResp(404, {"status": False})

        try:
            with mock.patch(
                "app.services.paystack_service.urllib_request.urlopen",
                side_effect=_fake_transfer_retry,
            ):
                # 1. Retry Failed transaction -> dispatches Paystack transfer -> becomes Pending
                retry1 = requests.post(
                    f"{self.base_url}/api/admin/transactions/{failed_txn_id}/retry",
                    headers=admin_headers,
                    timeout=5,
                )
                self.assertEqual(retry1.status_code, 200, retry1.text)
                self.assertEqual(retry1.json()["transaction"]["status"], "Pending")
                self.assertEqual(retry1.json()["transaction"]["transferCode"], "TRF_ADMIN_RETRY_1")

                # Balance debited 50,000 - 20,000 = 30,000
                with db_session() as conn:
                    bal = conn.execute(
                        "SELECT salary_balance FROM salary_profiles WHERE user_id = ?",
                        (cust_id,),
                    ).fetchone()["salary_balance"]
                    self.assertEqual(float(bal), 30000.0)

                # 2. Reconcile Pending transaction against Paystack /transfer/verify -> becomes Success
                retry2 = requests.post(
                    f"{self.base_url}/api/admin/transactions/{failed_txn_id}/retry",
                    headers=admin_headers,
                    timeout=5,
                )
                self.assertEqual(retry2.status_code, 200, retry2.text)
                self.assertEqual(retry2.json()["transaction"]["status"], "Success")
        finally:
            config.PAYSTACK_SECRET_KEY = orig_key
            config.PAYSTACK_TRANSFERS_ENABLED = orig_transfers


if __name__ == "__main__":
    unittest.main()
