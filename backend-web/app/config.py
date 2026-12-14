import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv(env_path: Path) -> None:
    """Load key=value pairs from a local .env file without overriding OS env vars."""
    if os.getenv("PAYSPLIT_DISABLE_DOTENV") == "1" or not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
            value = value[1:-1]
        if key:
            os.environ.setdefault(key, value)


_load_dotenv(BASE_DIR / ".env")

PAYSPLIT_ENV = (
    os.getenv("PAYSPLIT_ENV")
    or os.getenv("RAILWAY_ENVIRONMENT_NAME")
    or "development"
).lower()
DEV_ENVS = {"development", "dev", "local", "test"}


def is_dev_env() -> bool:
    """Return True only when running in a local/test environment."""
    return PAYSPLIT_ENV.lower() in DEV_ENVS


def _clean_env(name: str, default: str = "") -> str:
    """Read an env var and strip whitespace plus accidental surrounding quotes."""
    value = os.getenv(name, default).strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
        value = value[1:-1].strip()
    return value


DEV_DEFAULT_SECRET_KEY = "paysplit-dev-only-secret-key-change-in-production-32bytes"
SECRET_KEY = _clean_env("PAYSPLIT_SECRET_KEY", DEV_DEFAULT_SECRET_KEY)
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("PAYSPLIT_TOKEN_EXPIRE_MINUTES", "1440"))

def parse_sqlite_database_url(database_url: str) -> Path | str:
    """Resolve sqlite:/// or sqlite+aiosqlite:/// URLs (plus :memory:) to a target path."""
    raw = (database_url or "").strip()
    if not raw or raw == ":memory:":
        return ":memory:" if raw == ":memory:" else BASE_DIR / "paysplit.db"

    without_query = raw.split("?", 1)[0].strip()
    for prefix in ("sqlite+aiosqlite:///", "sqlite:///"):
        if without_query.lower().startswith(prefix):
            target = without_query[len(prefix):]
            if not target or target == ":memory:":
                return ":memory:"
            candidate = Path(target)
            return candidate if candidate.is_absolute() else (BASE_DIR / candidate).resolve()

    if without_query.lower().startswith("sqlite:"):
        raise ValueError(
            "Unsupported SQLite DATABASE_URL format. Use sqlite:///./paysplit.db or sqlite:////data/paysplit.db."
        )

    candidate = Path(without_query)
    return candidate if candidate.is_absolute() else (BASE_DIR / candidate).resolve()


_volume_dir = os.getenv("RAILWAY_VOLUME_MOUNT_PATH")
_default_db = Path(_volume_dir) / "paysplit.db" if _volume_dir else BASE_DIR / "paysplit.db"
_raw_database_url = _clean_env("DATABASE_URL", "")
_raw_paysplit_db_path = _clean_env("PAYSPLIT_DB_PATH", "")

if _raw_database_url:
    DATABASE_URL = _raw_database_url
    DATABASE_PATH = parse_sqlite_database_url(_raw_database_url)
elif _raw_paysplit_db_path:
    DATABASE_PATH = Path(_raw_paysplit_db_path)
    DATABASE_URL = f"sqlite:///{DATABASE_PATH}"
else:
    DATABASE_PATH = _default_db
    DATABASE_URL = (
        f"sqlite:///{_default_db}" if _volume_dir else "sqlite:///./paysplit.db"
    )

if isinstance(DATABASE_PATH, Path):
    _db_dir = os.path.dirname(str(DATABASE_PATH))
    if _db_dir:
        os.makedirs(_db_dir, exist_ok=True)

DEFAULT_PROD_FRONTEND_URL = "https://paysplit-pi.vercel.app"
_default_cors_origins = (
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
    if is_dev_env()
    else DEFAULT_PROD_FRONTEND_URL
)
_raw_origins = os.getenv("PAYSPLIT_CORS_ORIGINS", _default_cors_origins)
CORS_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in _raw_origins.split(",")
    if origin.strip() and origin.strip() != "*"
]
_raw_origin_regex = _clean_env("PAYSPLIT_CORS_ORIGIN_REGEX", "")
CORS_ORIGIN_REGEX = _raw_origin_regex or None

DEFAULT_BREVO_API_URL = "https://api.brevo.com/v3/smtp/email"


def normalize_brevo_api_url(raw_url: str) -> str:
    """Ensure BREVO_API_URL targets Brevo's /v3/smtp/email endpoint."""
    cleaned = (raw_url or "").strip().strip("\"'").strip().rstrip("/")
    if not cleaned:
        return DEFAULT_BREVO_API_URL
    if cleaned in {"https://api.brevo.com", "https://api.brevo.com/v3"}:
        return DEFAULT_BREVO_API_URL
    return cleaned


# Transactional email configuration (Brevo HTTP API)
BREVO_API_KEY = _clean_env("BREVO_API_KEY", "")
BREVO_API_URL = normalize_brevo_api_url(_clean_env("BREVO_API_URL", DEFAULT_BREVO_API_URL))
EMAIL_FROM = _clean_env("EMAIL_FROM", "")
EMAIL_FROM_NAME = _clean_env("EMAIL_FROM_NAME", "PaySplit") or "PaySplit"

def _clean_bool(name: str, default: bool = False) -> bool:
    raw = _clean_env(name, "true" if default else "false").lower()
    return raw in {"1", "true", "yes", "on"}


