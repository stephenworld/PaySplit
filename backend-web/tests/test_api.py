import base64
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import socket
import tempfile
import threading
import time
import unittest
from unittest import mock

import requests
import uvicorn

_MINIMAL_JPEG_B64 = base64.b64encode(
    b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9"
).decode("ascii")
TEST_FACE_JPEG_DATA_URI = f"data:image/jpeg;base64,{_MINIMAL_JPEG_B64}"
_MINIMAL_PNG_B64 = base64.b64encode(
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
).decode("ascii")
TEST_FACE_PNG_DATA_URI = f"data:image/png;base64,{_MINIMAL_PNG_B64}"


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


class PaySplitApiTestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp_dir = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls.temp_dir.name) / "test_paysplit.db"
        os.environ["PAYSPLIT_DB_PATH"] = str(cls.db_path)
        os.environ["PAYSPLIT_ENV"] = "development"
        os.environ["PAYSPLIT_DISABLE_DOTENV"] = "1"

        from app import config, database
        from app.main import app
        from app.services.bank_service import clear_bank_cache

        config.DATABASE_PATH = cls.db_path
        database.DATABASE_PATH = cls.db_path
        cls._orig_brevo_key = config.BREVO_API_KEY
        cls._orig_email_from = config.EMAIL_FROM
        cls._orig_paystack_key = config.PAYSTACK_SECRET_KEY
        cls._orig_shared_bank = config.PAYSTACK_SHARED_BANK_NAME
        cls._orig_shared_acct = config.PAYSTACK_SHARED_ACCOUNT_NUMBER
        cls._orig_shared_name = config.PAYSTACK_SHARED_ACCOUNT_NAME
        cls._orig_dva_mode = config.PAYSTACK_DVA_MODE
        cls._orig_transfers = config.PAYSTACK_TRANSFERS_ENABLED
        cls._orig_kyc_provider = config.KYC_PROVIDER
        config.BREVO_API_KEY = ""
        config.EMAIL_FROM = ""
        config.PAYSTACK_SECRET_KEY = ""
        config.PAYSTACK_SHARED_BANK_NAME = ""
        config.PAYSTACK_SHARED_ACCOUNT_NUMBER = ""
        config.PAYSTACK_SHARED_ACCOUNT_NAME = ""
        config.PAYSTACK_DVA_MODE = "shared"
        config.PAYSTACK_TRANSFERS_ENABLED = False
        config.KYC_PROVIDER = "local"
        clear_bank_cache()
        database.init_db()

        cls.port = _find_free_port()
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.server_config = uvicorn.Config(
            app, host="127.0.0.1", port=cls.port, log_level="error"
        )
        cls.server = uvicorn.Server(cls.server_config)
        cls.thread = threading.Thread(target=cls.server.run, daemon=True)
        cls.thread.start()

        for _ in range(40):
            try:
                r = requests.get(f"{cls.base_url}/api/health", timeout=0.5)
                if r.status_code == 200:
                    break
            except requests.RequestException:
                time.sleep(0.1)

    @classmethod
    def tearDownClass(cls):
        from app import config

        config.BREVO_API_KEY = cls._orig_brevo_key
        config.EMAIL_FROM = cls._orig_email_from
        config.PAYSTACK_SECRET_KEY = cls._orig_paystack_key
        config.PAYSTACK_SHARED_BANK_NAME = cls._orig_shared_bank
        config.PAYSTACK_SHARED_ACCOUNT_NUMBER = cls._orig_shared_acct
        config.PAYSTACK_SHARED_ACCOUNT_NAME = cls._orig_shared_name
        config.PAYSTACK_DVA_MODE = cls._orig_dva_mode
        config.PAYSTACK_TRANSFERS_ENABLED = cls._orig_transfers
        config.KYC_PROVIDER = cls._orig_kyc_provider
        from app.services.bank_service import clear_bank_cache

        clear_bank_cache()
        cls.server.should_exit = True
        cls.thread.join(timeout=3)
        cls.temp_dir.cleanup()

    def test_end_to_end_user_journey(self):
        # 1. Signup -> OTP verify -> Authenticated session
        signup_res = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": "Ada",
                "last_name": "Lovelace",
                "email": "ada@example.com",
                "password": "Password123!",
            },
            timeout=5,
        )
        self.assertEqual(signup_res.status_code, 201)
        dev_otp = signup_res.json()["devOtp"]

        verify_res = requests.post(
            f"{self.base_url}/api/auth/verify-otp",
            json={"email": "ada@example.com", "code": dev_otp, "purpose": "signup"},
            timeout=5,
        )
        self.assertEqual(verify_res.status_code, 200)
        token = verify_res.json()["accessToken"]
        headers = {"Authorization": f"Bearer {token}"}

        # 2. Protected route rejects unauthenticated access
        unauth_res = requests.get(f"{self.base_url}/api/dashboard/summary", timeout=5)
        self.assertEqual(unauth_res.status_code, 401)

        # 3. Initial dashboard summary is genuinely empty (zero mock data)
        summary_res = requests.get(
            f"{self.base_url}/api/dashboard/summary", headers=headers, timeout=5
        )
        self.assertEqual(summary_res.status_code, 200)
        summary = summary_res.json()
        self.assertEqual(summary["user"]["firstName"], "Ada")
        self.assertEqual(summary["wallets"], [])
        self.assertEqual(summary["splitRules"], [])
        self.assertEqual(summary["recentActivities"], [])
        self.assertEqual(summary["salaryBalance"], 0.0)

        # 3b. FR-06: Before KYC approval, restricted financial actions are blocked (403)
        draft_wallet = requests.post(
            f"{self.base_url}/api/wallets",
            headers=headers,
            json={"name": "Pre-KYC Vault", "category": "Savings", "target_amount": 50000},
            timeout=5,
        )
        self.assertEqual(draft_wallet.status_code, 201)
        pre_kyc_wallet_id = draft_wallet.json()["wallet"]["id"]

        blocked_active_rule = requests.post(
            f"{self.base_url}/api/split-rules",
            headers=headers,
            json={
                "name": "Blocked Active Rule",
                "priority": 1,
                "destination_type": "wallet",
                "wallet_id": pre_kyc_wallet_id,
                "method": "fixed",
                "value": 5000,
                "status": "active",
            },
            timeout=5,
        )
        self.assertEqual(blocked_active_rule.status_code, 403)

        draft_rule = requests.post(
            f"{self.base_url}/api/split-rules",
            headers=headers,
            json={
                "name": "Allowed Draft Rule",
                "priority": 1,
                "destination_type": "wallet",
                "wallet_id": pre_kyc_wallet_id,
                "method": "fixed",
                "value": 5000,
                "status": "draft",
            },
            timeout=5,
        )
        self.assertEqual(draft_rule.status_code, 201)
        draft_rule_id = draft_rule.json()["splitRule"]["id"]

        blocked_toggle = requests.patch(
            f"{self.base_url}/api/split-rules/{draft_rule_id}/toggle",
            headers=headers,
            timeout=5,
        )
        self.assertEqual(blocked_toggle.status_code, 403)

        blocked_deposit = requests.post(
            f"{self.base_url}/api/dashboard/salary/deposit",
            headers=headers,
            json={"amount": 100000},
            timeout=5,
        )
        self.assertEqual(blocked_deposit.status_code, 403)

        blocked_move = requests.post(
            f"{self.base_url}/api/wallets/{pre_kyc_wallet_id}/move",
            headers=headers,
            json={"amount": 1000, "direction": "from_salary"},
            timeout=5,
        )
        self.assertEqual(blocked_move.status_code, 403)

        # Clean up pre-KYC draft items so post-KYC counts stay focused
        requests.delete(f"{self.base_url}/api/split-rules/{draft_rule_id}", headers=headers, timeout=5)
        requests.delete(f"{self.base_url}/api/wallets/{pre_kyc_wallet_id}", headers=headers, timeout=5)

        # 4. Complete KYC onboarding
        self.assertEqual(
            requests.put(
                f"{self.base_url}/api/onboarding/profile-basics",
                headers=headers,
                json={"country": "Nigeria", "dial_code": "+234", "phone": "8031234567"},
                timeout=5,
            ).status_code,
            200,
        )
        init_kyc = requests.post(
            f"{self.base_url}/api/onboarding/identity/initiate",
            headers=headers,
            json={"region": "nigeria", "method": "bvn", "id_number": "22234918239"},
            timeout=5,
        )
        self.assertEqual(init_kyc.status_code, 200)
        kyc_otp = init_kyc.json()["devOtp"]

        self.assertEqual(
            requests.post(
                f"{self.base_url}/api/onboarding/identity/verify-otp",
                headers=headers,
                json={"code": kyc_otp},
                timeout=5,
            ).status_code,
            200,
        )
        liveness_res = requests.post(
            f"{self.base_url}/api/onboarding/liveness",
            headers=headers,
            json={"image_data": TEST_FACE_JPEG_DATA_URI},
            timeout=5,
        )
        self.assertEqual(liveness_res.status_code, 200)
        self.assertTrue(liveness_res.json()["user"]["onboardingCompleted"])
        self.assertEqual(liveness_res.json()["user"]["accountNumber"], "")
        self.assertEqual(liveness_res.json()["user"]["bankName"], "")

        # 5. Setup partitions: reject unverified bank link, then succeed with verified bank account
        invalid_setup_res = requests.post(
            f"{self.base_url}/api/dashboard/partitions/setup",
            headers=headers,
            json={
                "employer": "Analytical Engines Ltd",
                "currency": "NGN",
                "monthly_salary": 500000,
                "expected_payday": "28th",
                "payment_method_type": "bank",
                "payment_provider": "Access Bank",
            },
            timeout=5,
        )
        self.assertEqual(invalid_setup_res.status_code, 422)

        setup_res = requests.post(
            f"{self.base_url}/api/dashboard/partitions/setup",
            headers=headers,
            json={
                "employer": "Analytical Engines Ltd",
                "currency": "NGN",
                "monthly_salary": 500000,
                "expected_payday": "28th",
                "payment_method_type": "bank",
                "payment_provider": "Access Bank",
                "payment_bank_code": "044",
                "payment_account_number": "0123456789",
            },
            timeout=5,
        )
        self.assertEqual(setup_res.status_code, 200)
        self.assertEqual(
            setup_res.json()["linkedPaymentMethod"]["accountName"],
            "Chinedu Okafor",
        )
        self.assertEqual(
            setup_res.json()["linkedPaymentMethod"]["bankCode"],
            "044",
        )

        wallet_res = requests.post(
            f"{self.base_url}/api/wallets",
            headers=headers,
            json={
                "name": "Emergency Vault",
                "category": "Emergency",
                "description": "Medical and urgent buffer",
                "target_amount": 1000000,
                "accent": "red",
            },
            timeout=5,
        )
        self.assertEqual(wallet_res.status_code, 201)
        self.assertEqual(
            wallet_res.json()["wallet"]["description"], "Medical and urgent buffer"
        )
        wallet_id = wallet_res.json()["wallet"]["id"]

        banks_res = requests.get(
            f"{self.base_url}/api/banks",
            headers=headers,
            timeout=5,
        )
        self.assertEqual(banks_res.status_code, 200)
        banks_list = banks_res.json()["banks"]
        self.assertGreaterEqual(len(banks_list), 35)
        self.assertTrue(
            any(b["code"] == "044" and b["name"] == "Access Bank" for b in banks_list)
        )
        self.assertTrue(
            any(b["code"] == "50211" and b["name"] == "Kuda Bank" for b in banks_list)
        )

        resolve_res = requests.post(
            f"{self.base_url}/api/banks/resolve",
            headers=headers,
            json={"bank_code": "044", "account_number": "1234567898"},
            timeout=5,
        )
        self.assertEqual(resolve_res.status_code, 200)
        self.assertEqual(resolve_res.json()["accountName"], "Ali Dabbs")
        self.assertEqual(resolve_res.json()["bankCode"], "044")

        resolve_get_res = requests.get(
            f"{self.base_url}/api/banks/resolve",
            headers=headers,
            params={"bank_code": "044", "account_number": "1234567898"},
            timeout=5,
        )
        self.assertEqual(resolve_get_res.status_code, 200)
        self.assertEqual(resolve_get_res.json()["accountName"], "Ali Dabbs")

        verify_post_res = requests.post(
            f"{self.base_url}/api/banks/verify",
            headers=headers,
            json={"bank_name": "Access Bank", "account_number": "1234567898"},
            timeout=5,
        )
        self.assertEqual(verify_post_res.status_code, 200)
        self.assertEqual(verify_post_res.json()["accountName"], "Ali Dabbs")

        ben_res = requests.post(
            f"{self.base_url}/api/beneficiaries",
            headers=headers,
            json={
                "bank_name": "Access Bank",
                "account_number": "1234567898",
                "category": "Family Support",
                "narration": "Monthly upkeep",
            },
            timeout=5,
        )
        self.assertEqual(ben_res.status_code, 201)
        ben_id = ben_res.json()["beneficiary"]["id"]

        # FR-12: Revalidate bank/account changes on beneficiary update
        invalid_ben_edit = requests.patch(
            f"{self.base_url}/api/beneficiaries/{ben_id}",
            headers=headers,
            json={"bank_name": "GTBank", "account_number": "9999999999"},
            timeout=5,
        )
        self.assertEqual(invalid_ben_edit.status_code, 404)

        valid_ben_edit = requests.patch(
            f"{self.base_url}/api/beneficiaries/{ben_id}",
            headers=headers,
            json={
                "bank_name": "Access Bank",
                "account_number": "1234567898",
                "category": "Family",
            },
            timeout=5,
        )
        self.assertEqual(valid_ben_edit.status_code, 200)
        self.assertEqual(valid_ben_edit.json()["beneficiary"]["category"], "Family")

        # Create valid split rules & reject over-allocation
        rule1 = requests.post(
            f"{self.base_url}/api/split-rules",
            headers=headers,
            json={
                "name": "Emergency Split",
                "priority": 1,
                "destination_type": "wallet",
                "wallet_id": wallet_id,
                "method": "percentage",
                "value": 20,
            },
            timeout=5,
        )
        self.assertEqual(rule1.status_code, 201)

        over_rule = requests.post(
            f"{self.base_url}/api/split-rules",
            headers=headers,
            json={
                "name": "Too Large",
                "priority": 2,
                "destination_type": "beneficiary",
                "beneficiary_id": ben_id,
                "method": "percentage",
                "value": 90,
            },
            timeout=5,
        )
        self.assertEqual(over_rule.status_code, 422)

        rule2 = requests.post(
            f"{self.base_url}/api/split-rules",
            headers=headers,
            json={
                "name": "Upkeep",
                "priority": 2,
                "destination_type": "beneficiary",
                "beneficiary_id": ben_id,
                "method": "fixed",
                "value": 50000,
            },
            timeout=5,
        )
        self.assertEqual(rule2.status_code, 201)
        rule2_id = rule2.json()["splitRule"]["id"]

        # FR-14: Reject a second split rule for a wallet or beneficiary that already has one
        dup_wallet_rule = requests.post(
            f"{self.base_url}/api/split-rules",
            headers=headers,
            json={
                "name": "Duplicate Wallet Rule",
                "priority": 3,
                "destination_type": "wallet",
                "wallet_id": wallet_id,
                "method": "fixed",
                "value": 10000,
            },
            timeout=5,
        )
        self.assertEqual(dup_wallet_rule.status_code, 409)

        dup_ben_rule = requests.post(
            f"{self.base_url}/api/split-rules",
            headers=headers,
            json={
                "name": "Duplicate Ben Rule",
                "priority": 4,
                "destination_type": "beneficiary",
                "beneficiary_id": ben_id,
                "method": "fixed",
                "value": 10000,
            },
            timeout=5,
        )
        self.assertEqual(dup_ben_rule.status_code, 409)

        retarget_dup = requests.patch(
            f"{self.base_url}/api/split-rules/{rule2_id}",
            headers=headers,
            json={"destination_type": "wallet", "wallet_id": wallet_id},
            timeout=5,
        )
        self.assertEqual(retarget_dup.status_code, 409)

        # 6. Record salary deposit with Idempotency-Key & verify no duplicate split on replay
        deposit_headers = {**headers, "Idempotency-Key": "idem-deposit-001"}
        deposit_res = requests.post(
            f"{self.base_url}/api/dashboard/salary/deposit",
            headers=deposit_headers,
            json={"amount": 500000},
            timeout=5,
        )
        self.assertEqual(deposit_res.status_code, 200)
        after_deposit = deposit_res.json()
        self.assertEqual(after_deposit["salaryBalance"], 350000.0)
        self.assertEqual(after_deposit["wallets"][0]["balance"], 100000.0)
        self.assertEqual(after_deposit["beneficiaries"][0]["totalAllocated"], 50000.0)

        replay_deposit = requests.post(
            f"{self.base_url}/api/dashboard/salary/deposit",
            headers=deposit_headers,
            json={"amount": 500000},
            timeout=5,
        )
        self.assertEqual(replay_deposit.status_code, 200)
        self.assertEqual(replay_deposit.json()["salaryBalance"], 350000.0)

        # 7. Move funds from wallet back to salary balance with Idempotency-Key replay guard
        move_headers = {**headers, "Idempotency-Key": "idem-move-001"}
        move_res = requests.post(
            f"{self.base_url}/api/wallets/{wallet_id}/move",
            headers=move_headers,
            json={"amount": 25000, "direction": "to_salary"},
            timeout=5,
        )
        self.assertEqual(move_res.status_code, 200)
        self.assertEqual(move_res.json()["wallet"]["balance"], 75000.0)

        replay_move = requests.post(
            f"{self.base_url}/api/wallets/{wallet_id}/move",
            headers=move_headers,
            json={"amount": 25000, "direction": "to_salary"},
            timeout=5,
        )
        self.assertEqual(replay_move.status_code, 200)
        self.assertEqual(replay_move.json()["wallet"]["balance"], 75000.0)

        # 7b. FR-18 & FR-20: Manual Run Now evaluates active rules against unallocated salary balance
        # Salary balance is now 350,000 + 25,000 = 375,000.
        # Active rules: Emergency Split (20% of 375,000 = 75,000) + Upkeep (fixed 50,000) => 125,000 split, 250,000 remaining
        run_now_headers = {**headers, "Idempotency-Key": "idem-run-now-001"}
        run_now_res = requests.post(
            f"{self.base_url}/api/split-rules/run-now",
            headers=run_now_headers,
            timeout=5,
        )
        self.assertEqual(run_now_res.status_code, 200, run_now_res.text)
        manual_exec = run_now_res.json()["execution"]
        self.assertEqual(manual_exec["executionType"], "manual")
        self.assertEqual(manual_exec["submittedAmount"], 375000.0)
        self.assertEqual(manual_exec["allocatedWalletsTotal"], 75000.0)
        self.assertEqual(manual_exec["allocatedBeneficiariesTotal"], 50000.0)
        self.assertEqual(manual_exec["remainingAmount"], 250000.0)

        # Replaying Run Now with same Idempotency-Key does not double-split
        replay_run_now = requests.post(
            f"{self.base_url}/api/split-rules/run-now",
            headers=run_now_headers,
            timeout=5,
        )
        self.assertEqual(replay_run_now.status_code, 200)
        self.assertEqual(replay_run_now.json()["salaryBalance"], 250000.0)

        exec_hist = requests.get(
            f"{self.base_url}/api/split-rules/executions",
            headers=headers,
            timeout=5,
        )
        self.assertEqual(exec_hist.status_code, 200)
        self.assertEqual(len(exec_hist.json()["executions"]), 2)

        # Verify balanced double-entry ledger totals
        from app.database import db_session

        with db_session() as conn:
            ledger = conn.execute(
                """
                SELECT
                    COALESCE(SUM(CASE WHEN entry_side = 'debit' THEN amount ELSE 0 END), 0) AS debits,
                    COALESCE(SUM(CASE WHEN entry_side = 'credit' THEN amount ELSE 0 END), 0) AS credits,
                    COUNT(*) AS entry_count
                FROM ledger_entries
                """
            ).fetchone()
            self.assertGreater(ledger["entry_count"], 0)
            self.assertAlmostEqual(ledger["debits"], ledger["credits"], places=2)

        # 8. Transactions listing, date-range filters, CSV & PDF statements & PDF receipt
        txns_res = requests.get(
            f"{self.base_url}/api/transactions", headers=headers, timeout=5
        )
        self.assertEqual(txns_res.status_code, 200)
        self.assertEqual(txns_res.json()["total"], 6)
        first_txn_id = txns_res.json()["items"][0]["id"]

        future_filtered = requests.get(
            f"{self.base_url}/api/transactions",
            headers=headers,
            params={"date_from": "2099-01-01"},
            timeout=5,
        )
        self.assertEqual(future_filtered.status_code, 200)
        self.assertEqual(future_filtered.json()["total"], 0)

        csv_res = requests.get(
            f"{self.base_url}/api/transactions/export", headers=headers, timeout=5
        )
        self.assertEqual(csv_res.status_code, 200)
        self.assertIn("text/csv", csv_res.headers["content-type"])
        self.assertIn("PAY-", csv_res.text)

        pdf_res = requests.get(
            f"{self.base_url}/api/transactions/export/pdf", headers=headers, timeout=5
        )
        self.assertEqual(pdf_res.status_code, 200)
        self.assertIn("application/pdf", pdf_res.headers["content-type"])
        self.assertTrue(pdf_res.content.startswith(b"%PDF-1.4"))
        self.assertIn(b"Salary & Split Statement", pdf_res.content)

        receipt_res = requests.get(
            f"{self.base_url}/api/transactions/{first_txn_id}/receipt",
            headers=headers,
            timeout=5,
        )
        self.assertEqual(receipt_res.status_code, 200)
        self.assertIn("application/pdf", receipt_res.headers["content-type"])
        self.assertTrue(receipt_res.content.startswith(b"%PDF-1.4"))
        self.assertIn(b"Payment & Split Receipt", receipt_res.content)

        # 9. Profile update & password change + login
        prof_res = requests.patch(
            f"{self.base_url}/api/profile",
            headers=headers,
            json={
                "first_name": "Ada",
                "last_name": "Byron",
                "email": "ada@example.com",
                "dial_code": "+234",
                "phone": "8031234567",
                "employer": "Analytical Engines Ltd",
                "currency": "NGN",
                "monthly_salary": 500000,
                "expected_payday": "28th",
            },
            timeout=5,
        )
        self.assertEqual(prof_res.status_code, 200)
        self.assertEqual(prof_res.json()["user"]["lastName"], "Byron")

        pw_res = requests.post(
            f"{self.base_url}/api/profile/change-password",
            headers=headers,
            json={"current_password": "Password123!", "new_password": "NewPassword456!"},
            timeout=5,
        )
        self.assertEqual(pw_res.status_code, 200)

        login_res = requests.post(
            f"{self.base_url}/api/auth/login",
            json={"email": "ada@example.com", "password": "NewPassword456!"},
            timeout=5,
        )
        self.assertEqual(login_res.status_code, 200)

        # FR-09: Block wallet deletion while pending transactions exist
        temp_wallet_res = requests.post(
            f"{self.base_url}/api/wallets",
            headers=headers,
            json={
                "name": "Pending Check Wallet",
                "category": "Other",
                "no_target": True,
                "description": "Flexible pot",
            },
            timeout=5,
        )
        self.assertEqual(temp_wallet_res.status_code, 201)
        self.assertEqual(temp_wallet_res.json()["wallet"]["targetAmount"], 0)
        temp_wallet_id = temp_wallet_res.json()["wallet"]["id"]

        with db_session() as conn:
            wallet_owner = conn.execute(
                "SELECT user_id FROM wallets WHERE id = ?", (temp_wallet_id,)
            ).fetchone()["user_id"]
            conn.execute(
                """
                INSERT INTO transactions (
                    user_id, reference, destination, recipient_label, destination_type,
                    type, direction, category, status, amount, wallet_id, created_at
                )
                VALUES (?, ?, ?, ?, 'Wallet', 'wallet', 'outflow', 'Other', 'Pending', 5000.0, ?, ?)
                """,
                (
                    wallet_owner,
                    "PAY-PENDING-CHECK-1",
                    "Pending Check Wallet",
                    "Pending Check Wallet",
                    temp_wallet_id,
                    "2026-12-10T10:00:00+00:00",
                ),
            )

        blocked_del = requests.delete(
            f"{self.base_url}/api/wallets/{temp_wallet_id}", headers=headers, timeout=5
        )
        self.assertEqual(blocked_del.status_code, 422)

        with db_session() as conn:
            conn.execute(
                "UPDATE transactions SET status = 'Success' WHERE reference = ?",
                ("PAY-PENDING-CHECK-1",),
            )

        allowed_del = requests.delete(
            f"{self.base_url}/api/wallets/{temp_wallet_id}", headers=headers, timeout=5
        )
        self.assertEqual(allowed_del.status_code, 200)

        for health_path in ("/health", "/api/health"):
            health_res = requests.get(f"{self.base_url}{health_path}", timeout=5)
            self.assertEqual(health_res.status_code, 200)
            self.assertEqual(health_res.json(), {"status": "ok", "database": "ok"})

    def test_auth_validation_rate_limit_international_kyc_payday_and_closure(self):
        from app.helpers import compute_next_expected_date

        # FR-08: 31st clamps cleanly to last day of February
        self.assertEqual(
            compute_next_expected_date("31st", datetime(2026, 2, 1, tzinfo=timezone.utc)),
            "Feb 28, 2026",
        )
        self.assertEqual(
            compute_next_expected_date("31st", datetime(2024, 2, 1, tzinfo=timezone.utc)),
            "Feb 29, 2024",
        )

        # FR-01: Enforce password complexity on signup
        weak_signup = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": "Grace",
                "last_name": "Hopper",
                "email": "grace@example.com",
                "password": "weakpassword",
            },
            timeout=5,
        )
        self.assertEqual(weak_signup.status_code, 422)

        signup_res = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": "Grace",
                "last_name": "Hopper",
                "email": "grace@example.com",
                "password": "StrongPass123",
            },
            timeout=5,
        )
        self.assertEqual(signup_res.status_code, 201)
        signup_otp = signup_res.json()["devOtp"]

        # FR-01: Rate-limit immediate OTP resend requests
        resend_too_fast = requests.post(
            f"{self.base_url}/api/auth/resend-otp",
            json={"email": "grace@example.com", "purpose": "signup"},
            timeout=5,
        )
        self.assertEqual(resend_too_fast.status_code, 429)

        verify_res = requests.post(
            f"{self.base_url}/api/auth/verify-otp",
            json={"email": "grace@example.com", "code": signup_otp, "purpose": "signup"},
            timeout=5,
        )
        self.assertEqual(verify_res.status_code, 200)
        headers = {"Authorization": f"Bearer {verify_res.json()['accessToken']}"}

        # FR-03: Country phone length validation
        bad_phone = requests.put(
            f"{self.base_url}/api/onboarding/profile-basics",
            headers=headers,
            json={"country": "United Kingdom", "dial_code": "+44", "phone": "1234567"},
            timeout=5,
        )
        self.assertEqual(bad_phone.status_code, 422)

        good_phone = requests.put(
            f"{self.base_url}/api/onboarding/profile-basics",
            headers=headers,
            json={"country": "United Kingdom", "dial_code": "+44", "phone": "7700900123"},
            timeout=5,
        )
        self.assertEqual(good_phone.status_code, 200)
        self.assertEqual(good_phone.json()["user"]["kycStep"], 1)

        # FR-04: International KYC uses document upload & transitions to pending_review
        missing_intl = requests.post(
            f"{self.base_url}/api/onboarding/identity/initiate",
            headers=headers,
            json={"region": "international", "method": "passport", "id_number": "A09482711"},
            timeout=5,
        )
        self.assertEqual(missing_intl.status_code, 422)

        progress_res = requests.patch(
            f"{self.base_url}/api/onboarding/progress",
            headers=headers,
            json={"step": 2},
            timeout=5,
        )
        self.assertEqual(progress_res.status_code, 200)
        self.assertEqual(progress_res.json()["user"]["kycStep"], 2)

        intl_meta = {
            "legal_name": "Grace Hopper",
            "date_of_birth": "1992-05-14",
            "residential_address": "10 Downing St, London",
        }
        underage_doc = requests.post(
            f"{self.base_url}/api/onboarding/identity/document",
            headers=headers,
            data={
                "method": "passport",
                "legal_name": "Grace Hopper",
                "date_of_birth": "2015-05-14",
                "residential_address": "10 Downing St, London",
            },
            files={"file": ("uk-passport.png", b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR", "image/png")},
            timeout=5,
        )
        self.assertEqual(underage_doc.status_code, 422)

        bad_ext_doc = requests.post(
            f"{self.base_url}/api/onboarding/identity/document",
            headers=headers,
            data={"method": "passport", **intl_meta},
            files={"file": ("notes.txt", b"hello", "text/plain")},
            timeout=5,
        )
        self.assertEqual(bad_ext_doc.status_code, 422)

        oversized_doc = requests.post(
            f"{self.base_url}/api/onboarding/identity/document",
            headers=headers,
            data={"method": "passport", **intl_meta},
            files={
                "file": (
                    "huge.png",
                    b"\x89PNG\r\n\x1a\n" + (b"0" * (2 * 1024 * 1024 + 32)),
                    "image/png",
                )
            },
            timeout=5,
        )
        self.assertEqual(oversized_doc.status_code, 422)

        valid_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
        intl_doc_res = requests.post(
            f"{self.base_url}/api/onboarding/identity/document",
            headers=headers,
            data={"method": "passport", **intl_meta},
            files={"file": ("uk-passport.png", valid_png, "image/png")},
            timeout=5,
        )
        self.assertEqual(intl_doc_res.status_code, 201, intl_doc_res.text)
        self.assertEqual(intl_doc_res.json()["user"]["kycStatus"], "pending_review")
        self.assertEqual(intl_doc_res.json()["user"]["kycLegalName"], "Grace Hopper")
        self.assertEqual(intl_doc_res.json()["user"]["kycDob"], "1992-05-14")
        self.assertEqual(intl_doc_res.json()["user"]["kycAddress"], "10 Downing St, London")
        self.assertFalse(intl_doc_res.json()["user"]["onboardingCompleted"])
        doc_id = intl_doc_res.json()["document"]["id"]

        meta_res = requests.get(
            f"{self.base_url}/api/onboarding/kyc-document",
            headers=headers,
            timeout=5,
        )
        self.assertEqual(meta_res.status_code, 200)
        self.assertEqual(meta_res.json()["document"]["fileName"], "uk-passport.png")

        file_res = requests.get(
            f"{self.base_url}/api/onboarding/kyc-document/{doc_id}/file",
            headers=headers,
            timeout=5,
        )
        self.assertEqual(file_res.status_code, 200)
        self.assertEqual(file_res.content, valid_png)

        # FR-08 & FR-25: Payday 31st update, cash flow period query, support ticket & account closure
        prof_update = requests.patch(
            f"{self.base_url}/api/profile",
            headers=headers,
            json={
                "first_name": "Grace",
                "last_name": "Hopper",
                "email": "grace@example.com",
                "dial_code": "+44",
                "phone": "7700900123",
                "employer": "Navy Labs",
                "currency": "NGN",
                "monthly_salary": 300000,
                "expected_payday": "31st",
            },
            timeout=5,
        )
        self.assertEqual(prof_update.status_code, 200)

        summary_30d = requests.get(
            f"{self.base_url}/api/dashboard/summary?period=30d",
            headers=headers,
            timeout=5,
        )
        self.assertEqual(summary_30d.status_code, 200)
        self.assertEqual(summary_30d.json()["cashFlowPeriod"], "30d")
        self.assertEqual(summary_30d.json()["salaryIncome"]["expectedPayday"], "31st")
        self.assertGreaterEqual(len(summary_30d.json()["notifications"]), 1)

        read_all_res = requests.patch(
            f"{self.base_url}/api/dashboard/notifications/read-all",
            headers=headers,
            timeout=5,
        )
        self.assertEqual(read_all_res.status_code, 200)
        after_read_all = requests.get(
            f"{self.base_url}/api/dashboard/summary?period=30d",
            headers=headers,
            timeout=5,
        )
        self.assertEqual(after_read_all.json()["notifications"], [])

        support_res = requests.post(
            f"{self.base_url}/api/profile/support",
            headers=headers,
            json={"subject": "KYC timeline", "message": "When will my UK passport be reviewed?"},
            timeout=5,
        )
        self.assertEqual(support_res.status_code, 201)
        self.assertTrue(support_res.json()["ticketId"].startswith("SUP-"))

        bad_close = requests.post(
            f"{self.base_url}/api/profile/close-account",
            headers=headers,
            json={"password": "WrongPassword1", "confirmation": "CLOSE"},
            timeout=5,
        )
        self.assertEqual(bad_close.status_code, 400)

        close_res = requests.post(
            f"{self.base_url}/api/profile/close-account",
            headers=headers,
            json={"password": "StrongPass123", "confirmation": "CLOSE"},
            timeout=5,
        )
        self.assertEqual(close_res.status_code, 200)
        self.assertTrue(close_res.json()["closed"])

        after_close_login = requests.post(
            f"{self.base_url}/api/auth/login",
            json={"email": "grace@example.com", "password": "StrongPass123"},
            timeout=5,
        )
        self.assertEqual(after_close_login.status_code, 403)

    def test_cors_preflight_allows_idempotency_key_header(self):
        for path in (
            "/api/dashboard/salary/deposit",
            "/api/admin/users/1/pay-salary",
            "/api/wallets/1/move",
            "/api/split-rules/run-now",
        ):
            preflight = requests.options(
                f"{self.base_url}{path}",
                headers={
                    "Origin": "http://localhost:5173",
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": "authorization,content-type,idempotency-key",
                },
                timeout=5,
            )
            self.assertEqual(preflight.status_code, 200)
            allowed_headers = preflight.headers.get(
                "access-control-allow-headers", ""
            ).lower()
            self.assertIn("idempotency-key", allowed_headers)

    def test_live_paystack_bank_cache_and_account_resolution(self):
        from app import config
        from app.services import bank_service

        signup_res = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": "Bank",
                "last_name": "Tester",
                "email": "paystack-banks@example.com",
                "password": "Password123!",
            },
            timeout=5,
        )
        self.assertEqual(signup_res.status_code, 201)
        dev_otp = signup_res.json()["devOtp"]
        verify_res = requests.post(
            f"{self.base_url}/api/auth/verify-otp",
            json={
                "email": "paystack-banks@example.com",
                "code": dev_otp,
                "purpose": "signup",
            },
            timeout=5,
        )
        self.assertEqual(verify_res.status_code, 200)
        token = verify_res.json()["accessToken"]
        headers = {"Authorization": f"Bearer {token}"}

        class _MockResponse:
            def __init__(self, status_code: int, payload: dict):
                self.status = status_code
                self._raw = json.dumps(payload).encode("utf-8")

            def read(self):
                return self._raw

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

        calls = []

        def _fake_urlopen(req, timeout=10):
            url = req.full_url
            calls.append(url)
            if "/bank/resolve" in url:
                if "account_number=0000000000" in url:
                    return _MockResponse(
                        422,
                        {"status": False, "message": "Could not resolve account name."},
                    )
                if "account_number=9999999999" in url or "bank_code=044" in url:
                    return _MockResponse(
                        429,
                        {
                            "status": False,
                            "message": "Test mode daily limit of 3 live bank resolves exceeded.",
                        },
                    )
                return _MockResponse(
                    200,
                    {
                        "status": True,
                        "data": {
                            "account_number": "0123456789",
                            "account_name": "LIVE PAYSTACK USER",
                            "bank_id": 1,
                        },
                    },
                )
            return _MockResponse(
                200,
                {
                    "status": True,
                    "data": [
                        {"code": "044", "name": "Access Bank", "active": True},
                        {"code": "999", "name": "Mock Live Bank", "active": True},
                        {"code": "998", "name": "Inactive Bank", "active": False},
                    ],
                },
            )

        orig_key = config.PAYSTACK_SECRET_KEY
        bank_service.clear_bank_cache()
        try:
            config.PAYSTACK_SECRET_KEY = "sk_test_mocked_key"
            with mock.patch(
                "app.services.bank_service.urllib_request.urlopen",
                side_effect=_fake_urlopen,
            ):
                first = requests.get(
                    f"{self.base_url}/api/banks",
                    headers=headers,
                    timeout=5,
                )
                self.assertEqual(first.status_code, 200)
                bank_names = {b["name"] for b in first.json()["banks"]}
                self.assertIn("Mock Live Bank", bank_names)
                self.assertNotIn("Inactive Bank", bank_names)

                second = requests.get(
                    f"{self.base_url}/api/banks",
                    headers=headers,
                    timeout=5,
                )
                self.assertEqual(second.status_code, 200)
                bank_list_calls = [u for u in calls if "/bank?" in u]
                self.assertEqual(len(bank_list_calls), 1)

                ok_resolve = requests.post(
                    f"{self.base_url}/api/banks/resolve",
                    headers=headers,
                    json={"bank_code": "999", "account_number": "0123456789"},
                    timeout=5,
                )
                self.assertEqual(ok_resolve.status_code, 200)
                self.assertEqual(ok_resolve.json()["accountName"], "LIVE PAYSTACK USER")
                self.assertEqual(ok_resolve.json()["bankName"], "Mock Live Bank")

                ok_cached = requests.post(
                    f"{self.base_url}/api/banks/resolve",
                    headers=headers,
                    json={"bank_code": "999", "account_number": "0123456789"},
                    timeout=5,
                )
                self.assertEqual(ok_cached.status_code, 200)
                self.assertEqual(
                    len([u for u in calls if "/bank/resolve" in u and "bank_code=999" in u]),
                    1,
                )

                bad_resolve = requests.post(
                    f"{self.base_url}/api/banks/resolve",
                    headers=headers,
                    json={"bank_code": "999", "account_number": "0000000000"},
                    timeout=5,
                )
                self.assertEqual(bad_resolve.status_code, 404)

                rate_limited = requests.post(
                    f"{self.base_url}/api/banks/resolve",
                    headers=headers,
                    json={"bank_code": "999", "account_number": "9999999999"},
                    timeout=5,
                )
                self.assertEqual(rate_limited.status_code, 429)

                dev_fallback_on_429 = requests.post(
                    f"{self.base_url}/api/banks/resolve",
                    headers=headers,
                    json={"bank_code": "044", "account_number": "0123456789"},
                    timeout=5,
                )
                self.assertEqual(dev_fallback_on_429.status_code, 200)
                self.assertEqual(dev_fallback_on_429.json()["accountName"], "Chinedu Okafor")
        finally:
            config.PAYSTACK_SECRET_KEY = orig_key
            bank_service.clear_bank_cache()

    def test_shared_paystack_checkout_webhook_and_idempotency(self):
        import hashlib
        import hmac
        from app import config

        signup_res = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": "Chika",
                "last_name": "Nwachukwu",
                "email": "chika.checkout@example.com",
                "phone": "08031234567",
                "password": "Password123!",
            },
            timeout=5,
        )
        self.assertEqual(signup_res.status_code, 201)
        dev_otp = signup_res.json()["devOtp"]
        verify_res = requests.post(
            f"{self.base_url}/api/auth/verify-otp",
            json={
                "email": "chika.checkout@example.com",
                "code": dev_otp,
                "purpose": "signup",
            },
            timeout=5,
        )
        self.assertEqual(verify_res.status_code, 200)
        token = verify_res.json()["accessToken"]
        user_id = verify_res.json()["user"]["id"]
        self.assertEqual(verify_res.json()["user"]["phone"], "08031234567")
        headers = {"Authorization": f"Bearer {token}"}

        # Create a wallet and an active split rule (requires KYC approval first? Wait: check if KYC gate applies to active rules)
        # Complete Nigeria KYC so an active rule can be tested with Paystack inflow
        requests.post(
            f"{self.base_url}/api/onboarding/identity/initiate",
            headers=headers,
            json={"region": "nigeria", "method": "bvn", "id_number": "22233344455"},
            timeout=5,
        )
        kyc_otp_row = requests.post(
            f"{self.base_url}/api/onboarding/identity/initiate",
            headers=headers,
            json={"region": "nigeria", "method": "bvn", "id_number": "22233344455"},
            timeout=5,
        ).json()["devOtp"]
        requests.post(
            f"{self.base_url}/api/onboarding/identity/verify-otp",
            headers=headers,
            json={"code": kyc_otp_row},
            timeout=5,
        )
        requests.post(
            f"{self.base_url}/api/onboarding/liveness",
            headers=headers,
            json={"image_data": TEST_FACE_JPEG_DATA_URI},
            timeout=5,
        )

        wallet_res = requests.post(
            f"{self.base_url}/api/wallets",
            headers=headers,
            json={"name": "Paystack Rent Vault", "category": "Rent", "target_amount": 200000},
            timeout=5,
        )
        self.assertEqual(wallet_res.status_code, 201)
        wallet_id = wallet_res.json()["wallet"]["id"]

        rule_res = requests.post(
            f"{self.base_url}/api/split-rules",
            headers=headers,
            json={
                "name": "Rent 40%",
                "priority": 1,
                "destination_type": "wallet",
                "wallet_id": wallet_id,
                "method": "percentage",
                "value": 40,
                "status": "active",
            },
            timeout=5,
        )
        self.assertEqual(rule_res.status_code, 201)

        class _MockResp:
            def __init__(self, status_code: int, payload: dict):
                self.status = status_code
                self._raw = json.dumps(payload).encode("utf-8")

            def read(self):
                return self._raw

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

        captured_init_bodies = []

        def _fake_paystack_urlopen(req, timeout=15):
            url = req.full_url
            if "/transaction/initialize" in url:
                body = json.loads(req.data.decode("utf-8"))
                captured_init_bodies.append(body)
                return _MockResp(
                    200,
                    {
                        "status": True,
                        "data": {
                            "authorization_url": "https://checkout.paystack.com/mock-session",
                            "access_code": "mock_access_code",
                            "reference": body["reference"],
                        },
                    },
                )
            if "/transaction/verify/" in url:
                ref = url.rsplit("/", 1)[-1]
                return _MockResp(
                    200,
                    {
                        "status": True,
                        "data": {
                            "status": "success",
                            "reference": ref,
                            "amount": 10000000,  # NGN 100,000 in kobo
                            "currency": "NGN",
                            "channel": "card",
                            "metadata": {"user_id": user_id},
                            "customer": {"email": "chika.checkout@example.com"},
                        },
                    },
                )
            raise AssertionError(f"Unexpected Paystack URL: {url}")

        orig_key = config.PAYSTACK_SECRET_KEY
        orig_bank = config.PAYSTACK_SHARED_BANK_NAME
        orig_acct = config.PAYSTACK_SHARED_ACCOUNT_NUMBER
        try:
            config.PAYSTACK_SECRET_KEY = "sk_test_webhook_secret"
            config.PAYSTACK_SHARED_BANK_NAME = "Wema Bank"
            config.PAYSTACK_SHARED_ACCOUNT_NUMBER = "7810001234"

            shared_res = requests.get(
                f"{self.base_url}/api/payments/shared-account",
                headers=headers,
                timeout=5,
            )
            self.assertEqual(shared_res.status_code, 200)
            self.assertEqual(shared_res.json()["sharedPaystackAccount"]["accountNumber"], "7810001234")

            with mock.patch(
                "app.services.paystack_service.urllib_request.urlopen",
                side_effect=_fake_paystack_urlopen,
            ):
                init_res = requests.post(
                    f"{self.base_url}/api/payments/initialize",
                    headers=headers,
                    json={"amount": 100000},
                    timeout=5,
                )
                self.assertEqual(init_res.status_code, 200, init_res.text)
                ref = init_res.json()["reference"]
                self.assertEqual(init_res.json()["authorizationUrl"], "https://checkout.paystack.com/mock-session")
                self.assertEqual(captured_init_bodies[0]["amount"], 10000000)
                self.assertEqual(captured_init_bodies[0]["metadata"]["user_id"], user_id)

                verify_pay = requests.get(
                    f"{self.base_url}/api/payments/verify/{ref}",
                    headers=headers,
                    timeout=5,
                )
                self.assertEqual(verify_pay.status_code, 200, verify_pay.text)
                self.assertEqual(verify_pay.json()["status"], "success")
                self.assertFalse(verify_pay.json()["alreadyProcessed"])

                # Second verify is strictly idempotent (no double credit)
                verify_again = requests.get(
                    f"{self.base_url}/api/payments/verify/{ref}",
                    headers=headers,
                    timeout=5,
                )
                self.assertEqual(verify_again.status_code, 200)
                self.assertTrue(verify_again.json()["alreadyProcessed"])

            # Invalid webhook signature -> 401
            bad_webhook = requests.post(
                f"{self.base_url}/api/webhooks/paystack",
                headers={"x-paystack-signature": "bad-sig"},
                json={"event": "charge.success", "data": {"reference": ref}},
                timeout=5,
            )
            self.assertEqual(bad_webhook.status_code, 401)

            # Valid webhook for the same reference -> idempotent alreadyProcessed=True
            dup_body = json.dumps(
                {
                    "event": "charge.success",
                    "data": {
                        "reference": ref,
                        "amount": 10000000,
                        "currency": "NGN",
                        "channel": "card",
                        "metadata": {"user_id": user_id},
                        "customer": {"email": "chika.checkout@example.com"},
                    },
                }
            ).encode("utf-8")
            dup_sig = hmac.new(
                b"sk_test_webhook_secret", dup_body, hashlib.sha512
            ).hexdigest()
            dup_webhook = requests.post(
                f"{self.base_url}/api/webhooks/paystack",
                headers={
                    "x-paystack-signature": dup_sig,
                    "content-type": "application/json",
                },
                data=dup_body,
                timeout=5,
            )
            self.assertEqual(dup_webhook.status_code, 200)
            self.assertTrue(dup_webhook.json()["alreadyProcessed"])

            # Valid webhook with email fallback (no metadata) -> credits & splits NGN 50,000
            email_body = json.dumps(
                {
                    "event": "charge.success",
                    "data": {
                        "reference": "PAYSTACK-EMAIL-FALLBACK-001",
                        "amount": 5000000,  # NGN 50,000
                        "currency": "NGN",
                        "channel": "dedicated_nuban",
                        "customer": {"email": "chika.checkout@example.com"},
                    },
                }
            ).encode("utf-8")
            email_sig = hmac.new(
                b"sk_test_webhook_secret", email_body, hashlib.sha512
            ).hexdigest()
            email_webhook = requests.post(
                f"{self.base_url}/webhooks/paystack",
                headers={
                    "x-paystack-signature": email_sig,
                    "content-type": "application/json",
                },
                data=email_body,
                timeout=5,
            )
            self.assertEqual(email_webhook.status_code, 200, email_webhook.text)
            self.assertFalse(email_webhook.json()["alreadyProcessed"])

            # Check balances: NGN 150,000 total paid -> 40% (60,000) in wallet, 60% (90,000) remaining salaryBalance
            summary = requests.get(
                f"{self.base_url}/api/dashboard/summary",
                headers=headers,
                timeout=5,
            ).json()
            self.assertEqual(summary["salaryBalance"], 90000.0)
            self.assertEqual(summary["wallets"][0]["balance"], 60000.0)
        finally:
            config.PAYSTACK_SECRET_KEY = orig_key
            config.PAYSTACK_SHARED_BANK_NAME = orig_bank
            config.PAYSTACK_SHARED_ACCOUNT_NUMBER = orig_acct

    def test_platform_limits_percentage_sum_and_transfer_fee(self):
        from app import config
        from app.database import db_session

        signup_res = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": "Kemi",
                "last_name": "Balogun",
                "email": "kemi.limits@example.com",
                "password": "Password123!",
            },
            timeout=5,
        )
        self.assertEqual(signup_res.status_code, 201)
        otp = signup_res.json()["devOtp"]
        token = requests.post(
            f"{self.base_url}/api/auth/verify-otp",
            json={"email": "kemi.limits@example.com", "code": otp, "purpose": "signup"},
            timeout=5,
        ).json()["accessToken"]
        headers = {"Authorization": f"Bearer {token}"}

        # Complete Nigeria KYC
        kyc_otp = requests.post(
            f"{self.base_url}/api/onboarding/identity/initiate",
            headers=headers,
            json={"region": "nigeria", "method": "bvn", "id_number": "22233344466"},
            timeout=5,
        ).json()["devOtp"]
        requests.post(
            f"{self.base_url}/api/onboarding/identity/verify-otp",
            headers=headers,
            json={"code": kyc_otp},
            timeout=5,
        )
        requests.post(
            f"{self.base_url}/api/onboarding/liveness",
            headers=headers,
            json={"image_data": TEST_FACE_JPEG_DATA_URI},
            timeout=5,
        )

        # Even with monthly_salary == 0, percentage rules cannot sum > 100%
        w1 = requests.post(
            f"{self.base_url}/api/wallets",
            headers=headers,
            json={"name": "Vault 1", "category": "Savings"},
            timeout=5,
        ).json()["wallet"]["id"]
        w2 = requests.post(
            f"{self.base_url}/api/wallets",
            headers=headers,
            json={"name": "Vault 2", "category": "Rent"},
            timeout=5,
        ).json()["wallet"]["id"]

        r1 = requests.post(
            f"{self.base_url}/api/split-rules",
            headers=headers,
            json={
                "name": "Rule 60%",
                "priority": 1,
                "destination_type": "wallet",
                "wallet_id": w1,
                "method": "percentage",
                "value": 60,
                "status": "active",
            },
            timeout=5,
        )
        self.assertEqual(r1.status_code, 201)

        r2 = requests.post(
            f"{self.base_url}/api/split-rules",
            headers=headers,
            json={
                "name": "Rule 50% Over",
                "priority": 2,
                "destination_type": "wallet",
                "wallet_id": w2,
                "method": "percentage",
                "value": 50,
                "status": "active",
            },
            timeout=5,
        )
        self.assertEqual(r2.status_code, 422)

        # Customer deposit below min_salary_payin_ngn (1000) is rejected
        too_low_deposit = requests.post(
            f"{self.base_url}/api/dashboard/salary/deposit",
            headers=headers,
            json={"amount": 500},
            timeout=5,
        )
        self.assertEqual(too_low_deposit.status_code, 422)

        orig_key = config.PAYSTACK_SECRET_KEY
        config.PAYSTACK_SECRET_KEY = "sk_test_limits"
        try:
            too_low_paystack = requests.post(
                f"{self.base_url}/api/payments/initialize",
                headers=headers,
                json={"amount": 500},
                timeout=5,
            )
            self.assertEqual(too_low_paystack.status_code, 422)
        finally:
            config.PAYSTACK_SECRET_KEY = orig_key

        # Transfer fee deduction on external beneficiary payouts
        ben_id = requests.post(
            f"{self.base_url}/api/beneficiaries",
            headers=headers,
            json={
                "bank_code": "044",
                "bank_name": "Access Bank",
                "account_number": "0123456789",
                "category": "Family",
            },
            timeout=5,
        ).json()["beneficiary"]["id"]

        requests.post(
            f"{self.base_url}/api/split-rules",
            headers=headers,
            json={
                "name": "Family 10k",
                "priority": 2,
                "destination_type": "beneficiary",
                "beneficiary_id": ben_id,
                "method": "fixed",
                "value": 10000,
                "status": "active",
            },
            timeout=5,
        )

        with db_session() as conn:
            conn.execute("UPDATE platform_settings SET transfer_fee_ngn = 50 WHERE id = 1")

        try:
            dep = requests.post(
                f"{self.base_url}/api/dashboard/salary/deposit",
                headers=headers,
                json={"amount": 100000},
                timeout=5,
            )
            self.assertEqual(dep.status_code, 200, dep.text)
            data = dep.json()
            # 60,000 wallet + 10,000 beneficiary + 50 fee = 70,050 -> remaining 29,950
            self.assertEqual(data["salaryBalance"], 29950.0)
            self.assertEqual(data["transferFeeNgn"], 50.0)
            ben_tx = next(
                t for t in data["recentActivities"] if t["type"] == "beneficiary"
            )
            self.assertEqual(ben_tx["feeAmount"], 50.0)
        finally:
            with db_session() as conn:
                conn.execute("UPDATE platform_settings SET transfer_fee_ngn = 0 WHERE id = 1")

    def test_dedicated_dva_and_transfer_lifecycle_with_mocked_paystack(self):
        from app import config, database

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

        import hashlib
        import hmac

        def _sign(body_bytes: bytes, secret: str) -> str:
            return hmac.new(secret.encode("utf-8"), body_bytes, hashlib.sha512).hexdigest()

        orig_key = config.PAYSTACK_SECRET_KEY
        orig_dva_mode = config.PAYSTACK_DVA_MODE
        orig_transfers = config.PAYSTACK_TRANSFERS_ENABLED
        config.PAYSTACK_SECRET_KEY = "sk_test_milestone3_secret"
        config.PAYSTACK_DVA_MODE = "dedicated"
        config.PAYSTACK_TRANSFERS_ENABLED = True

        # Sign up and verify customer
        signup_res = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": "Kemi",
                "last_name": "Ogun",
                "email": "kemi.dva@example.com",
                "password": "Password123!",
            },
            timeout=5,
        )
        self.assertEqual(signup_res.status_code, 201)
        verify_res = requests.post(
            f"{self.base_url}/api/auth/verify-otp",
            json={"email": "kemi.dva@example.com", "code": signup_res.json()["devOtp"], "purpose": "signup"},
            timeout=5,
        )
        headers = {"Authorization": f"Bearer {verify_res.json()['accessToken']}"}

        requests.put(
            f"{self.base_url}/api/onboarding/profile-basics",
            headers=headers,
            json={"country": "Nigeria", "dial_code": "+234", "phone": "8031112233"},
            timeout=5,
        )
        id_init = requests.post(
            f"{self.base_url}/api/onboarding/identity/initiate",
            headers=headers,
            json={"region": "nigeria", "method": "bvn", "id_number": "22233344455"},
            timeout=5,
        )
        self.assertEqual(id_init.status_code, 200)
        requests.post(
            f"{self.base_url}/api/onboarding/identity/verify-otp",
            headers=headers,
            json={"code": id_init.json()["devOtp"]},
            timeout=5,
        )

        # 1. Mock async pending DVA assignment on liveness completion -> webhook assigns NUBAN -> charge.success routes via receiver NUBAN -> transfer executes & reverses
        paystack_calls: list[str] = []

        def _fake_paystack(req, timeout=15):
            url = req.full_url
            paystack_calls.append(url)
            if url.endswith("/customer"):
                return _FakeResp(
                    200,
                    {"status": True, "data": {"customer_code": "CUS_KEMI001"}},
                )
            if url.endswith("/dedicated_account"):
                # Simulate asynchronous pending assignment first
                return _FakeResp(
                    200,
                    {"status": True, "data": {"assigned": False, "bank": {"slug": "titan-paystack"}}},
                )
            if url.endswith("/transferrecipient"):
                return _FakeResp(
                    201,
                    {"status": True, "data": {"recipient_code": "RCP_M3_001"}},
                )
            if url.endswith("/transfer"):
                body_json = json.loads(req.data.decode("utf-8"))
                return _FakeResp(
                    200,
                    {
                        "status": True,
                        "data": {
                            "status": "pending",
                            "transfer_code": "TRF_M3_001",
                            "reference": body_json["reference"],
                        },
                    },
                )
            return _FakeResp(404, {"status": False, "message": "Unhandled test URL"})

        try:
            with mock.patch(
                "app.services.paystack_service.urllib_request.urlopen",
                side_effect=_fake_paystack,
            ):
                live_res = requests.post(
                    f"{self.base_url}/api/onboarding/liveness",
                    headers=headers,
                    json={"image_data": TEST_FACE_JPEG_DATA_URI},
                    timeout=5,
                )
                self.assertEqual(live_res.status_code, 200, live_res.text)
                self.assertEqual(live_res.json()["user"]["dvaStatus"], "pending")
                self.assertEqual(live_res.json()["user"]["accountNumber"], "")

                # Webhook dedicatedaccount.assign.success activates DVA
                dva_hook_payload = json.dumps(
                    {
                        "event": "dedicatedaccount.assign.success",
                        "data": {
                            "customer": {"customer_code": "CUS_KEMI001", "email": "kemi.dva@example.com"},
                            "dedicated_account": {
                                "id": 9981,
                                "account_number": "9900112233",
                                "account_name": "PAYSPLIT / KEMI OGUN",
                                "bank": {"name": "Paystack-Titan", "slug": "titan-paystack"},
                            },
                        },
                    }
                ).encode("utf-8")
                hook1 = requests.post(
                    f"{self.base_url}/api/webhooks/paystack",
                    data=dva_hook_payload,
                    headers={
                        "Content-Type": "application/json",
                        "x-paystack-signature": _sign(dva_hook_payload, config.PAYSTACK_SECRET_KEY),
                    },
                    timeout=5,
                )
                self.assertEqual(hook1.status_code, 200, hook1.text)
                self.assertEqual(hook1.json()["dvaStatus"], "active")

                summary_after_dva = requests.get(
                    f"{self.base_url}/api/dashboard/summary",
                    headers=headers,
                    timeout=5,
                ).json()
                self.assertEqual(summary_after_dva["user"]["accountNumber"], "9900112233")
                self.assertEqual(summary_after_dva["user"]["bankName"], "Paystack-Titan")

                # Create beneficiary & active rule (50,000 fixed)
                ben = requests.post(
                    f"{self.base_url}/api/beneficiaries",
                    headers=headers,
                    json={
                        "bank_code": "044",
                        "bank_name": "Access Bank",
                        "account_number": "0123456789",
                        "category": "Rent",
                    },
                    timeout=5,
                ).json()["beneficiary"]
                requests.post(
                    f"{self.base_url}/api/split-rules",
                    headers=headers,
                    json={
                        "name": "Rent Transfer",
                        "priority": 1,
                        "destination_type": "beneficiary",
                        "beneficiary_id": ben["id"],
                        "method": "fixed",
                        "value": 50000,
                        "status": "active",
                    },
                    timeout=5,
                )

                # Inbound DVA charge.success without metadata -> routes via authorization.receiver_bank_account_number
                inflow_payload = json.dumps(
                    {
                        "event": "charge.success",
                        "data": {
                            "reference": "DVA-INFLOW-9901",
                            "amount": 12000000,  # 120,000 NGN
                            "currency": "NGN",
                            "channel": "dedicated_nuban",
                            "authorization": {"receiver_bank_account_number": "9900112233"},
                        },
                    }
                ).encode("utf-8")
                hook2 = requests.post(
                    f"{self.base_url}/api/webhooks/paystack",
                    data=inflow_payload,
                    headers={
                        "Content-Type": "application/json",
                        "x-paystack-signature": _sign(inflow_payload, config.PAYSTACK_SECRET_KEY),
                    },
                    timeout=5,
                )
                self.assertEqual(hook2.status_code, 200, hook2.text)

                # Verify beneficiary payout transaction is Pending and balance deducted (120,000 - 50,000 = 70,000)
                dash_mid = requests.get(
                    f"{self.base_url}/api/dashboard/summary",
                    headers=headers,
                    timeout=5,
                ).json()
                self.assertEqual(dash_mid["salaryBalance"], 70000.0)
                ben_tx = next(t for t in dash_mid["recentActivities"] if t["type"] == "beneficiary")
                self.assertEqual(ben_tx["status"], "Pending")
                self.assertEqual(ben_tx["transferCode"], "TRF_M3_001")

                # transfer.failed webhook reverses transfer and refunds 50,000 -> balance becomes 120,000
                trf_fail_payload = json.dumps(
                    {
                        "event": "transfer.failed",
                        "data": {
                            "reference": ben_tx["reference"],
                            "transfer_code": "TRF_M3_001",
                            "reason": "Insufficient Paystack settlement balance",
                        },
                    }
                ).encode("utf-8")
                hook3 = requests.post(
                    f"{self.base_url}/api/webhooks/paystack",
                    data=trf_fail_payload,
                    headers={
                        "Content-Type": "application/json",
                        "x-paystack-signature": _sign(trf_fail_payload, config.PAYSTACK_SECRET_KEY),
                    },
                    timeout=5,
                )
                self.assertEqual(hook3.status_code, 200, hook3.text)
                self.assertEqual(hook3.json()["status"], "Failed")

                dash_after_rev = requests.get(
                    f"{self.base_url}/api/dashboard/summary",
                    headers=headers,
                    timeout=5,
                ).json()
                self.assertEqual(dash_after_rev["salaryBalance"], 120000.0)
                reverted_tx = next(t for t in dash_after_rev["recentActivities"] if t["id"] == ben_tx["id"])
                self.assertEqual(reverted_tx["status"], "Failed")

                # Verify double-entry ledger remains strictly balanced after reversal
                with database.db_session() as conn:
                    debits = conn.execute(
                        "SELECT COALESCE(SUM(amount), 0) AS s FROM ledger_entries WHERE user_id = ? AND entry_side = 'debit'",
                        (dash_after_rev["user"]["id"],),
                    ).fetchone()["s"]
                    credits = conn.execute(
                        "SELECT COALESCE(SUM(amount), 0) AS s FROM ledger_entries WHERE user_id = ? AND entry_side = 'credit'",
                        (dash_after_rev["user"]["id"],),
                    ).fetchone()["s"]
                    self.assertAlmostEqual(float(debits), float(credits), places=2)
        finally:
            config.PAYSTACK_SECRET_KEY = orig_key
            config.PAYSTACK_DVA_MODE = orig_dva_mode
            config.PAYSTACK_TRANSFERS_ENABLED = orig_transfers

    def test_live_face_capture_validation_and_auto_approval(self):
        from app import database

        signup_res = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": "Tunde",
                "last_name": "Balogun",
                "email": "tunde.face@example.com",
                "password": "Password123!",
            },
            timeout=5,
        )
        self.assertEqual(signup_res.status_code, 201)
        verify_res = requests.post(
            f"{self.base_url}/api/auth/verify-otp",
            json={"email": "tunde.face@example.com", "code": signup_res.json()["devOtp"], "purpose": "signup"},
            timeout=5,
        )
        self.assertEqual(verify_res.status_code, 200)
        user_id = verify_res.json()["user"]["id"]
        headers = {"Authorization": f"Bearer {verify_res.json()['accessToken']}"}

        # 1. Reject empty/null, unsupported MIME (webp), invalid content, and >3MB payloads
        for bad_payload in [
            {"image_data": None},
            {"image_data": ""},
            {"image_data": "data:image/webp;base64," + base64.b64encode(b"RIFF1234WEBP").decode("ascii")},
            {"image_data": "data:image/jpeg;base64," + base64.b64encode(b"not-a-real-jpeg").decode("ascii")},
            {"image_data": "data:image/jpeg;base64," + base64.b64encode(b"\xff\xd8\xff" + b"0" * (3 * 1024 * 1024 + 32)).decode("ascii")},
        ]:
            bad_res = requests.post(
                f"{self.base_url}/api/onboarding/liveness",
                headers=headers,
                json=bad_payload,
                timeout=5,
            )
            self.assertEqual(bad_res.status_code, 422, bad_res.text)

        # User remains unapproved until a valid face snapshot is submitted
        me_res = requests.get(f"{self.base_url}/api/dashboard/summary", headers=headers, timeout=5)
        self.assertEqual(me_res.json()["user"]["kycStatus"], "not_started")

        # 2. Valid PNG/JPEG face capture stores document in kyc_documents and auto-approves KYC
        ok_res = requests.post(
            f"{self.base_url}/api/onboarding/liveness",
            headers=headers,
            json={"image_data": TEST_FACE_PNG_DATA_URI},
            timeout=5,
        )
        self.assertEqual(ok_res.status_code, 200, ok_res.text)
        body = ok_res.json()
        self.assertEqual(body["user"]["kycStatus"], "approved")
        self.assertTrue(body["user"]["onboardingCompleted"])
        self.assertEqual(body["user"]["tier"], "Tier 2")
        self.assertTrue(body["liveness"]["approved"])

        with database.db_session() as conn:
            doc = conn.execute(
                "SELECT method, content_type, status, file_size FROM kyc_documents WHERE user_id = ?",
                (user_id,),
            ).fetchone()
            self.assertIsNotNone(doc)
            self.assertEqual(doc["method"], "liveness_selfie")
            self.assertEqual(doc["content_type"], "image/png")
            self.assertEqual(doc["status"], "approved")
            self.assertGreater(doc["file_size"], 0)

    def test_cash_flow_analytics_periods_and_allocation_breakdown(self):
        from datetime import timedelta
        from app.routers.dashboard import _build_cash_flow_analytics
        from app.helpers import utc_now

        now = utc_now()
        last_month = (now.replace(day=15) - timedelta(days=30)).isoformat()
        this_month = now.isoformat()
        txns = [
            {
                "type": "wallet",
                "direction": "outflow",
                "status": "Success",
                "amount": 100000.0,
                "created_at": last_month,
            },
            {
                "type": "wallet",
                "direction": "outflow",
                "status": "Success",
                "amount": 150000.0,
                "created_at": this_month,
            },
            {
                "type": "beneficiary",
                "direction": "outflow",
                "status": "Success",
                "amount": 50000.0,
                "created_at": this_month,
            },
        ]

        res_6m = _build_cash_flow_analytics(txns, period="6m")
        self.assertEqual(len(res_6m["series"]), 6)
        self.assertEqual(res_6m["totalAmount"], 300000.0)
        self.assertEqual(res_6m["deltaPercent"], 100.0)
        self.assertTrue(bool(res_6m["rangeLabel"]))
        latest = res_6m["series"][-1]
        self.assertEqual(latest["wallets"], 150000.0)
        self.assertEqual(latest["beneficiaries"], 50000.0)
        self.assertEqual(latest["walletSharePercent"], 75.0)
        self.assertEqual(latest["beneficiarySharePercent"], 25.0)
        self.assertEqual(latest["walletDeltaPercent"], 50.0)

        self.assertEqual(len(_build_cash_flow_analytics(txns, period="7d")["series"]), 7)
        self.assertEqual(len(_build_cash_flow_analytics(txns, period="30d")["series"]), 6)
        self.assertEqual(len(_build_cash_flow_analytics(txns, period="3m")["series"]), 3)
        self.assertEqual(len(_build_cash_flow_analytics(txns, period="12m")["series"]), 12)

        signup_res = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": "Ngozi",
                "last_name": "Cashflow",
                "email": "ngozi.cashflow@example.com",
                "password": "Password123!",
            },
            timeout=5,
        )
        self.assertEqual(signup_res.status_code, 201)
        verify_res = requests.post(
            f"{self.base_url}/api/auth/verify-otp",
            json={
                "email": "ngozi.cashflow@example.com",
                "code": signup_res.json()["devOtp"],
                "purpose": "signup",
            },
            timeout=5,
        )
        self.assertEqual(verify_res.status_code, 200)
        headers = {"Authorization": f"Bearer {verify_res.json()['accessToken']}"}

        for period, expected_len in [("7d", 7), ("30d", 6), ("3m", 3), ("6m", 6), ("12m", 12)]:
            res = requests.get(
                f"{self.base_url}/api/dashboard/summary",
                params={"period": period},
                headers=headers,
                timeout=5,
            )
            self.assertEqual(res.status_code, 200, res.text)
            body = res.json()
            self.assertEqual(body["cashFlowPeriod"], period)
            self.assertEqual(len(body["cashFlowSeries"]), expected_len)
            self.assertIsInstance(body["allocationBreakdown"], list)
            self.assertEqual(body["cashFlowTotal"], 0.0)

    def test_unique_wallet_names_per_user_and_normalization(self):
        # User A signs up & verifies
        s1 = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": "Wallet",
                "last_name": "OwnerOne",
                "email": "wallet.owner1@example.com",
                "password": "Password123!",
            },
            timeout=5,
        )
        self.assertEqual(s1.status_code, 201)
        v1 = requests.post(
            f"{self.base_url}/api/auth/verify-otp",
            json={
                "email": "wallet.owner1@example.com",
                "code": s1.json()["devOtp"],
                "purpose": "signup",
            },
            timeout=5,
        )
        self.assertEqual(v1.status_code, 200)
        headers1 = {"Authorization": f"Bearer {v1.json()['accessToken']}"}

        # User B signs up & verifies
        s2 = requests.post(
            f"{self.base_url}/api/auth/signup",
            json={
                "first_name": "Wallet",
                "last_name": "OwnerTwo",
                "email": "wallet.owner2@example.com",
                "password": "Password123!",
            },
            timeout=5,
        )
        self.assertEqual(s2.status_code, 201)
        v2 = requests.post(
            f"{self.base_url}/api/auth/verify-otp",
            json={
                "email": "wallet.owner2@example.com",
                "code": s2.json()["devOtp"],
                "purpose": "signup",
            },
            timeout=5,
        )
        self.assertEqual(v2.status_code, 200)
        headers2 = {"Authorization": f"Bearer {v2.json()['accessToken']}"}

        # Whitespace-only wallet name is rejected
        blank_res = requests.post(
            f"{self.base_url}/api/wallets",
            headers=headers1,
            json={"name": "   ", "category": "Savings"},
            timeout=5,
        )
        self.assertEqual(blank_res.status_code, 422)

        # Create wallet with extra spaces -> normalized name persisted
        w1_res = requests.post(
            f"{self.base_url}/api/wallets",
            headers=headers1,
            json={"name": "  Emergency   Fund  ", "category": "Emergency"},
            timeout=5,
        )
        self.assertEqual(w1_res.status_code, 201, w1_res.text)
        w1 = w1_res.json()["wallet"]
        self.assertEqual(w1["name"], "Emergency Fund")

        # Duplicate create (different case & spacing) -> 409 Conflict
        dup_res = requests.post(
            f"{self.base_url}/api/wallets",
            headers=headers1,
            json={"name": "emergency   fund", "category": "Savings"},
            timeout=5,
        )
        self.assertEqual(dup_res.status_code, 409, dup_res.text)
        self.assertIn("already have a wallet", dup_res.json()["detail"].lower())

        # Create second distinct wallet, then fail renaming it to existing name
        w2_res = requests.post(
            f"{self.base_url}/api/wallets",
            headers=headers1,
            json={"name": "Rent", "category": "Rent"},
            timeout=5,
        )
        self.assertEqual(w2_res.status_code, 201)
        w2_id = w2_res.json()["wallet"]["id"]

        rename_conflict = requests.patch(
            f"{self.base_url}/api/wallets/{w2_id}",
            headers=headers1,
            json={"name": "EMERGENCY FUND"},
            timeout=5,
        )
        self.assertEqual(rename_conflict.status_code, 409, rename_conflict.text)

        # Renaming same wallet only by casing succeeds
        self_rename = requests.patch(
            f"{self.base_url}/api/wallets/{w1['id']}",
            headers=headers1,
            json={"name": "emergency fund"},
            timeout=5,
        )
        self.assertEqual(self_rename.status_code, 200, self_rename.text)
        self.assertEqual(self_rename.json()["wallet"]["name"], "emergency fund")

        # Different user can still use the exact same wallet name
        other_user_wallet = requests.post(
            f"{self.base_url}/api/wallets",
            headers=headers2,
            json={"name": "Emergency Fund", "category": "Emergency"},
            timeout=5,
        )
        self.assertEqual(other_user_wallet.status_code, 201, other_user_wallet.text)

    def test_database_url_parsing_wal_pragmas_and_parent_directory_creation(self):
        from app import config, database

        self.assertEqual(
            config.parse_sqlite_database_url("sqlite:///./paysplit.db"),
            (config.BASE_DIR / "paysplit.db").resolve(),
        )
        self.assertEqual(
            config.parse_sqlite_database_url("sqlite:////data/paysplit.db"),
            Path("/data/paysplit.db"),
        )
        self.assertEqual(
            config.parse_sqlite_database_url("sqlite+aiosqlite:////tmp/custom/sub.db"),
            Path("/tmp/custom/sub.db"),
        )
        self.assertEqual(
            config.parse_sqlite_database_url("sqlite:///:memory:"),
            ":memory:",
        )

        nested_db = Path(self.temp_dir.name) / "nested" / "volume" / "paysplit.db"
        orig_db = config.DATABASE_PATH
        try:
            config.DATABASE_PATH = nested_db
            with database.get_connection() as conn:
                journal = conn.execute("PRAGMA journal_mode;").fetchone()[0]
                sync_mode = conn.execute("PRAGMA synchronous;").fetchone()[0]
                busy_timeout = conn.execute("PRAGMA busy_timeout;").fetchone()[0]
                foreign_keys = conn.execute("PRAGMA foreign_keys;").fetchone()[0]

            self.assertTrue(nested_db.parent.is_dir())
            self.assertEqual(str(journal).lower(), "wal")
            self.assertEqual(int(sync_mode), 1)
            self.assertEqual(int(busy_timeout), 30000)
            self.assertEqual(int(foreign_keys), 1)

            status_info = database.get_sqlite_runtime_status()
            self.assertEqual(status_info["path"], str(nested_db))
            self.assertEqual(status_info["journal_mode"], "wal")
        finally:
            config.DATABASE_PATH = orig_db

    def test_interactive_api_docs_enabled_independently_of_env(self):
        from app import config

        self.assertTrue(config.ENABLE_DOCS)
        for endpoint in ("/docs", "/redoc", "/openapi.json"):
            res = requests.get(f"{self.base_url}{endpoint}", timeout=5)
            self.assertEqual(res.status_code, 200, f"{endpoint} returned {res.status_code}")

        orig_enable_docs = os.environ.get("ENABLE_DOCS")
        orig_env = os.environ.get("PAYSPLIT_ENV")
        try:
            os.environ["PAYSPLIT_ENV"] = "production"
            os.environ.pop("ENABLE_DOCS", None)
            self.assertTrue(config._clean_bool("ENABLE_DOCS", True))
            os.environ["ENABLE_DOCS"] = "false"
            self.assertFalse(config._clean_bool("ENABLE_DOCS", True))
        finally:
            if orig_enable_docs is None:
                os.environ.pop("ENABLE_DOCS", None)
            else:
                os.environ["ENABLE_DOCS"] = orig_enable_docs
            if orig_env is None:
                os.environ.pop("PAYSPLIT_ENV", None)
            else:
                os.environ["PAYSPLIT_ENV"] = orig_env


if __name__ == "__main__":
    unittest.main()
