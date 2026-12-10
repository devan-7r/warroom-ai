"""Comprehensive authentication, Google OAuth, CSRF, RBAC ownership, reset, and rate-limit tests."""

from __future__ import annotations

import re
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.database import get_db
from app.main import app
from app.models import AuthSession, PasswordResetToken, User
from app.services import task_service as tasks_service
from app.core.security import auth_rate_limiter, hash_reset_token, utcnow


@pytest.fixture()
def auth_client(temp_db_session_factory, monkeypatch):
    auth_rate_limiter.clear()
    get_settings.cache_clear()

    def override_get_db():
        db = temp_db_session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    monkeypatch.setattr(tasks_service, "SessionLocal", temp_db_session_factory)
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_ID", "test-google-client-id.apps.googleusercontent.com")
    get_settings.cache_clear()

    with TestClient(app) as client:
        yield client, temp_db_session_factory

    app.dependency_overrides.clear()
    auth_rate_limiter.clear()
    get_settings.cache_clear()


def test_unauthenticated_access_blocked(auth_client):
    client, _ = auth_client
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/tasks").status_code == 401
    assert (
        client.post(
            "/api/tasks",
            json={
                "prompt": "Build an enterprise workflow engine with audit logs.",
                "category": "Software Engineering",
            },
        ).status_code
        == 401
    )


def test_register_validation_and_duplicate_prevention(auth_client):
    client, session_factory = auth_client

    # Weak password rejected
    weak_resp = client.post(
        "/api/auth/register",
        json={
            "full_name": "Ada Lovelace",
            "email": "ada@example.com",
            "password": "password",
            "confirm_password": "password",
        },
    )
    assert weak_resp.status_code == 422

    # Mismatched passwords rejected
    mismatch_resp = client.post(
        "/api/auth/register",
        json={
            "full_name": "Ada Lovelace",
            "email": "ada@example.com",
            "password": "StrongPass123",
            "confirm_password": "OtherPass123",
        },
    )
    assert mismatch_resp.status_code == 422

    # Valid registration succeeds with HttpOnly cookie & Argon2id hash
    ok_resp = client.post(
        "/api/auth/register",
        json={
            "full_name": "Ada Lovelace",
            "email": "Ada@Example.com",
            "password": "StrongPass123",
            "confirm_password": "StrongPass123",
        },
    )
    assert ok_resp.status_code == 201
    data = ok_resp.json()
    assert data["user"]["email"] == "ada@example.com"
    assert data["user"]["full_name"] == "Ada Lovelace"
    assert "password_hash" not in data["user"]
    assert "access_token" not in data
    assert "warroom_session" in ok_resp.cookies
    assert "warroom_csrf" in ok_resp.cookies

    with session_factory() as db:
        user = db.query(User).filter(User.email == "ada@example.com").one()
        assert user.password_hash and user.password_hash.startswith("$argon2id$")

    # /api/auth/me works immediately with session cookie
    me_resp = client.get("/api/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "ada@example.com"

    # Duplicate email returns 409 Conflict
    dup_resp = client.post(
        "/api/auth/register",
        json={
            "full_name": "Ada Two",
            "email": "ada@example.com",
            "password": "StrongPass123",
            "confirm_password": "StrongPass123",
        },
    )
    assert dup_resp.status_code == 409


def test_login_remember_me_csrf_and_logout(auth_client):
    client, session_factory = auth_client

    client.post(
        "/api/auth/register",
        json={
            "full_name": "Grace Hopper",
            "email": "grace@example.com",
            "password": "Compiler99Strong",
            "confirm_password": "Compiler99Strong",
        },
    )
    csrf = client.cookies.get("warroom_csrf")
    assert client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf}).status_code == 200
    assert client.get("/api/auth/me").status_code == 401

    # Wrong password & unknown account both return 401
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "grace@example.com", "password": "WrongPassword1", "remember_me": False},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "nobody@example.com", "password": "WrongPassword1", "remember_me": False},
        ).status_code
        == 401
    )

    # Login with remember_me=True
    login_resp = client.post(
        "/api/auth/login",
        json={"email": "grace@example.com", "password": "Compiler99Strong", "remember_me": True},
    )
    assert login_resp.status_code == 200
    new_csrf = login_resp.json()["csrf_token"]

    with session_factory() as db:
        active_sessions = db.query(AuthSession).filter(AuthSession.revoked.is_(False)).all()
        assert len(active_sessions) == 1
        assert active_sessions[0].remember_me is True

    # Mutating /api/tasks without X-CSRF-Token header must fail 403 CSRF check
    no_csrf = client.post(
        "/api/tasks",
        json={
            "prompt": "Build an immutable ledger API in FastAPI and Postgres.",
            "category": "Software Engineering",
        },
    )
    assert no_csrf.status_code == 403

    # Logout with valid CSRF token revokes server session and blocks subsequent /me
    logout_resp = client.post("/api/auth/logout", headers={"X-CSRF-Token": new_csrf})
    assert logout_resp.status_code == 200
    assert client.get("/api/auth/me").status_code == 401


