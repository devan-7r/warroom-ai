"""User profile and lookup service."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import User
from app.repositories import UserRepository
from app.schemas import UserResponse


class UserService:
    """Service for user profile operations."""

    def __init__(self, db: Session) -> None:
        self.repo = UserRepository(db)

    def to_response(self, user: User) -> UserResponse:
        return UserResponse.model_validate(user)
