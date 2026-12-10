"""Google OAuth authentication and account-linking service."""

from __future__ import annotations

import uuid

from fastapi import HTTPException, Response, status
from sqlalchemy.orm import Session

from app.core.security import create_session_token, set_auth_cookies, utcnow
from app.integrations.google.oauth import verify_google_id_token
from app.models import User
from app.repositories import UserRepository
from app.schemas import AuthResponse, GoogleAuthRequest, UserResponse


class GoogleAuthService:
    """Service handling Google Sign-In verification and account creation/linking."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = UserRepository(db)

    def sign_in(self, payload: GoogleAuthRequest, response: Response) -> AuthResponse:
        claims = verify_google_id_token(payload.credential)
        google_id = claims["google_id"] or ""
        email = claims["email"] or ""
        full_name = claims["full_name"] or "Google User"
        picture_url = claims["picture_url"]

        now = utcnow()
        user = self.repo.get_by_google_id(google_id)

        if not user:
            user_by_email = self.repo.get_by_email(email)
            if user_by_email:
                user = user_by_email
                user.google_id = google_id
                if "google" not in user.auth_provider:
                    user.auth_provider = f"{user.auth_provider},google"
                if picture_url:
                    user.picture_url = picture_url
                if not user.full_name:
                    user.full_name = full_name
            else:
                user = User(
                    id=str(uuid.uuid4()),
                    full_name=full_name,
                    email=email,
                    auth_provider="google",
                    google_id=google_id,
                    password_hash=None,
                    picture_url=picture_url,
                    is_active=True,
                    created_at=now,
                    last_login_at=now,
                )
                self.repo.create(user)
        else:
            if picture_url:
                user.picture_url = picture_url
            if full_name and not user.full_name:
                user.full_name = full_name

        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is disabled.",
            )

        user.last_login_at = now
        jwt_token, csrf_token, max_age = create_session_token(
            self.db,
            user,
            remember_me=payload.remember_me,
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
            message="Signed in with Google successfully.",
        )