def test_google_oauth_new_user_and_account_linking(auth_client, monkeypatch):
    client, session_factory = auth_client

    # Reject unverified email in Google ID token
    monkeypatch.setattr(
        "app.integrations.google.oauth.google_id_token.verify_oauth2_token",
        lambda *_args, **_kwargs: {
            "iss": "https://accounts.google.com",
            "sub": "google-sub-unverified",
            "email": "unverified@gmail.com",
            "email_verified": False,
        },
    )
    bad_resp = client.post("/api/auth/google", json={"credential": "x" * 30})
    assert bad_resp.status_code == 401

    # Valid Google token creates new passwordless Google user
    monkeypatch.setattr(
        "app.integrations.google.oauth.google_id_token.verify_oauth2_token",
        lambda *_args, **_kwargs: {
            "iss": "https://accounts.google.com",
            "sub": "google-sub-123",
            "email": "alan.turing@gmail.com",
            "email_verified": True,
            "name": "Alan Turing",
            "picture": "https://example.com/alan.png",
        },
    )
    ok_resp = client.post("/api/auth/google", json={"credential": "valid-token-" + "a" * 20})
    assert ok_resp.status_code == 200
    body = ok_resp.json()
    assert body["user"]["email"] == "alan.turing@gmail.com"
    assert body["user"]["auth_provider"] == "google"
    assert body["user"]["picture_url"] == "https://example.com/alan.png"

    with session_factory() as db:
        u = db.query(User).filter(User.email == "alan.turing@gmail.com").one()
        assert u.password_hash is None
        assert u.google_id == "google-sub-123"

    # Existing email/password user signs in with verified Google email -> secure account linking (no duplicates!)
    csrf = client.cookies.get("warroom_csrf")
    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf})

    reg_resp = client.post(
        "/api/auth/register",
        json={
            "full_name": "Katherine Johnson",
            "email": "kjohnson@nasa.example",
            "password": "OrbitalMath99",
            "confirm_password": "OrbitalMath99",
        },
    )
    assert reg_resp.status_code == 201
    existing_id = reg_resp.json()["user"]["id"]
    client.post("/api/auth/logout", headers={"X-CSRF-Token": client.cookies.get("warroom_csrf")})

    monkeypatch.setattr(
        "app.integrations.google.oauth.google_id_token.verify_oauth2_token",
        lambda *_args, **_kwargs: {
            "iss": "https://accounts.google.com",
            "sub": "google-sub-kj",
            "email": "kjohnson@nasa.example",
            "email_verified": True,
            "name": "Katherine Johnson",
            "picture": "https://example.com/kj.png",
        },
    )
    linked_resp = client.post("/api/auth/google", json={"credential": "valid-token-" + "b" * 20})
    assert linked_resp.status_code == 200
    assert linked_resp.json()["user"]["id"] == existing_id
    assert "google" in linked_resp.json()["user"]["auth_provider"]

    with session_factory() as db:
        assert db.query(User).filter(User.email == "kjohnson@nasa.example").count() == 1


