"""FastAPI application entrypoint for WARROOM AI."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings, load_environment

load_environment(override=False)
from app.api.router import api_router
from app.core.logging import configure_logging
from app.database import SessionLocal, init_db
from app.models import AgentExecution, Task

configure_logging()
logger = logging.getLogger(__name__)


def reconcile_orphaned_tasks() -> int:
    """Mark any tasks/executions left running from an earlier server process as failed."""
    now = datetime.now(timezone.utc)
    reconciled = 0
    with SessionLocal() as db:
        stale_tasks = db.query(Task).filter(Task.status.in_(["pending", "running"])).all()
        for task in stale_tasks:
            task.status = "failed"
            task.error_message = "Task interrupted by backend restart."
            task.completed_at = now
            reconciled += 1
        stale_execs = (
            db.query(AgentExecution)
            .filter(AgentExecution.status.in_(["pending", "running", "reviewing", "revising"]))
            .all()
        )
        for ex in stale_execs:
            ex.status = "failed"
            ex.error_message = "Interrupted by backend restart."
            ex.completed_at = now
        if stale_tasks or stale_execs:
            db.commit()
    return reconciled


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize database tables on startup and reconcile orphaned runs safely."""
    settings = get_settings()
    if not settings.is_gemini_configured():
        logger.warning(
            "GOOGLE_API_KEY is not configured in %s; live Gemini execution will fail until set.",
            settings.model_config.get("env_file"),
        )
    try:
        init_db()
        orphaned = reconcile_orphaned_tasks()
    except Exception as exc:
        logger.error("Database initialization failed during startup: %s", type(exc).__name__)
        orphaned = 0
    logger.info(
        "WARROOM AI backend initialized (model=%s, gemini_configured=%s, reconciled_orphans=%d)",
        settings.GEMINI_MODEL,
        settings.is_gemini_configured(),
        orphaned,
    )
    yield


app = FastAPI(
    title="WARROOM AI API",
    description="Autonomous Multi-Agent Problem-Solving Platform powered by LangGraph & Google Gemini",
    version="1.0.0",
    lifespan=lifespan,
)

settings = get_settings()
safe_origins = [origin for origin in settings.cors_origins if origin != "*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=safe_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "Accept",
        "Origin",
        "X-Requested-With",
        "X-CSRF-Token",
    ],
)


@app.exception_handler(Exception)
async def safe_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    """Prevent internal stack traces or secrets from leaking to API consumers."""
    logger.exception("Unhandled API error: %s", type(exc).__name__)
    return JSONResponse(
        status_code=500,
        content={"detail": "An internal server error occurred. Please check server logs."},
    )


app.include_router(api_router)


@app.get("/health")
def basic_health() -> dict[str, str]:
    """Simple root health check confirming FastAPI is running."""
    return {
        "status": "ok",
        "service": "warroom-ai-backend",
        "version": "1.0.0",
    }


@app.get("/")
def root() -> dict[str, str]:
    return {
        "name": "WARROOM AI",
        "tagline": "One Problem. Multiple Minds. One Coordinated Solution.",
        "docs": "/docs",
        "health": "/health",
        "api_health": "/api/health",
    }
