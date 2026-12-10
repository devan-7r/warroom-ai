"""Authentication security primitives: Argon2id, JWT sessions, CSRF, rate limits, SMTP."""

from __future__ import annotations

import hashlib
import hmac
import logging
import smtplib
import threading
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Optional

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import AuthSession, User

logger = logging.getLogger(__name__)

_password_hasher = PasswordHasher()


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def hash_password(plain_password: str) -> str:
    """Hash password securely using Argon2id."""
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: Optional[str]) -> bool:
    """Verify plaintext password against stored Argon2id hash in constant time."""
    if not password_hash:
        return False
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def hash_reset_token(raw_token: str) -> str:
    """Derive deterministic SHA-256 hex digest for single-use reset tokens."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def create_session_token(
    db: Session,
    user: User,
    *,
    remember_me: bool = False,
) -> tuple[str, str, int]:
    """Create a persistent AuthSession row and signed HS256 JWT + CSRF token."""
    settings = get_settings()
    now = utcnow()
    ttl = (
        timedelta(days=settings.REMEMBER_ME_EXPIRE_DAYS)
        if remember_me
        else timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    expires_at = now + ttl
    session_id = str(uuid.uuid4())
    csrf_token = hashlib.sha256(f"{uuid.uuid4()}:{session_id}:{now.timestamp()}".encode()).hexdigest()[:48]

    session_row = AuthSession(
        id=session_id,
        user_id=user.id,
        remember_me=remember_me,
        revoked=False,
        created_at=now,
        expires_at=expires_at,
    )
    db.add(session_row)
    db.flush()

    payload = {
        "sub": user.id,
        "jti": session_id,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
        "remember_me": remember_me,
    }
    encoded_jwt = jwt.encode(payload, settings.resolved_jwt_secret, algorithm=settings.JWT_ALGORITHM)
    max_age = int(ttl.total_seconds())
    return encoded_jwt, csrf_token, max_age


def set_auth_cookies(
    response: Response,
    *,
    jwt_token: str,
    csrf_token: str,
    max_age_seconds: int,
    remember_me: bool,
) -> None:
    """Attach HttpOnly session cookie and SameSite-protected CSRF cookie."""
    settings = get_settings()
    cookie_max_age = max_age_seconds if remember_me else None

    response.set_cookie(
        key=settings.AUTH_COOKIE_NAME,
        value=jwt_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,  # type: ignore[arg-type]
        max_age=cookie_max_age,
        path="/",
    )
    response.set_cookie(
        key=settings.CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,  # type: ignore[arg-type]
        max_age=cookie_max_age,
        path="/",
    )


def clear_auth_cookies(response: Response) -> None:
    """Expire both session and CSRF cookies cleanly."""
    settings = get_settings()
    response.delete_cookie(key=settings.AUTH_COOKIE_NAME, path="/")
    response.delete_cookie(key=settings.CSRF_COOKIE_NAME, path="/")


def extract_bearer_or_cookie_token(request: Request) -> tuple[Optional[str], bool]:
    """Return (jwt_token, from_cookie) from Authorization header or HttpOnly session cookie."""
    auth_header = request.headers.get("Authorization") or ""
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        if token:
            return token, False

    settings = get_settings()
    cookie_token = request.cookies.get(settings.AUTH_COOKIE_NAME)
    if cookie_token:
        return cookie_token, True
    return None, False


def decode_and_verify_session(
    token: str,
    db: Session,
) -> tuple[User, AuthSession]:
    """Verify JWT signature, expiration, and active DB AuthSession status."""
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.resolved_jwt_secret,
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["sub", "jti", "exp"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired. Please sign in again.",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication session.",
        ) from exc

    user_id = str(payload.get("sub") or "")
    session_id = str(payload.get("jti") or "")
    if not user_id or not session_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication session.",
        )

    session_row = db.get(AuthSession, session_id)
    if not session_row or session_row.revoked or session_row.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has been signed out or revoked.",
        )

    if _as_utc(session_row.expires_at) <= utcnow():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired. Please sign in again.",
        )

    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account is unavailable or inactive.",
        )
    return user, session_row


def verify_csrf_if_cookie_mutation(request: Request, from_cookie: bool) -> None:
    """Enforce double-submit X-CSRF-Token header check on mutating cookie-authenticated requests."""
    if not from_cookie:
        return
    if request.method.upper() in {"GET", "HEAD", "OPTIONS"}:
        return
    settings = get_settings()
    cookie_csrf = request.cookies.get(settings.CSRF_COOKIE_NAME) or ""
    header_csrf = request.headers.get("X-CSRF-Token") or ""
    if not cookie_csrf or not header_csrf or not hmac.compare_digest(cookie_csrf, header_csrf):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF validation failed. Please refresh and try again.",
        )


def send_password_reset_email(*, to_email: str, full_name: str, raw_token: str) -> None:
    """Send time-limited single-use password reset link via configured SMTP server."""
    settings = get_settings()
    if not settings.is_email_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Password reset email delivery is not configured on this server.",
        )

    frontend_base = settings.FRONTEND_URL.split(",")[0].strip().rstrip("/") or "http://localhost:5173"
    reset_url = f"{frontend_base}/reset-password?token={raw_token}"

    msg = EmailMessage()
    msg["Subject"] = "Reset your WARROOM AI password"
    msg["From"] = settings.SMTP_FROM_EMAIL
    msg["To"] = to_email
    msg.set_content(
        f"Hi {full_name},\n\n"
        "We received a request to reset your WARROOM AI account password.\n"
        f"Reset your password (link valid for 30 minutes, single-use):\n{reset_url}\n\n"
        "If you did not request this, you can safely ignore this message.\n"
    )
    msg.add_alternative(
        f"""
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Inter',sans-serif;background:#09090b;color:#f4f4f5;padding:32px;border-radius:16px;">
          <h2 style="margin:0 0 12px;color:#ffffff;">Reset your WARROOM AI password</h2>
          <p style="margin:0 0 16px;color:#d4d4d8;">Hi {full_name},</p>
          <p style="margin:0 0 24px;color:#a1a1aa;">Click the button below to choose a new password. This link expires in 30 minutes and can only be used once.</p>
          <a href="{reset_url}" style="display:inline-block;background:#ffffff;color:#000000;font-weight:600;padding:12px 24px;border-radius:999px;text-decoration:none;">Reset Password</a>
          <p style="margin:24px 0 0;font-size:12px;color:#71717a;">If you did not request a password reset, no action is needed.</p>
        </div>
        """,
        subtype="html",
    )

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
        if settings.SMTP_USE_TLS:
            server.starttls()
        if settings.SMTP_USER and settings.SMTP_PASSWORD:
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        server.send_message(msg)


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding window rate limiter for auth endpoints."""

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def clear(self) -> None:
        with self._lock:
            self._buckets.clear()

    def check(self, key: str, *, max_requests: int, window_seconds: int) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._buckets[key]
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= max_requests:
                retry_after = max(1, int(window_seconds - (now - bucket[0])))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many authentication attempts. Please wait a moment and try again.",
                    headers={"Retry-After": str(retry_after)},
                )
            bucket.append(now)


auth_rate_limiter = SlidingWindowRateLimiter()