def test_task_ownership_isolation_between_users(auth_client, monkeypatch):
    client, session_factory = auth_client
    monkeypatch.setattr(tasks_service.task_runner, "start_task", lambda *_args, **_kwargs: None)

    # Register User A & create task
    reg_a = client.post(
        "/api/auth/register",
        json={
            "full_name": "User Alpha",
            "email": "alpha@example.com",
            "password": "AlphaPass123",
            "confirm_password": "AlphaPass123",
        },
    )
    csrf_a = reg_a.json()["csrf_token"]
    task_resp = client.post(
        "/api/tasks",
        headers={"X-CSRF-Token": csrf_a},
        json={
            "prompt": "Design a multi-region Kafka replication architecture.",
            "category": "Software Engineering",
            "complexity": "medium",
        },
    )
    assert task_resp.status_code == 201
    task_id = task_resp.json()["id"]
    client.post("/api/auth/logout", headers={"X-CSRF-Token": csrf_a})

    # Register User B -> must NOT see or touch User A's task
    reg_b = client.post(
        "/api/auth/register",
        json={
            "full_name": "User Beta",
            "email": "beta@example.com",
            "password": "BetaPass123",
            "confirm_password": "BetaPass123",
        },
    )
    csrf_b = reg_b.json()["csrf_token"]
    assert client.get("/api/tasks").json() == []
    assert client.get(f"/api/tasks/{task_id}").status_code == 404
    assert client.delete(f"/api/tasks/{task_id}", headers={"X-CSRF-Token": csrf_b}).status_code == 404


def test_forgot_and_reset_password_truthful_smtp_and_single_use(auth_client, monkeypatch):
    client, session_factory = auth_client

    client.post(
        "/api/auth/register",
        json={
            "full_name": "Linus Torvalds",
            "email": "linus@example.com",
            "password": "KernelPass99",
            "confirm_password": "KernelPass99",
        },
    )
    client.post("/api/auth/logout", headers={"X-CSRF-Token": client.cookies.get("warroom_csrf")})

    # Without SMTP configured, endpoint MUST fail honestly with 503 (never fake success!)
    monkeypatch.delenv("SMTP_HOST", raising=False)
    monkeypatch.delenv("SMTP_FROM_EMAIL", raising=False)
    get_settings.cache_clear()
    unconf = client.post("/api/auth/forgot-password", json={"email": "linus@example.com"})
    assert unconf.status_code == 503

    # Configure SMTP and capture sent reset link via mock SMTP
    sent_messages = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=15):
            self.host = host
            self.port = port

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def starttls(self):
            return None

        def login(self, _u, _p):
            return None

        def send_message(self, msg):
            sent_messages.append(msg.get_body(preferencelist=("plain",)).get_content())

    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_FROM_EMAIL", "no-reply@warroom.ai")
    get_settings.cache_clear()
    monkeypatch.setattr("app.core.security.smtplib.SMTP", FakeSMTP)

    forgot_resp = client.post("/api/auth/forgot-password", json={"email": "linus@example.com"})
    assert forgot_resp.status_code == 200
    assert len(sent_messages) == 1
    match = re.search(r"token=([A-Za-z0-9_\-]+)", sent_messages[0])
    assert match is not None
    raw_token = match.group(1)

    # Reset password works cleanly once
    reset_resp = client.post(
        "/api/auth/reset-password",
        json={
            "token": raw_token,
            "password": "NewKernelPass2026",
            "confirm_password": "NewKernelPass2026",
        },
    )
    assert reset_resp.status_code == 200

    # Reusing the same token must fail (single-use enforcement)
    reuse_resp = client.post(
        "/api/auth/reset-password",
        json={
            "token": raw_token,
            "password": "AnotherPass2026",
            "confirm_password": "AnotherPass2026",
        },
    )
    assert reuse_resp.status_code == 400

    # Expired token fails cleanly
    with session_factory() as db:
        u = db.query(User).filter(User.email == "linus@example.com").one()
        db.add(
            PasswordResetToken(
                id="expired-id",
                user_id=u.id,
                token_hash=hash_reset_token("expired-raw-token-value-1234"),
                expires_at=utcnow() - timedelta(minutes=5),
            )
        )
        db.commit()
    exp_resp = client.post(
        "/api/auth/reset-password",
        json={
            "token": "expired-raw-token-value-1234",
            "password": "ExpiredTry999",
            "confirm_password": "ExpiredTry999",
        },
    )
    assert exp_resp.status_code == 400

    # Logging in with new password succeeds
    login_new = client.post(
        "/api/auth/login",
        json={"email": "linus@example.com", "password": "NewKernelPass2026", "remember_me": False},
    )
    assert login_new.status_code == 200


def test_login_rate_limiting(auth_client):
    client, _ = auth_client
    for i in range(15):
        resp = client.post(
            "/api/auth/login",
            json={"email": "nobody@example.com", "password": f"Attempt{i}Pass", "remember_me": False},
        )
        assert resp.status_code == 401

    limited = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "Attempt99Pass", "remember_me": False},
    )
    assert limited.status_code == 429
