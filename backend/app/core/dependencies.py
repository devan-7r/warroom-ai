"""FastAPI request dependencies for database sessions, authentication, and rate limiting."""

from __future__ import annotations

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.security import (
    auth_rate_limiter,
    decode_and_verify_session,
    extract_bearer_or_cookie_token,
    verify_csrf_if_cookie_mutation,
)
from app.database import get_db
from app.models import User


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    """FastAPI dependency returning authenticated User or raising HTTP 401/403."""
    token, from_cookie = extract_bearer_or_cookie_token(request)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in.",
        )
    user, _ = decode_and_verify_session(token, db)
    verify_csrf_if_cookie_mutation(request, from_cookie)
    return user


def enforce_rate_limit(scope: str, max_requests: int = 12, window_seconds: int = 60):
    """Build a FastAPI dependency enforcing rate limits per client IP and endpoint scope."""

    def _dependency(request: Request) -> None:
        forwarded = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
        client_ip = forwarded or (request.client.host if request.client else "unknown")
        auth_rate_limiter.check(
            f"{scope}:{client_ip}",
            max_requests=max_requests,
            window_seconds=window_seconds,
        )

    return _dependency


__all__ = ["get_db", "get_current_user", "enforce_rate_limit"]
