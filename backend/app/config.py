"""Centralized application configuration for WARROOM AI."""

from __future__ import annotations

import logging
import os
import secrets
from functools import lru_cache
from pathlib import Path
from typing import List

from dotenv import load_dotenv
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
ENV_FILE_PATH = BACKEND_DIR / ".env"
DEV_JWT_KEY_PATH = BACKEND_DIR / ".dev_jwt_secret"


def _load_or_create_dev_jwt_secret() -> str:
    """Create a local ignored CSPRNG secret once so dev sessions survive restarts."""
    if DEV_JWT_KEY_PATH.exists():
        stored = DEV_JWT_KEY_PATH.read_text(encoding="utf-8").strip()
        if len(stored) >= 32:
            return stored
    generated = secrets.token_urlsafe(48)
    try:
        DEV_JWT_KEY_PATH.write_text(generated, encoding="utf-8")
        os.chmod(DEV_JWT_KEY_PATH, 0o600)
    except OSError:
        pass
    return generated


_DEV_FALLBACK_JWT_SECRET = _load_or_create_dev_jwt_secret()


def load_environment(override: bool = False) -> Path:
    """Load environment variables from the resolved backend/.env path."""
    if ENV_FILE_PATH.exists():
        load_dotenv(dotenv_path=ENV_FILE_PATH, override=override)
    return ENV_FILE_PATH


# Ensure backend/.env is loaded before Settings or Gemini clients are initialized.
load_environment(override=False)


class Settings(BaseSettings):
    """Application settings loaded from environment variables and backend/.env."""

    model_config = SettingsConfigDict(
        env_file=str(ENV_FILE_PATH),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    GOOGLE_API_KEY: str = ""
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.6-flash"
    DATABASE_URL: str = Field(
        default_factory=lambda: (
            os.getenv("DATABASE_URL")
            or os.getenv("POSTGRES_URL_NON_POOLING")
            or os.getenv("POSTGRES_URL")
            or f"sqlite:///{(BACKEND_DIR / 'warroom.db').as_posix()}"
        )
    )
    FRONTEND_URL: str = "http://localhost:5173"
    BACKEND_HOST: str = "0.0.0.0"
    BACKEND_PORT: int = 8000

    LLM_TIMEOUT_SECONDS: int = 90
    LLM_MAX_RETRIES: int = 2
    GEMINI_MAX_OUTPUT_TOKENS: int = 16384
    MAX_REVISION_ATTEMPTS: int = 2
    LOG_LEVEL: str = "INFO"

    # Authentication & Security settings
    JWT_SECRET_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REMEMBER_ME_EXPIRE_DAYS: int = 30
    AUTH_COOKIE_NAME: str = "warroom_session"
    CSRF_COOKIE_NAME: str = "warroom_csrf"
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: str = "lax"
    GOOGLE_OAUTH_CLIENT_ID: str = ""
    GOOGLE_CLIENT_ID: str = ""

    # SMTP Email Delivery for Forgot/Reset Password
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_USE_TLS: bool = True

    @property
    def resolved_jwt_secret(self) -> str:
        """Resolve JWT signing secret from environment, falling back to local dev CSPRNG key."""
        for candidate in (os.getenv("JWT_SECRET_KEY"), self.JWT_SECRET_KEY):
            cleaned = (candidate or "").strip().strip("'\"")
            if cleaned and cleaned != "replace_with_a_long_random_secret_key":
                return cleaned
        return _DEV_FALLBACK_JWT_SECRET

    @property
    def resolved_google_oauth_client_id(self) -> str:
        """Resolve configured Google OAuth 2.0 Web Client ID cleanly."""
        for candidate in (
            os.getenv("GOOGLE_OAUTH_CLIENT_ID"),
            self.GOOGLE_OAUTH_CLIENT_ID,
            os.getenv("GOOGLE_CLIENT_ID"),
            self.GOOGLE_CLIENT_ID,
            os.getenv("VITE_GOOGLE_CLIENT_ID"),
        ):
            cleaned = (candidate or "").strip().strip("'\"")
            if cleaned and "your_google_oauth_client_id" not in cleaned:
                return cleaned
        return ""

    def is_google_oauth_configured(self) -> bool:
        return bool(self.resolved_google_oauth_client_id)

    def is_email_configured(self) -> bool:
        """Return True only when real SMTP delivery credentials/host are configured."""
        host = (os.getenv("SMTP_HOST") or self.SMTP_HOST or "").strip()
        sender = (os.getenv("SMTP_FROM_EMAIL") or self.SMTP_FROM_EMAIL or "").strip()
        return bool(host and sender)

    @property
    def resolved_google_api_key(self) -> str:
        """Read GOOGLE_API_KEY via os.getenv() with safe fallback to legacy key names."""
        candidates = (
            os.getenv("GOOGLE_API_KEY"),
            self.GOOGLE_API_KEY,
            os.getenv("GEMINI_API_KEY"),
            self.GEMINI_API_KEY,
            os.getenv("gemini_api_key"),
        )
        for candidate in candidates:
            cleaned = (candidate or "").strip().strip("'\"")
            if cleaned and cleaned != "your_gemini_api_key_here":
                return cleaned
        return ""

    def is_gemini_configured(self) -> bool:
        """Return True when a non-placeholder Gemini API key is configured."""
        return bool(self.resolved_google_api_key)

    @property
    def cors_origins(self) -> List[str]:
        """Parse FRONTEND_URL (comma-separated allowed) into CORS origins list."""
        origins = [
            origin.strip().rstrip("/")
            for origin in (self.FRONTEND_URL or "").split(",")
            if origin.strip()
        ]
        defaults = ["http://localhost:5173", "http://127.0.0.1:5173"]
        for default in defaults:
            if default not in origins:
                origins.append(default)
        return origins


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached Settings instance after ensuring backend/.env is loaded."""
    load_environment(override=False)
    return Settings()


def redact_secrets(text: str) -> str:
    """Replace any configured API key or auth secret occurrences inside text with ***REDACTED***."""
    if not text:
        return text
    settings = get_settings()
    for secret in {
        settings.resolved_google_api_key,
        settings.resolved_jwt_secret,
        settings.SMTP_PASSWORD,
        (os.getenv("GOOGLE_API_KEY") or "").strip(),
        (os.getenv("GEMINI_API_KEY") or "").strip(),
        (os.getenv("gemini_api_key") or "").strip(),
        (os.getenv("JWT_SECRET_KEY") or "").strip(),
        (os.getenv("SMTP_PASSWORD") or "").strip(),
    }:
        if secret and len(secret) > 6 and secret in text:
            text = text.replace(secret, "***REDACTED***")
    return text


class SecretRedactingFilter(logging.Filter):
    """Ensure accidental API key strings never appear in application logs."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.msg, str):
            record.msg = redact_secrets(record.msg)
        if record.args:
            if isinstance(record.args, tuple):
                record.args = tuple(
                    redact_secrets(a) if isinstance(a, str) else a for a in record.args
                )
            elif isinstance(record.args, dict):
                record.args = {
                    k: redact_secrets(v) if isinstance(v, str) else v
                    for k, v in record.args.items()
                }
        return True


def configure_logging() -> None:
    """Configure structured logging for WARROOM AI backend."""
    settings = get_settings()
    level = getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO)
    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )
    root_logger = logging.getLogger()
    root_logger.addFilter(SecretRedactingFilter())
