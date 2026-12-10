"""Application-level domain and HTTP exception helpers."""

from fastapi import HTTPException, status


class WarroomError(Exception):
    """Base exception for WARROOM AI domain errors."""


class AuthenticationError(HTTPException):
    """Raised when authentication credentials or session state are invalid."""

    def __init__(self, detail: str = "Authentication required. Please sign in.") -> None:
        super().__init__(status_code=status.HTTP_401_UNAUTHORIZED, detail=detail)


class AuthorizationError(HTTPException):
    """Raised when an authenticated user is not permitted to perform an action."""

    def __init__(self, detail: str = "You do not have permission to perform this action.") -> None:
        super().__init__(status_code=status.HTTP_403_FORBIDDEN, detail=detail)


class ResourceNotFoundError(HTTPException):
    """Raised when a requested resource does not exist."""

    def __init__(self, detail: str = "Requested resource was not found.") -> None:
        super().__init__(status_code=status.HTTP_404_NOT_FOUND, detail=detail)