# Paystack payment, DVA, transfer & Nigerian bank verification configuration
BANK_PROVIDER = _clean_env("BANK_PROVIDER", "paystack").lower() or "paystack"
PAYSTACK_SECRET_KEY = _clean_env("PAYSTACK_SECRET_KEY", "")
PAYSTACK_PUBLIC_KEY = _clean_env("PAYSTACK_PUBLIC_KEY", "")
PAYSTACK_API_URL = _clean_env("PAYSTACK_API_URL", "https://api.paystack.co").rstrip("/")
PAYSTACK_DVA_MODE = (_clean_env("PAYSTACK_DVA_MODE", "shared").lower() or "shared")
PAYSTACK_DVA_PREFERRED_BANK = _clean_env("PAYSTACK_DVA_PREFERRED_BANK", "titan-paystack") or "titan-paystack"
PAYSTACK_TRANSFERS_ENABLED = _clean_bool("PAYSTACK_TRANSFERS_ENABLED", False)
PAYSTACK_SHARED_BANK_NAME = _clean_env("PAYSTACK_SHARED_BANK_NAME", "")
PAYSTACK_SHARED_ACCOUNT_NUMBER = _clean_env("PAYSTACK_SHARED_ACCOUNT_NUMBER", "")
PAYSTACK_SHARED_ACCOUNT_NAME = _clean_env("PAYSTACK_SHARED_ACCOUNT_NAME", "")

# Self-contained KYC & Live Camera Face Verification configuration
KYC_PROVIDER = (_clean_env("KYC_PROVIDER", "local").lower() or "local")
KYC_REQUIRE_LIVENESS_IMAGE = _clean_bool("KYC_REQUIRE_LIVENESS_IMAGE", True)

# Interactive Swagger/ReDoc API docs toggle (enabled by default; set ENABLE_DOCS=false to disable)
ENABLE_DOCS = _clean_bool("ENABLE_DOCS", True)


def is_dedicated_dva_enabled() -> bool:
    """Return True when per-user Paystack Dedicated Virtual Accounts are enabled."""
    return PAYSTACK_DVA_MODE == "dedicated" and bool(PAYSTACK_SECRET_KEY)


def is_paystack_transfers_enabled() -> bool:
    """Return True when real Paystack Transfers are enabled for beneficiary splits."""
    return bool(PAYSTACK_TRANSFERS_ENABLED) and bool(PAYSTACK_SECRET_KEY)
FRONTEND_URL = (
    _clean_env(
        "FRONTEND_URL",
        DEFAULT_PROD_FRONTEND_URL if not is_dev_env() else "http://localhost:5173",
    )
    .rstrip("/")
)

# Optional initial Super Admin seeding (auto-seeded only in dev unless configured via env)
ADMIN_SEED_EMAIL = _clean_env(
    "PAYSPLIT_ADMIN_EMAIL", "admin@paysplit.local" if is_dev_env() else ""
).lower()
ADMIN_SEED_PASSWORD = _clean_env(
    "PAYSPLIT_ADMIN_PASSWORD", "AdminPass123!" if is_dev_env() else ""
)
ADMIN_SEED_FIRST_NAME = _clean_env("PAYSPLIT_ADMIN_FIRST_NAME", "Marcus") or "Marcus"
ADMIN_SEED_LAST_NAME = _clean_env("PAYSPLIT_ADMIN_LAST_NAME", "Vance") or "Vance"


def get_frontend_url() -> str:
    """Return a valid frontend URL, rejecting localhost/HTTP links outside dev."""
    url = (FRONTEND_URL or "").strip().rstrip("/")
    if not is_dev_env():
        lowered = url.lower()
        if (
            not url
            or not lowered.startswith("https://")
            or "localhost" in lowered
            or "127.0.0.1" in lowered
        ):
            return DEFAULT_PROD_FRONTEND_URL
    return url or "http://localhost:5173"


def validate_startup_config() -> list[str]:
    """Validate security-critical and operational settings for non-dev environments.

    Raises RuntimeError when fatal security config (such as default JWT secret or
    missing explicit CORS origin) is detected outside development. Returns a list of
    non-fatal operational warnings (such as missing volume mount or email setup).
    """
    if is_dev_env():
        return []

    fatal_errors: list[str] = []
    warnings: list[str] = []

    if not SECRET_KEY or SECRET_KEY == DEV_DEFAULT_SECRET_KEY or len(SECRET_KEY) < 32:
        fatal_errors.append(
            "PAYSPLIT_SECRET_KEY must be set to a unique secret of at least 32 characters in production."
        )

    if not CORS_ORIGINS and not CORS_ORIGIN_REGEX:
        fatal_errors.append(
            "PAYSPLIT_CORS_ORIGINS must include at least one explicit frontend origin in production."
        )

    has_persistent_db_url = bool(_raw_database_url) and (
        isinstance(DATABASE_PATH, Path)
        and DATABASE_PATH.is_absolute()
        and not str(DATABASE_PATH).startswith(str(BASE_DIR))
    )
    if not os.getenv("RAILWAY_VOLUME_MOUNT_PATH") and not has_persistent_db_url:
        warnings.append(
            f"Neither RAILWAY_VOLUME_MOUNT_PATH nor a persistent volume DATABASE_URL is set; SQLite database at {DATABASE_PATH} will not persist across redeploys."
        )

    if not BREVO_API_KEY or not EMAIL_FROM:
        warnings.append(
            "BREVO_API_KEY or EMAIL_FROM is missing; email verification endpoints will return HTTP 503 until configured."
        )

    if not PAYSTACK_SECRET_KEY:
        warnings.append(
            "PAYSTACK_SECRET_KEY is missing; live bank account resolution endpoints will return HTTP 503 until configured."
        )

    if fatal_errors:
        raise RuntimeError("Invalid production configuration: " + " ".join(fatal_errors))

    return warnings
