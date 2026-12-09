from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from .config import CORS_ORIGINS
from . import database
from .routers import (
    auth,
    dashboard,
    destinations,
    onboarding,
    profile,
    split_rules,
    transactions,
)

_initialized_db_path = None


def ensure_db_ready() -> None:
    global _initialized_db_path
    current_path = str(database.DATABASE_PATH)
    if _initialized_db_path != current_path or not database.DATABASE_PATH.exists():
        database.init_db()
        _initialized_db_path = current_path


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_db_ready()
    yield


app = FastAPI(
    title="PaySplit API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def init_db_middleware(request: Request, call_next):
    ensure_db_ready()
    return await call_next(request)


@app.get("/api/health")
def health_check():
    return {"status": "ok"}


app.include_router(auth.router, prefix="/api")
app.include_router(onboarding.router, prefix="/api")
app.include_router(dashboard.router, prefix="/api")
app.include_router(destinations.router, prefix="/api")
app.include_router(split_rules.router, prefix="/api")
app.include_router(transactions.router, prefix="/api")
app.include_router(profile.router, prefix="/api")
