from contextlib import contextmanager
from datetime import datetime, timezone
import os
from pathlib import Path
import secrets
import sqlite3
from typing import Iterator

import bcrypt

from . import config

DEFAULT_BANKS = [
    ("044", "Access Bank"),
    ("063", "Access Bank (Diamond)"),
    ("565", "Carbon"),
    ("023", "Citibank Nigeria"),
    ("050", "Ecobank Nigeria"),
    ("50263", "FairMoney Microfinance Bank"),
    ("070", "Fidelity Bank"),
    ("011", "First Bank of Nigeria"),
    ("214", "First City Monument Bank (FCMB)"),
    ("00103", "Globus Bank"),
    ("058", "GTBank"),
    ("030", "Heritage Bank"),
    ("301", "Jaiz Bank"),
    ("082", "Keystone Bank"),
    ("50211", "Kuda Bank"),
    ("303", "Lotus Bank"),
    ("50515", "Moniepoint MFB"),
    ("999992", "OPay Digital Services (OPay)"),
    ("107", "Optimus Bank"),
    ("999991", "PalmPay"),
    ("104", "Parallex Bank"),
    ("076", "Polaris Bank"),
    ("105", "PremiumTrust Bank"),
    ("101", "Providus Bank"),
    ("50746", "Rubies MFB"),
    ("51310", "Sparkle Microfinance Bank"),
    ("221", "Stanbic IBTC Bank"),
    ("068", "Standard Chartered Bank"),
    ("232", "Sterling Bank"),
    ("100", "Suntrust Bank"),
    ("302", "TAJ Bank"),
    ("102", "Titan Bank"),
    ("032", "Union Bank of Nigeria"),
    ("033", "United Bank for Africa (UBA)"),
    ("215", "Unity Bank"),
    ("566", "VFD Microfinance Bank"),
    ("035", "Wema Bank"),
    ("057", "Zenith Bank PLC"),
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
    ("OPay Digital Services (OPay)", "8031234567", "Chinedu Okafor"),
    ("PalmPay", "8123456789", "Ngozi Eze"),
    ("Kuda Bank", "2001234567", "Damilola Ogunleye"),
    ("Moniepoint MFB", "5501234567", "Emeka Nwosu"),
    ("Stanbic IBTC Bank", "0011223344", "Babatunde Lawal"),
    ("Fidelity Bank", "4011223344", "Zainab Musa"),
    ("Sterling Bank", "0022334455", "Oluwaseun Adeyemi"),
    ("Union Bank of Nigeria", "0033445566", "Kemi Balogun"),
    ("Ecobank Nigeria", "0044556677", "Ibrahim Suleiman"),
    ("Polaris Bank", "0055667788", "Chukwuma Obi"),
    ("First City Monument Bank (FCMB)", "0066778899", "Grace Peters"),
    ("Wema Bank", "0122334455", "Toluwanimi Bankole"),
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
    ("email", "email-salary-received", "Salary received confirmation emails", 1),
    ("email", "email-disbursement-receipt", "Successful disbursement receipt emails", 1),
    ("email", "email-failed-transfer", "Failed transfer & skipped-rule alerts", 1),
    ("email", "email-monthly-statement", "Monthly PDF & CSV statement & split summary", 1),
    ("email", "email-rule-updates", "Split rule creation & modification receipts", 1),
    ("email", "email-security-alerts", "Password & KYC verification status emails", 1),
    ("email", "email-product-updates", "Product announcements & feature guides", 0),
]


def _configure_sqlite_connection(conn: sqlite3.Connection) -> str:
    """Apply WAL journal, lock timeout, sync mode, and FK pragmas to a SQLite connection."""
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 30000;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    journal_mode = "unknown"
    try:
        row = conn.execute("PRAGMA journal_mode = WAL;").fetchone()
        if row is not None:
            journal_mode = str(row[0]).lower()
    except sqlite3.OperationalError:
        pass
    return journal_mode


def get_connection() -> sqlite3.Connection:
    db_target = config.DATABASE_PATH
    if str(db_target) == ":memory:":
        connect_target = ":memory:"
    else:
        db_path = Path(db_target)
        db_dir = os.path.dirname(str(db_path))
        if db_dir:
            os.makedirs(db_dir, exist_ok=True)
        connect_target = str(db_path)

    conn = sqlite3.connect(connect_target, check_same_thread=False, timeout=30.0)
    _configure_sqlite_connection(conn)
    return conn


