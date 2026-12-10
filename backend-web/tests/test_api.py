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
                "target_amount": 1000000,
                "accent": "red",
            },
            timeout=5,
        )
        self.assertEqual(wallet_res.status_code, 201)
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

        # 6. Record salary deposit & verify automated split execution
        deposit_res = requests.post(
            f"{self.base_url}/api/dashboard/salary/deposit",
            headers=headers,
            json={"amount": 500000},
            timeout=5,
        )
        self.assertEqual(deposit_res.status_code, 200)
        after_deposit = deposit_res.json()
        self.assertEqual(after_deposit["salaryBalance"], 350000.0)
        self.assertEqual(after_deposit["wallets"][0]["balance"], 100000.0)
        self.assertEqual(after_deposit["beneficiaries"][0]["totalAllocated"], 50000.0)

        # 7. Move funds from wallet back to salary balance
        move_res = requests.post(
            f"{self.base_url}/api/wallets/{wallet_id}/move",
            headers=headers,
            json={"amount": 25000, "direction": "to_salary"},
            timeout=5,
        )
        self.assertEqual(move_res.status_code, 200)
        self.assertEqual(move_res.json()["wallet"]["balance"], 75000.0)

        # 8. Transactions listing & CSV export
        txns_res = requests.get(
            f"{self.base_url}/api/transactions", headers=headers, timeout=5
        )
        self.assertEqual(txns_res.status_code, 200)
        self.assertEqual(txns_res.json()["total"], 4)

        csv_res = requests.get(
            f"{self.base_url}/api/transactions/export", headers=headers, timeout=5
        )
        self.assertEqual(csv_res.status_code, 200)
        self.assertIn("text/csv", csv_res.headers["content-type"])
        self.assertIn("PAY-", csv_res.text)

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

        for health_path in ("/health", "/api/health"):
            health_res = requests.get(f"{self.base_url}{health_path}", timeout=5)
            self.assertEqual(health_res.status_code, 200)
            self.assertEqual(health_res.json(), {"status": "ok", "database": "ok"})


if __name__ == "__main__":
    unittest.main()
