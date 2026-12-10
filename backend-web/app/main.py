from contextlib import asynccontextmanager
import logging
import sys
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import (
    CORS_ORIGINS,
    CORS_ORIGIN_REGEX,
    PAYSPLIT_ENV,
    is_dev_env,
    validate_startup_config,
)
from .database import check_db_health, init_db
from .routers import (
    auth,
    dashboard,
    destinations,
    onboarding,
    profile,
    split_rules,
    transactions,
)

logger = logging.getLogger("paysplit.app")
if not logger.handlers:
    _handler = logging.StreamHandler(sys.stdout)
    _handler.setFormatter(
        logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")
    )
    logger.addHandler(_handler)
    logger.setLevel(logging.INFO)
    logger.propagate = False


@asynccontextmanager
async def lifespan(_app: FastAPI):
    warnings = validate_startup_config()
    for warning in warnings:
        logger.warning(warning)
    init_db()
    logger.info("PaySplit API ready (env=%s, origins=%s)", PAYSPLIT_ENV, CORS_ORIGINS)
    yield


app = FastAPI(
    title="PaySplit API",
    version="1.0.0",
    docs_url="/docs" if is_dev_env() else None,
    redoc_url="/redoc" if is_dev_env() else None,
    openapi_url="/openapi.json" if is_dev_env() else None,
    lifespan=lifespan,
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception(
        "Unhandled server error on %s %s: %s",
        request.method,
        request.url.path,
        exc,
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error."},
    )


app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_origin_regex=CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept", "Origin"],
)


def _health_payload():
    if not check_db_health():
        return JSONResponse(
            status_code=503,
            content={"status": "error", "database": "unavailable"},
        )
    return {"status": "ok", "database": "ok"}


@app.get("/health")
def root_health_check():
    return _health_payload()


@app.get("/api/health")
def health_check():
    return _health_payload()


app.include_router(auth.router, prefix="/api")
app.include_router(onboarding.router, prefix="/api")
app.include_router(dashboard.router, prefix="/api")
app.include_router(destinations.router, prefix="/api")
app.include_router(split_rules.router, prefix="/api")
app.include_router(transactions.router, prefix="/api")
app.include_router(profile.router, prefix="/api")