def get_sqlite_runtime_status() -> dict[str, str]:
    """Return active SQLite target path and confirmed journal_mode for startup verification."""
    with get_connection() as conn:
        row = conn.execute("PRAGMA journal_mode;").fetchone()
        journal_mode = str(row[0]).lower() if row is not None else "unknown"
    return {
        "path": str(config.DATABASE_PATH),
        "journal_mode": journal_mode,
    }


def _ensure_column(
    conn: sqlite3.Connection,
    table: str,
    column: str,
    definition: str,
) -> None:
    cols = {
        row["name"]
        for row in conn.execute(f"PRAGMA table_info({table})").fetchall()
    }
    if column not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def _seed_initial_admin(conn: sqlite3.Connection) -> None:
    email = (config.ADMIN_SEED_EMAIL or "").strip().lower()
    password = config.ADMIN_SEED_PASSWORD or ""
    if not email or not password:
        return

    existing = conn.execute(
        "SELECT id, role FROM users WHERE email = ?",
        (email,),
    ).fetchone()
    if existing:
        if existing["role"] not in {"admin", "super_admin"}:
            conn.execute(
                "UPDATE users SET role = 'super_admin', is_verified = 1 WHERE id = ?",
                (existing["id"],),
            )
        return

    now = datetime.now(timezone.utc)
    now_iso = now.isoformat()
    password_hash = bcrypt.hashpw(
        password.encode("utf-8"), bcrypt.gensalt()
    ).decode("utf-8")
    account_id = f"ADMIN{secrets.randbelow(900000) + 100000}"

    cursor = conn.execute(
        """
        INSERT INTO users (
            first_name, last_name, email, phone, dial_code, password_hash, has_password,
            is_verified, account_id, tier, member_since, password_updated_at,
            onboarding_completed, role, account_status, kyc_status, created_at
        )
        VALUES (?, ?, ?, '', '+234', ?, 1, 1, ?, 'Tier 2', ?, ?, 1, 'super_admin', 'active', 'approved', ?)
        """,
        (
            config.ADMIN_SEED_FIRST_NAME,
            config.ADMIN_SEED_LAST_NAME,
            email,
            password_hash,
            account_id,
            now.strftime("%B %Y"),
            now.strftime("%d.%m.%Y"),
            now_iso,
        ),
    )
    conn.execute(
        "INSERT OR IGNORE INTO salary_profiles (user_id, updated_at) VALUES (?, ?)",
        (cursor.lastrowid, now_iso),
    )


def check_db_health() -> bool:
    """Verify the SQLite database responds to a lightweight read query."""
    try:
        with db_session() as conn:
            conn.execute("SELECT 1").fetchone()
        return True
    except sqlite3.Error:
        return False


