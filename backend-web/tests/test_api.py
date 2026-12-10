from datetime import datetime, timezone
import os
from pathlib import Path
import socket
import tempfile
import threading
import time
import unittest

import requests
import uvicorn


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

        config.DATABASE_PATH = cls.db_path
        database.DATABASE_PATH = cls.db_path
        cls._orig_brevo_key = config.BREVO_API_KEY
        cls._orig_email_from = config.EMAIL_FROM
        config.BREVO_API_KEY = ""
        config.EMAIL_FROM = ""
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
            json={"image_data": None},
            timeout=5,
        )
        self.assertEqual(liveness_res.status_code, 200)
        self.assertTrue(liveness_res.json()["user"]["onboardingCompleted"])
        self.assertEqual(len(liveness_res.json()["user"]["accountNumber"]), 10)

        # 5. Setup partitions, create wallet + beneficiary + split rule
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
            },
            timeout=5,
        )
        self.assertEqual(setup_res.status_code, 200)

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

        resolve_res = requests.post(
            f"{self.base_url}/api/banks/resolve",
            headers=headers,
            json={"bank_name": "Access Bank", "account_number": "1234567898"},
            timeout=5,
        )
        self.assertEqual(resolve_res.status_code, 200)
        self.assertEqual(resolve_res.json()["accountName"], "Ali Dabbs")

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
        self.assertIn(b"PaySplit Account Statement", pdf_res.content)

        receipt_res = requests.get(
            f"{self.base_url}/api/transactions/{first_txn_id}/receipt",
            headers=headers,
            timeout=5,
        )
        self.assertEqual(receipt_res.status_code, 200)
        self.assertIn("application/pdf", receipt_res.headers["content-type"])
        self.assertTrue(receipt_res.content.startswith(b"%PDF-1.4"))
        self.assertIn(b"PaySplit Transaction Receipt", receipt_res.content)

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

        # FR-04: International KYC requires legal details & transitions to pending_review
        missing_intl = requests.post(
            f"{self.base_url}/api/onboarding/identity/initiate",
            headers=headers,
            json={"region": "international", "method": "passport", "id_number": "A09482711"},
            timeout=5,
        )
        self.assertEqual(missing_intl.status_code, 422)

        intl_res = requests.post(
            f"{self.base_url}/api/onboarding/identity/initiate",
            headers=headers,
            json={
                "region": "international",
                "method": "passport",
                "id_number": "A09482711",
                "legal_name": "Grace Brewster Hopper",
                "date_of_birth": "1990-12-09",
                "residential_address": "10 Downing St, London",
            },
            timeout=5,
        )
        self.assertEqual(intl_res.status_code, 200)
        intl_otp = intl_res.json()["devOtp"]
        self.assertEqual(
            requests.post(
                f"{self.base_url}/api/onboarding/identity/verify-otp",
                headers=headers,
                json={"code": intl_otp},
                timeout=5,
            ).status_code,
            200,
        )
        liveness_res = requests.post(
            f"{self.base_url}/api/onboarding/liveness",
            headers=headers,
            json={"image_data": None},
            timeout=5,
        )
        self.assertEqual(liveness_res.status_code, 200)
        self.assertEqual(liveness_res.json()["user"]["kycStatus"], "pending_review")
        self.assertFalse(liveness_res.json()["user"]["onboardingCompleted"])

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


if __name__ == "__main__":
    unittest.main()
