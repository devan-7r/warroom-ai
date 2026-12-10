"""Authentication REST API router for WARROOM AI."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.core.dependencies import enforce_rate_limit, get_current_user, get_db
from app.models import User
from app.schemas import (
    AuthConfigResponse,
    AuthResponse,
    ForgotPasswordRequest,
    GoogleAuthRequest,
    LoginRequest,
    MessageResponse,
    RegisterRequest,
    ResetPasswordRequest,
    UserResponse,
)
from app.services import AuthService, GoogleAuthService, UserService

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.get("/config", response_model=AuthConfigResponse)
def get_auth_config() -> AuthConfigResponse:
    """Expose non-secret runtime authentication capabilities to frontend."""
    return AuthService.get_config()


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(enforce_rate_limit("register", max_requests=10, window_seconds=60))],
)
def register_user(
    payload: RegisterRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    """Create a new email/password user account and establish authenticated session."""
    return AuthService(db).register(payload, response)


@router.post(
    "/login",
    response_model=AuthResponse,
    dependencies=[Depends(enforce_rate_limit("login", max_requests=15, window_seconds=60))],
)
def login_user(
    payload: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    """Authenticate an existing email/password account and issue secure HttpOnly session."""
    return AuthService(db).login(payload, response)


@router.post(
    "/google",
    response_model=AuthResponse,
    dependencies=[Depends(enforce_rate_limit("google", max_requests=20, window_seconds=60))],
)
def google_sign_in(
    payload: GoogleAuthRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    """Verify official Google ID token and authenticate, create, or link account."""
    return GoogleAuthService(db).sign_in(payload, response)


@router.get("/me", response_model=UserResponse)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Return currently authenticated user profile."""
    return UserService(db).to_response(current_user)


@router.post("/logout", response_model=MessageResponse)
def logout_user(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Revoke active session server-side and clear session & CSRF cookies."""
    return AuthService(db).logout(request, response)


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    dependencies=[Depends(enforce_rate_limit("forgot_password", max_requests=5, window_seconds=300))],
)
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Send time-limited single-use reset link if SMTP email delivery is configured."""
    return AuthService(db).forgot_password(payload)


@router.post(
    "/reset-password",
    response_model=MessageResponse,
    dependencies=[Depends(enforce_rate_limit("reset_password", max_requests=8, window_seconds=300))],
)
def reset_password(
    payload: ResetPasswordRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Reset account password using a valid, unexpired, unused reset token."""
    return AuthService(db).reset_password(payload, response)
