import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

IS_VERCEL = os.getenv("VERCEL") == "1"
PAYSPLIT_ENV = os.getenv("PAYSPLIT_ENV", "development")
SECRET_KEY = os.getenv(
    "PAYSPLIT_SECRET_KEY",
    "paysplit-dev-only-secret-key-change-in-production-32bytes",
)
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("PAYSPLIT_TOKEN_EXPIRE_MINUTES", "1440"))

_default_db = Path("/tmp/paysplit.db") if IS_VERCEL else (BASE_DIR / "paysplit.db")
DATABASE_PATH = Path(os.getenv("PAYSPLIT_DB_PATH", str(_default_db)))

_raw_origins = os.getenv(
    "PAYSPLIT_CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
)
CORS_ORIGINS = [origin.strip() for origin in _raw_origins.split(",") if origin.strip()]
_vercel_url = os.getenv("VERCEL_URL")
if _vercel_url:
    CORS_ORIGINS.append(f"https://{_vercel_url}")
