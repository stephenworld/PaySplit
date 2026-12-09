import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

PAYSPLIT_ENV = (
    os.getenv("PAYSPLIT_ENV")
    or os.getenv("RAILWAY_ENVIRONMENT_NAME")
    or "development"
).lower()
DEV_ENVS = {"development", "dev", "local", "test"}


def is_dev_env() -> bool:
    """Return True only when running in a local/test environment."""
    return PAYSPLIT_ENV.lower() in DEV_ENVS

SECRET_KEY = os.getenv(
    "PAYSPLIT_SECRET_KEY",
    "paysplit-dev-only-secret-key-change-in-production-32bytes",
)
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("PAYSPLIT_TOKEN_EXPIRE_MINUTES", "1440"))

_volume_dir = os.getenv("RAILWAY_VOLUME_MOUNT_PATH")
_default_db = Path(_volume_dir) / "paysplit.db" if _volume_dir else BASE_DIR / "paysplit.db"
DATABASE_PATH = Path(os.getenv("PAYSPLIT_DB_PATH", str(_default_db)))

_raw_origins = os.getenv(
    "PAYSPLIT_CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173,https://paysplit-pi.vercel.app",
)
CORS_ORIGINS = [origin.strip() for origin in _raw_origins.split(",") if origin.strip()]
CORS_ORIGIN_REGEX = os.getenv(
    "PAYSPLIT_CORS_ORIGIN_REGEX",
    r"^https://.*\.vercel\.app$",
)

DEFAULT_PROD_FRONTEND_URL = "https://paysplit-pi.vercel.app"

# Transactional email configuration (Brevo HTTP API)
BREVO_API_KEY = os.getenv("BREVO_API_KEY", "").strip()
BREVO_API_URL = os.getenv(
    "BREVO_API_URL", "https://api.brevo.com/v3/smtp/email"
).strip()
EMAIL_FROM = os.getenv("EMAIL_FROM", "").strip()
EMAIL_FROM_NAME = os.getenv("EMAIL_FROM_NAME", "PaySplit").strip() or "PaySplit"
FRONTEND_URL = (
    os.getenv(
        "FRONTEND_URL",
        DEFAULT_PROD_FRONTEND_URL if not is_dev_env() else "http://localhost:5173",
    )
    .strip()
    .rstrip("/")
)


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
