"""User, AuthSession, and PasswordResetToken persistence operations."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy.orm import Session

from app.models import AuthSession, PasswordResetToken, User


class UserRepository:
    """Data-access layer for user accounts, sessions, and password reset tokens."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, user_id: str) -> Optional[User]:
        return self.db.get(User, user_id)

    def get_by_email(self, email: str) -> Optional[User]:
        return self.db.query(User).filter(User.email == email).first()

    def get_by_google_id(self, google_id: str) -> Optional[User]:
        return self.db.query(User).filter(User.google_id == google_id).first()

    def create(self, user: User) -> User:
        self.db.add(user)
        self.db.flush()
        return user

    def invalidate_unused_reset_tokens(self, user_id: str, now: datetime) -> None:
        self.db.query(PasswordResetToken).filter(
            PasswordResetToken.user_id == user_id,
            PasswordResetToken.used_at.is_(None),
        ).update({"used_at": now}, synchronize_session=False)

    def create_reset_token(self, token_row: PasswordResetToken) -> PasswordResetToken:
        self.db.add(token_row)
        return token_row

    def get_reset_token_by_hash(self, token_hash: str) -> Optional[PasswordResetToken]:
        return (
            self.db.query(PasswordResetToken)
            .filter(PasswordResetToken.token_hash == token_hash)
            .first()
        )

    def revoke_active_sessions(self, user_id: str) -> None:
        self.db.query(AuthSession).filter(
            AuthSession.user_id == user_id,
            AuthSession.revoked.is_(False),
        ).update({"revoked": True}, synchronize_session=False)