@contextmanager
def db_session(*, immediate: bool = False) -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        if immediate:
            conn.execute("BEGIN IMMEDIATE")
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
                bank_name TEXT NOT NULL DEFAULT '',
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

            CREATE TABLE IF NOT EXISTS split_executions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                pay_id TEXT NOT NULL UNIQUE,
                user_id INTEGER NOT NULL,
                initiated_by_admin_id INTEGER,
                is_test_payin INTEGER NOT NULL DEFAULT 0,
                source_label TEXT NOT NULL DEFAULT '',
                submitted_amount REAL NOT NULL,
                allocated_wallets_total REAL NOT NULL DEFAULT 0,
                allocated_beneficiaries_total REAL NOT NULL DEFAULT 0,
                remaining_amount REAL NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'Completed',
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS split_execution_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                execution_id INTEGER NOT NULL,
                rule_id INTEGER,
                rule_name TEXT NOT NULL,
                destination_type TEXT NOT NULL,
                destination_label TEXT NOT NULL,
                method TEXT NOT NULL,
                value REAL NOT NULL,
                priority INTEGER NOT NULL,
                requested_amount REAL NOT NULL,
                allocated_amount REAL NOT NULL,
                available_before REAL NOT NULL,
                status TEXT NOT NULL,
                reason TEXT NOT NULL DEFAULT '',
                transaction_id INTEGER,
                created_at TEXT NOT NULL,
                FOREIGN KEY (execution_id) REFERENCES split_executions (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS admin_audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                admin_user_id INTEGER NOT NULL,
                admin_email TEXT NOT NULL,
                action TEXT NOT NULL,
                target_type TEXT NOT NULL,
                target_id TEXT NOT NULL DEFAULT '',
                summary TEXT NOT NULL,
                details_json TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS platform_settings (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                transfer_fee_ngn REAL NOT NULL DEFAULT 0,
                min_salary_payin_ngn REAL NOT NULL DEFAULT 1000,
                max_salary_payin_ngn REAL NOT NULL DEFAULT 50000000,
                require_kyc_for_splits INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL,
                updated_by_admin_id INTEGER
            );

            CREATE TABLE IF NOT EXISTS ledger_entries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                journal_ref TEXT NOT NULL,
                user_id INTEGER NOT NULL,
                transaction_id INTEGER,
                execution_id INTEGER,
                account_type TEXT NOT NULL,
                account_id TEXT NOT NULL DEFAULT '',
                entry_side TEXT NOT NULL CHECK (entry_side IN ('debit', 'credit')),
                amount REAL NOT NULL CHECK (amount > 0),
                description TEXT NOT NULL DEFAULT '',
                is_test INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_ledger_entries_user_ref
            ON ledger_entries (user_id, journal_ref);

            CREATE TABLE IF NOT EXISTS idempotency_records (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                scope TEXT NOT NULL,
                idempotency_key TEXT NOT NULL,
                resource_id INTEGER,
                response_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                UNIQUE (user_id, scope, idempotency_key)
            );

            CREATE TABLE IF NOT EXISTS paystack_payments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                reference TEXT NOT NULL UNIQUE,
                user_id INTEGER NOT NULL,
                amount REAL NOT NULL,
                currency TEXT NOT NULL DEFAULT 'NGN',
                status TEXT NOT NULL DEFAULT 'pending',
                channel TEXT NOT NULL DEFAULT '',
                execution_id INTEGER,
                authorization_url TEXT NOT NULL DEFAULT '',
                paid_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS notification_email_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                event_type TEXT NOT NULL,
                event_key TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                UNIQUE (user_id, event_key),
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS support_requests (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                subject TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'general',
                message TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'open',
                admin_response TEXT NOT NULL DEFAULT '',
                resolved_by INTEGER,
                resolved_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL DEFAULT '',
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS user_activities (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                category TEXT NOT NULL,
                action TEXT NOT NULL,
                description TEXT NOT NULL,
                metadata_json TEXT NOT NULL DEFAULT '{}',
                ip_address TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS kyc_documents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                method TEXT NOT NULL,
                file_name TEXT NOT NULL,
                content_type TEXT NOT NULL,
                file_size INTEGER NOT NULL,
                data_base64 TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending_review',
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            );
            """
        )

        # Idempotent column migrations for existing SQLite databases
        _ensure_column(conn, "users", "role", "TEXT NOT NULL DEFAULT 'user'")
        _ensure_column(conn, "users", "account_status", "TEXT NOT NULL DEFAULT 'active'")
        _ensure_column(conn, "users", "kyc_status", "TEXT NOT NULL DEFAULT 'not_started'")
        _ensure_column(conn, "users", "kyc_legal_name", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "users", "kyc_dob", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "users", "kyc_address", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "users", "onboarding_step", "INTEGER NOT NULL DEFAULT 0")
        _ensure_column(conn, "users", "kyc_rejection_reason", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "users", "kyc_submitted_at", "TEXT")
        _ensure_column(conn, "users", "closed_at", "TEXT")
        _ensure_column(conn, "users", "paystack_customer_code", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "users", "dva_status", "TEXT NOT NULL DEFAULT 'not_created'")
        _ensure_column(conn, "users", "dva_account_name", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "users", "dva_bank_slug", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "users", "dva_provider_id", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "users", "dva_failure_reason", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "users", "kyc_provider", "TEXT NOT NULL DEFAULT 'local'")
        _ensure_column(conn, "users", "kyc_provider_ref", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "users", "liveness_confidence", "REAL")
        _ensure_column(conn, "users", "didit_session_id", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "users", "didit_session_url", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "users", "didit_session_status", "TEXT NOT NULL DEFAULT ''")
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_users_didit_session_id ON users (didit_session_id)"
        )
        conn.execute(
            "UPDATE users SET kyc_status = 'approved' WHERE onboarding_completed = 1 AND kyc_status = 'not_started'"
        )
        conn.execute(
            "UPDATE users SET dva_status = 'active' WHERE account_number != '' AND dva_status = 'not_created'"
        )

        _ensure_column(conn, "transactions", "execution_id", "INTEGER")
        _ensure_column(conn, "transactions", "is_test", "INTEGER NOT NULL DEFAULT 0")
        _ensure_column(conn, "transactions", "provider_ref", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "transactions", "failure_reason", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "transactions", "retry_count", "INTEGER NOT NULL DEFAULT 0")
        _ensure_column(conn, "transactions", "last_retry_at", "TEXT")
        _ensure_column(conn, "transactions", "fee_amount", "REAL NOT NULL DEFAULT 0")
        _ensure_column(conn, "transactions", "transfer_code", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "transactions", "transfer_recipient_code", "TEXT NOT NULL DEFAULT ''")
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_transactions_transfer_code ON transactions (transfer_code)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_transactions_provider_ref ON transactions (provider_ref)"
        )
        _ensure_column(
            conn,
            "split_executions",
            "execution_type",
            "TEXT NOT NULL DEFAULT 'automatic'",
        )
        _ensure_column(conn, "wallets", "description", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "beneficiaries", "bank_code", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "beneficiaries", "paystack_recipient_code", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "salary_profiles", "payment_bank_code", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "salary_profiles", "payment_account_number", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "salary_profiles", "payment_account_name", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "notifications", "title", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "notifications", "event_type", "TEXT NOT NULL DEFAULT 'system'")
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications (user_id, is_read, id DESC)"
        )
        conn.execute(
            "UPDATE notifications SET action_path = '/dashboard/transactions' WHERE action_path = '/dashboard/transaction'"
        )
        _ensure_column(conn, "support_requests", "category", "TEXT NOT NULL DEFAULT 'general'")
        _ensure_column(conn, "support_requests", "admin_response", "TEXT NOT NULL DEFAULT ''")
        _ensure_column(conn, "support_requests", "resolved_by", "INTEGER")
        _ensure_column(conn, "support_requests", "resolved_at", "TEXT")
        _ensure_column(conn, "support_requests", "updated_at", "TEXT NOT NULL DEFAULT ''")
        conn.execute(
            "UPDATE support_requests SET updated_at = created_at WHERE updated_at = ''"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_support_requests_status_id ON support_requests (status, id DESC)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_user_activities_user_id ON user_activities (user_id, id DESC)"
        )

        # Deduplicate any pre-existing multi-rule rows before enforcing one rule per destination
        conn.execute(
            """
            DELETE FROM split_rules
            WHERE wallet_id IS NOT NULL
              AND id NOT IN (
                SELECT MIN(id) FROM split_rules WHERE wallet_id IS NOT NULL GROUP BY user_id, wallet_id
              )
            """
        )
        conn.execute(
            """
            DELETE FROM split_rules
            WHERE beneficiary_id IS NOT NULL
              AND id NOT IN (
                SELECT MIN(id) FROM split_rules WHERE beneficiary_id IS NOT NULL GROUP BY user_id, beneficiary_id
              )
            """
        )
        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_split_rules_unique_wallet
            ON split_rules (user_id, wallet_id) WHERE wallet_id IS NOT NULL
            """
        )
        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_split_rules_unique_beneficiary
            ON split_rules (user_id, beneficiary_id) WHERE beneficiary_id IS NOT NULL
            """
        )

        # Normalize and disambiguate any pre-existing wallet names before enforcing per-user uniqueness
        wallet_rows = conn.execute(
            "SELECT id, user_id, name FROM wallets ORDER BY user_id ASC, id ASC"
        ).fetchall()
        seen_wallet_keys: set[tuple[int, str]] = set()
        for row in wallet_rows:
            uid = int(row["user_id"])
            clean_name = " ".join(str(row["name"] or "").strip().split()) or f"Wallet {row['id']}"
            key = (uid, clean_name.lower())
            if key not in seen_wallet_keys and clean_name == row["name"]:
                seen_wallet_keys.add(key)
                continue
            candidate = clean_name
            suffix = 2
            while (uid, candidate.lower()) in seen_wallet_keys:
                candidate = f"{clean_name} ({suffix})"
                suffix += 1
            seen_wallet_keys.add((uid, candidate.lower()))
            conn.execute(
                "UPDATE wallets SET name = ? WHERE id = ?",
                (candidate, int(row["id"])),
            )

        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_wallets_unique_user_name
            ON wallets (user_id, LOWER(name))
            """
        )

        now_iso = datetime.now(timezone.utc).isoformat()
        conn.execute(
            "INSERT OR IGNORE INTO platform_settings (id, updated_at) VALUES (1, ?)",
            (now_iso,),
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

        _seed_initial_admin(conn)

        # Backfill any newly added notification preference defaults for existing accounts
        user_ids = [
            row["id"]
            for row in conn.execute("SELECT id FROM users WHERE role = 'user'").fetchall()
        ]
        for uid in user_ids:
            conn.executemany(
                """
                INSERT OR IGNORE INTO notification_preferences (user_id, channel, pref_key, label, enabled)
                VALUES (?, ?, ?, ?, ?)
                """,
                [
                    (uid, channel, pref_key, label, enabled)
                    for channel, pref_key, label, enabled in DEFAULT_NOTIFICATION_PREFS
                ],
            )
