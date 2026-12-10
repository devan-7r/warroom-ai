"""Email/password authentication, session management, and password reset service."""

from __future__ import annotations

import logging
import secrets
import uuid
from datetime import timedelta

from fastapi import HTTPException, Request, Response, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.security import (
    _as_utc,
    clear_auth_cookies,
    create_session_token,
    decode_and_verify_session,
    extract_bearer_or_cookie_token,
    hash_password,
    hash_reset_token,
    send_password_reset_email,
    set_auth_cookies,
    utcnow,
    verify_csrf_if_cookie_mutation,
    verify_password,
)
from app.models import PasswordResetToken, User
from app.repositories import UserRepository
from app.schemas import (
    AuthConfigResponse,
    AuthResponse,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    ResetPasswordRequest,
    UserResponse,
)

logger = logging.getLogger(__name__)


class AuthService:
    """Service coordinating registration, login, logout, and password reset flows."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = UserRepository(db)

    @staticmethod
    def get_config() -> AuthConfigResponse:
        settings = get_settings()
        client_id = settings.resolved_google_oauth_client_id or None
        return AuthConfigResponse(
            google_enabled=bool(client_id),
            google_client_id=client_id,
            email_reset_enabled=settings.is_email_configured(),
        )

    def register(self, payload: RegisterRequest, response: Response) -> AuthResponse:
        existing = self.repo.get_by_email(payload.email)
        if existing:
            detail = (
                "An account with this email already exists via Google Sign-In. Please click 'Continue with Google' to sign in."
                if existing.auth_provider == "google" and not existing.password_hash
                else "An account with this email address already exists."
            )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=detail,
            )

        now = utcnow()
        user = User(
            id=str(uuid.uuid4()),
            full_name=payload.full_name,
            email=payload.email,
            auth_provider="email",
            google_id=None,
            password_hash=hash_password(payload.password),
            picture_url=None,
            is_active=True,
            created_at=now,
            last_login_at=now,
        )
        try:
            self.repo.create(user)
        except IntegrityError as exc:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email address already exists.",
            ) from exc

        jwt_token, csrf_token, max_age = create_session_token(self.db, user, remember_me=False)
        self.db.commit()
        self.db.refresh(user)

        set_auth_cookies(
            response,
            jwt_token=jwt_token,
            csrf_token=csrf_token,
            max_age_seconds=max_age,
            remember_me=False,
        )
        return AuthResponse(
            user=UserResponse.model_validate(user),
            csrf_token=csrf_token,
            message="Account created and signed in successfully.",
        )

    def login(self, payload: LoginRequest, response: Response) -> AuthResponse:
        user = self.repo.get_by_email(payload.email)
        if user and user.is_active and not user.password_hash:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="This account uses Google Sign-In. Please click 'Continue with Google' to sign in.",
            )
        if not user or not user.is_active or not verify_password(payload.password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password.",
            )

        user.last_login_at = utcnow()
        jwt_token, csrf_token, max_age = create_session_token(
            self.db, user, remember_me=payload.remember_me
        )
        self.db.commit()
        self.db.refresh(user)

        set_auth_cookies(
            response,
            jwt_token=jwt_token,
            csrf_token=csrf_token,
            max_age_seconds=max_age,
            remember_me=payload.remember_me,
        )
        return AuthResponse(
            user=UserResponse.model_validate(user),
            csrf_token=csrf_token,
            message="Signed in successfully.",
        )

    def logout(self, request: Request, response: Response) -> MessageResponse:
        token, from_cookie = extract_bearer_or_cookie_token(request)
        if token:
            verify_csrf_if_cookie_mutation(request, from_cookie)
            try:
                _, session_row = decode_and_verify_session(token, self.db)
                session_row.revoked = True
                self.db.commit()
            except HTTPException:
                pass

        clear_auth_cookies(response)
        return MessageResponse(message="Signed out successfully.")

    def forgot_password(self, payload: ForgotPasswordRequest) -> MessageResponse:
        settings = get_settings()
        if not settings.is_email_configured():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Password reset emails cannot be sent because SMTP email delivery is not configured "
                    "on this server."
                ),
            )

        user = self.repo.get_by_email(payload.email)
        if user and user.is_active and user.password_hash:
            now = utcnow()
            self.repo.invalidate_unused_reset_tokens(user.id, now)

            raw_token = secrets.token_urlsafe(32)
            token_row = PasswordResetToken(
                id=str(uuid.uuid4()),
                user_id=user.id,
                token_hash=hash_reset_token(raw_token),
                expires_at=now + timedelta(minutes=30),
                used_at=None,
                created_at=now,
            )
            self.repo.create_reset_token(token_row)
            self.db.commit()

            try:
                send_password_reset_email(
                    to_email=user.email,
                    full_name=user.full_name,
                    raw_token=raw_token,
                )
            except Exception as exc:
                logger.error("Failed sending password reset email: %s", type(exc).__name__)
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Failed to deliver reset email. Please try again shortly.",
                ) from exc

        return MessageResponse(
            message="If a password-enabled account exists for that email, a reset link has been sent."
        )

    def reset_password(self, payload: ResetPasswordRequest, response: Response) -> MessageResponse:
        token_hash = hash_reset_token(payload.token)
        token_row = self.repo.get_reset_token_by_hash(token_hash)
        now = utcnow()
        if not token_row or token_row.used_at is not None or _as_utc(token_row.expires_at) <= now:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Reset link is invalid or has expired. Please request a new one.",
            )

        user = self.repo.get_by_id(token_row.user_id)
        if not user or not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Account is unavailable.",
            )

        user.password_hash = hash_password(payload.password)
        if "email" not in user.auth_provider:
            user.auth_provider = f"{user.auth_provider},email"
        token_row.used_at = now

        self.repo.revoke_active_sessions(user.id)
        self.db.commit()

        clear_auth_cookies(response)
        return MessageResponse(
            message="Password updated successfully. Please sign in with your new password."
        )
