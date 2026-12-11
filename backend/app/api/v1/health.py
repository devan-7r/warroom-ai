"""Health check REST API endpoints."""

from __future__ import annotations

import logging
import re

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.agents.llm import verify_gemini_connectivity
from app.config import get_settings
from app.core.dependencies import get_db
from app.schemas import GeminiHealthResponse, HealthResponse
from app.workers.task_runner import task_runner

router = APIRouter(tags=["Health"])
logger = logging.getLogger(__name__)


def _safe_database_error(exc: Exception) -> str:
    """Keep connection diagnostics useful without logging credentials or query values."""
    message = str(getattr(exc, "orig", exc))
    message = re.sub(
        r"(?i)(postgres(?:ql)?(?:\+[^:/?#]+)?://)[^@\s]+@",
        r"\1***@",
        message,
    )
    return message[:500]


@router.get("/health", response_model=HealthResponse)
def health_check(db: Session = Depends(get_db)) -> HealthResponse:
    """Check API, database connectivity, and Gemini configuration status."""
    settings = get_settings()
    db_status = "connected"
    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:
        db_status = "error"
        logger.error(
            "Database health check failed (%s): %s",
            type(exc).__name__,
            _safe_database_error(exc),
        )

    return HealthResponse(
        status="healthy" if db_status == "connected" else "degraded",
        database=db_status,
        gemini_configured=settings.is_gemini_configured(),
        gemini_model=settings.GEMINI_MODEL,
        active_tasks=task_runner.active_count,
    )


@router.get("/health/gemini", response_model=GeminiHealthResponse)
async def gemini_health_check() -> GeminiHealthResponse:
    """Safely test live Google Gemini API connectivity without exposing secrets."""
    result = await verify_gemini_connectivity()
    return GeminiHealthResponse(**result)
