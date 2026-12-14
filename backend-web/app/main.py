from contextlib import asynccontextmanager
import logging
import sys
from fastapi import FastAPI, Request
from fastapi.exception_handlers import (
    http_exception_handler as fastapi_http_exception_handler,
    request_validation_exception_handler as fastapi_validation_exception_handler,
)
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from .config import (
    CORS_ORIGINS,
    CORS_ORIGIN_REGEX,
    PAYSPLIT_ENV,
    is_dev_env,
    validate_startup_config,
)
from .database import check_db_health, get_sqlite_runtime_status, init_db
from .routers import (
    admin,
    auth,
    dashboard,
    destinations,
    events,
    notifications,
    onboarding,
    payments,
    profile,
    split_rules,
    support,
    transactions,
    webhooks,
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
    db_status = get_sqlite_runtime_status()
    logger.info(
        "SQLite database ready (path=%s, journal_mode=%s)",
        db_status["path"],
        db_status["journal_mode"],
    )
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


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    sanitized_errors = [
        {
            "loc": err.get("loc"),
            "msg": err.get("msg"),
            "type": err.get("type"),
        }
        for err in exc.errors()
    ]
    logger.warning(
        "Request validation error on %s %s: %s",
        request.method,
        request.url.path,
        sanitized_errors,
    )
    return await fastapi_validation_exception_handler(request, exc)


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    if exc.status_code in (400, 422):
        logger.warning(
            "HTTP %s on %s %s: %s",
            exc.status_code,
            request.method,
            request.url.path,
            exc.detail,
        )
    return await fastapi_http_exception_handler(request, exc)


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
    allow_headers=[
        "Authorization",
        "Content-Type",
        "Accept",
        "Origin",
        "Idempotency-Key",
        "X-Requested-With",
    ],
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


app.include_router(admin.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
app.include_router(onboarding.router, prefix="/api")
app.include_router(dashboard.router, prefix="/api")
app.include_router(destinations.router, prefix="/api")
app.include_router(split_rules.router, prefix="/api")
app.include_router(transactions.router, prefix="/api")
app.include_router(profile.router, prefix="/api")
app.include_router(support.router, prefix="/api")
app.include_router(payments.router, prefix="/api")
app.include_router(notifications.router, prefix="/api")
app.include_router(events.router, prefix="/api")
app.include_router(webhooks.router, prefix="/api")
app.include_router(webhooks.router)
