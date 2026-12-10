from contextlib import contextmanager
import sqlite3
from typing import Iterator

from .config import DATABASE_PATH

DEFAULT_BANKS = [
    ("044", "Access Bank"),
    ("057", "Zenith Bank PLC"),
    ("058", "GTBank"),
    ("101", "Providus Bank"),
    ("033", "United Bank for Africa (UBA)"),
    ("011", "First Bank of Nigeria"),
    ("035", "Wema Bank"),
    ("214", "First City Monument Bank (FCMB)"),
]

DEFAULT_BANK_DIRECTORY = [
    ("Access Bank", "0123456789", "Chinedu Okafor"),
    ("Access Bank", "1234567898", "Ali Dabbs"),
    ("Zenith Bank PLC", "1029384857", "Funke Adebayo"),
    ("GTBank", "0192837465", "Folashade Adebayo"),
    ("Access Bank", "0049281742", "Glory Adebayo"),
    ("Providus Bank", "4482019384", "Ikeja Electric Distribution (IKEDC)"),
    ("First Bank of Nigeria", "3094827165", "Amina Yusuf"),
    ("United Bank for Africa (UBA)", "2048193725", "Tunde Bakare"),
]

DEFAULT_NOTIFICATION_PREFS = [
    ("push", "push-salary-inflow", "Salary deposit & inflow confirmations", 1),
    ("push", "push-split-executed", "Automated split execution summaries", 1),
    ("push", "push-failed-transfer", "Failed payout & retry alerts", 1),
    ("push", "push-weekly-digest", "Weekly vault & savings milestone reminders", 0),
    ("sms", "sms-salary-inflow", "Instant SMS when monthly salary lands", 1),
    ("sms", "sms-security-otp", "Login & high-value transfer security alerts", 1),
    ("sms", "sms-failed-transfer", "Urgent SMS notice on failed bank payouts", 0),
    ("sms", "sms-monthly-summary", "End-of-month split balance summary", 0),
    ("email", "email-monthly-statement", "Monthly PDF & CSV statement delivery", 1),
    ("email", "email-rule-updates", "Split rule creation & modification receipts", 1),
    ("email", "email-security-alerts", "Password & KYC verification status emails", 1),
    ("email", "email-product-updates", "Product announcements & feature guides", 0),
]


def get_connection() -> sqlite3.Connection:
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DATABASE_PATH), check_same_thread=False, timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 5000;")
    try:
        conn.execute("PRAGMA journal_mode = WAL;")
    except sqlite3.OperationalError:
        pass
    return conn


def check_db_health() -> bool:
    """Verify the SQLite database responds to a lightweight read query."""
    try:
        with db_session() as conn:
            conn.execute("SELECT 1").fetchone()
        return True
    except sqlite3.Error:
        return False


@contextmanager
def db_session() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with db_session() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                first_name TEXT NOT NULL,
                last_name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                phone TEXT NOT NULL DEFAULT '',
                dial_code TEXT NOT NULL DEFAULT '+234',
                password_hash TEXT NOT NULL,
                has_password INTEGER NOT NULL DEFAULT 0,
                is_verified INTEGER NOT NULL DEFAULT 0,
                account_id TEXT NOT NULL UNIQUE,
                tier TEXT NOT NULL DEFAULT 'Tier 1',
                member_since TEXT NOT NULL,
                account_number TEXT NOT NULL DEFAULT '',
                bank_name TEXT NOT NULL DEFAULT 'Providus Bank / PaySplit',
                avatar_url TEXT NOT NULL DEFAULT '',
                password_updated_at TEXT NOT NULL,
                onboarding_completed INTEGER NOT NULL DEFAULT 0,
                country TEXT NOT NULL DEFAULT 'Nigeria',
                kyc_region TEXT NOT NULL DEFAULT 'nigeria',
                kyc_method TEXT NOT NULL DEFAULT 'bvn',
                kyc_id_last4 TEXT NOT NULL DEFAULT '',
                kyc_verified_at TEXT,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS otp_codes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT NOT NULL,
                purpose TEXT NOT NULL,
                code TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                used INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS salary_profiles (
                user_id INTEGER PRIMARY KEY,
                employer TEXT NOT NULL DEFAULT '',
                currency TEXT NOT NULL DEFAULT 'NGN',
                monthly_salary REAL NOT NULL DEFAULT 0,
                expected_payday TEXT NOT NULL DEFAULT '28th',
                salary_balance REAL NOT NULL DEFAULT 0,
                payment_method_type TEXT NOT NULL DEFAULT '',
                payment_provider TEXT NOT NULL DEFAULT '',
                payment_label TEXT NOT NULL DEFAULT '',
                payment_last4 TEXT NOT NULL DEFAULT '',
                partitions_configured INTEGER NOT NULL DEFAULT 0,
                next_split_run TEXT,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS notification_preferences (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                channel TEXT NOT NULL,
                pref_key TEXT NOT NULL,
                label TEXT NOT NULL,
                enabled INTEGER NOT NULL DEFAULT 1,
                UNIQUE (user_id, pref_key),
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS notifications (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                message TEXT NOT NULL,
                action_label TEXT NOT NULL DEFAULT 'View',
                action_path TEXT NOT NULL DEFAULT '/dashboard',
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS wallets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                category TEXT NOT NULL,
                balance REAL NOT NULL DEFAULT 0,
                total_allocated REAL NOT NULL DEFAULT 0,
                total_moved_back REAL NOT NULL DEFAULT 0,
                target_amount REAL NOT NULL DEFAULT 0,
                accent TEXT NOT NULL DEFAULT 'green',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS beneficiaries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                bank_name TEXT NOT NULL,
                account_number TEXT NOT NULL,
                category TEXT NOT NULL,
                narration TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'active',
                total_allocated REAL NOT NULL DEFAULT 0,
                next_split TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS split_rules (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                priority INTEGER NOT NULL DEFAULT 10,
                destination_type TEXT NOT NULL,
                wallet_id INTEGER,
                beneficiary_id INTEGER,
                destination_label TEXT NOT NULL,
                method TEXT NOT NULL,
                value REAL NOT NULL,
                status TEXT NOT NULL DEFAULT 'active',
                color TEXT NOT NULL DEFAULT '#33A7F5',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
                FOREIGN KEY (wallet_id) REFERENCES wallets (id) ON DELETE CASCADE,
                FOREIGN KEY (beneficiary_id) REFERENCES beneficiaries (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS transactions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                reference TEXT NOT NULL,
                destination TEXT NOT NULL,
                recipient_label TEXT NOT NULL,
                destination_type TEXT NOT NULL,
                type TEXT NOT NULL,
                direction TEXT NOT NULL,
                category TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Success',
                amount REAL NOT NULL,
                wallet_id INTEGER,
                beneficiary_id INTEGER,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS banks (
                code TEXT PRIMARY KEY,
                name TEXT NOT NULL UNIQUE
            );

            CREATE TABLE IF NOT EXISTS bank_accounts_directory (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                bank_name TEXT NOT NULL,
                account_number TEXT NOT NULL,
                account_name TEXT NOT NULL,
                UNIQUE (bank_name, account_number)
            );
            """
        )

        conn.executemany(
            "INSERT OR IGNORE INTO banks (code, name) VALUES (?, ?)",
            DEFAULT_BANKS,
        )
        conn.executemany(
            """
            INSERT OR IGNORE INTO bank_accounts_directory (bank_name, account_number, account_name)
            VALUES (?, ?, ?)
            """,
            DEFAULT_BANK_DIRECTORY,
        )
