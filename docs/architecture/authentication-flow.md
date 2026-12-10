# Authentication Flow

- **Email / Password:** Argon2id password hashing (`argon2-cffi`), complexity validation, and per-IP sliding-window rate limiting.
- **Google OAuth 2.0:** Official Google Identity Services ID token verification (`google.oauth2.id_token.verify_oauth2_token`) with automatic account linking on verified email.
- **Sessions & CSRF:** HS256 JWT stored in `HttpOnly`, `SameSite` cookies backed by revocable `auth_sessions` rows and double-submit `X-CSRF-Token` validation on state-changing requests.
- **Password Reset:** Time-limited, single-use SHA-256 hashed tokens delivered via configured SMTP TLS.
