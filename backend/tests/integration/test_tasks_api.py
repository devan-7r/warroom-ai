"""FastAPI endpoint, error handling, cancellation, and persistence tests."""

from __future__ import annotations

import asyncio
import os
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app.database import get_db
from app.main import app
from app.models import Task, User
from app.services import task_service as tasks_service
from app.schemas import CriticEvaluation
from app.core.dependencies import get_current_user
from tests.conftest import (
    ScriptedFakeLLM,
    make_sample_developer,
    make_sample_final_report,
    make_sample_manager_decomp,
    make_sample_plan,
    make_sample_research,
)


@pytest.fixture()
def api_client(temp_db_session_factory, monkeypatch):
    def override_get_db():
        db = temp_db_session_factory()
        try:
            yield db
        finally:
            db.close()

    with temp_db_session_factory() as db:
        test_user = User(
            id="test-user-api",
            full_name="Test Operator",
            email="api-test@warroom.test",
            auth_provider="email",
        )
        db.add(test_user)
        db.commit()
        db.refresh(test_user)

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = lambda: test_user
    monkeypatch.setattr(tasks_service, "SessionLocal", temp_db_session_factory)

    def handler(_sys, _user, schema_cls):
        name = schema_cls.__name__
        if name == "ManagerDecomposition":
            return make_sample_manager_decomp()
        if name == "ResearchFindings":
            return make_sample_research()
        if name == "PlannerStrategy":
            return make_sample_plan()
        if name == "DeveloperSolution":
            return make_sample_developer(revised=False)
        if name == "CriticEvaluation":
            return CriticEvaluation(
                approved=True, score=90, issues=[], suggestions=[], summary="Solid solution."
            )
        if name == "FinalConsolidatedReport":
            return make_sample_final_report(approved=True)
        raise AssertionError(name)

    orig_start = tasks_service.task_runner.start_task

    def patched_start(task_id: str, **kwargs):
        kwargs["session_factory"] = temp_db_session_factory
        kwargs["llm_factory"] = lambda: ScriptedFakeLLM(handler)
        return orig_start(task_id, **kwargs)

    monkeypatch.setattr(tasks_service.task_runner, "start_task", patched_start)

    with TestClient(app) as client:
        yield client, temp_db_session_factory

    app.dependency_overrides.clear()


def test_health_endpoint(api_client):
    client, _ = api_client
    root_health = client.get("/health")
    assert root_health.status_code == 200
    assert root_health.json()["status"] == "ok"

    resp = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:5173"
    data = resp.json()
    assert data["status"] == "healthy"
    assert data["database"] == "connected"
    assert "gemini_model" in data


def test_create_task_validation_error(api_client):
    client, _ = api_client
    resp = client.post("/api/tasks", json={"prompt": "short", "category": "Software Engineering"})
    assert resp.status_code == 422


def test_task_lifecycle_and_persistence(api_client):
    client, _ = api_client
    create_resp = client.post(
        "/api/tasks",
        json={
            "prompt": "Design a complete student management system with auth, database, APIs and admin dashboard.",
            "category": "Software Engineering",
            "complexity": "high",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    task_id = created["id"]

    # Wait briefly for background asyncio task with fake LLM to finish
    import time

    for _ in range(40):
        status_resp = client.get(f"/api/tasks/{task_id}/status")
        assert status_resp.status_code == 200
        if status_resp.json()["status"] in {"completed", "completed_with_warnings", "failed"}:
            break
        time.sleep(0.05)

    final_status = client.get(f"/api/tasks/{task_id}/status").json()
    assert final_status["status"] == "completed"
    assert final_status["approved"] is True
    assert set(final_status["agents"].keys()) == {"Manager", "Researcher", "Planner", "Developer", "Critic"}

    result_resp = client.get(f"/api/tasks/{task_id}/result")
    assert result_resp.status_code == 200
    result_data = result_resp.json()
    assert result_data["final_result"]["title"] == "Student Management System Architecture"
    assert result_data["research_output"] is not None
    assert result_data["planning_output"] is not None
    assert result_data["developer_output"] is not None

    logs_resp = client.get(f"/api/tasks/{task_id}/logs")
    assert logs_resp.status_code == 200
    assert len(logs_resp.json()) >= 10

    history_resp = client.get("/api/tasks", params={"search": "Student"})
    assert history_resp.status_code == 200
    assert any(item["id"] == task_id for item in history_resp.json())


def test_not_found_and_cancel_endpoints(api_client):
    client, session_factory = api_client
    assert client.get("/api/tasks/non-existent-id").status_code == 404
    assert client.get("/api/tasks/non-existent-id/result").status_code == 404
    assert client.post("/api/tasks/non-existent-id/cancel").status_code == 404

    with session_factory() as db:
        db.add(
            Task(
                id="manual-running-task",
                user_id="test-user-api",
                title="Manual running task",
                original_prompt="Test cancellation endpoint behavior on running task.",
                category="Research",
                complexity="low",
                status="running",
                created_at=datetime.now(timezone.utc),
            )
        )
        db.commit()

    cancel_resp = client.post("/api/tasks/manual-running-task/cancel")
    assert cancel_resp.status_code == 200
    assert client.get("/api/tasks/manual-running-task/status").json()["status"] == "cancelled"


@pytest.mark.skipif(
    not os.environ.get("GOOGLE_API_KEY") or os.environ.get("RUN_LIVE_GEMINI_TESTS") != "1",
    reason="Optional live Gemini test requires GOOGLE_API_KEY and RUN_LIVE_GEMINI_TESTS=1",
)
@pytest.mark.asyncio
async def test_optional_live_gemini_integration():
    from app.agents.manager import run_manager_decompose

    decomp, _ = await run_manager_decompose(
        problem="Design a lightweight URL shortener service with analytics.",
        category="Software Engineering",
        complexity="low",
    )
    assert decomp.task_title
    assert len(decomp.subtasks) >= 3
