"""Google OAuth ID token verification."""

from __future__ import annotations

import logging
from typing import Optional

from fastapi import HTTPException, status
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from app.config import get_settings

logger = logging.getLogger(__name__)


def verify_google_id_token(credential: str) -> dict[str, Optional[str]]:
    """Cryptographically verify a Google ID token against configured Client ID."""
    settings = get_settings()
    client_id = settings.resolved_google_oauth_client_id
    if not client_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Sign-In is not configured on this server (missing GOOGLE_OAUTH_CLIENT_ID).",
        )

    try:
        id_info = google_id_token.verify_oauth2_token(
            credential,
            google_requests.Request(),
            audience=client_id,
        )
    except ValueError as exc:
        logger.warning("Google ID token verification rejected: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google authentication could not be verified. Please try again.",
        ) from exc
    except Exception as exc:
        logger.error("Google ID token verification error: %s", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach Google verification service right now.",
        ) from exc

    issuer = str(id_info.get("iss") or "")
    if issuer not in {"accounts.google.com", "https://accounts.google.com"}:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Google token issuer.",
        )

    if not id_info.get("email_verified"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your Google account email must be verified before signing in.",
        )

    email = str(id_info.get("email") or "").strip().lower()
    google_id = str(id_info.get("sub") or "").strip()
    if not email or not google_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google token did not include required account identity claims.",
        )

    full_name = str(id_info.get("name") or email.split("@")[0]).strip()[:120]
    picture_url = str(id_info.get("picture") or "").strip()[:1024] or None
    return {
        "google_id": google_id,
        "email": email,
        "full_name": full_name or "Google User",
        "picture_url": picture_url,
    }
