"""Tests for POST /api/tasks/{task_id}/retry and DELETE /api/tasks/{task_id}."""

from __future__ import annotations

import time
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app.database import get_db
from app.main import app
from app.models import AgentExecution, AgentLog, CriticReview, Revision, Task, User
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
def retry_delete_client(temp_db_session_factory, monkeypatch):
    def override_get_db():
        db = temp_db_session_factory()
        try:
            yield db
        finally:
            db.close()

    with temp_db_session_factory() as db:
        test_user = User(
            id="test-user-retry",
            full_name="Retry Tester",
            email="retry-test@warroom.test",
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
                approved=True, score=94, issues=[], suggestions=[], summary="Clean retry run."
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


def _seed_task_with_children(session_factory, task_id: str, status: str) -> None:
    now = datetime.now(timezone.utc)
    with session_factory() as db:
        db.add(
            Task(
                id=task_id,
                user_id="test-user-retry",
                title="Custom Retry Title",
                original_prompt="Build a scalable telemetry ingestion pipeline with Kafka and Postgres.",
                category="Data Analysis",
                complexity="high",
                status=status,
                revision_count=1 if status != "running" else 0,
                final_score=90 if status == "completed" else None,
                approved=True if status == "completed" else None,
                error_message="Old execution error" if status == "failed" else None,
                created_at=now,
            )
        )
        db.add(
            AgentExecution(
                id=f"exec-{task_id}",
                task_id=task_id,
                agent_name="Manager",
                iteration=0,
                status="failed" if status == "failed" else "completed",
                error_message="Old error" if status == "failed" else None,
                started_at=now,
            )
        )
        db.add(
            AgentLog(
                event_id=f"evt-{task_id}",
                task_id=task_id,
                agent_name="System",
                event_type="task_failed" if status == "failed" else "final_result",
                status=status,
                message="Prior log entry",
                created_at=now,
            )
        )
        db.add(
            CriticReview(
                task_id=task_id,
                iteration=0,
                score=65,
                approved=False,
                issues=["Old issue"],
                suggestions=["Old suggestion"],
                summary="Old review",
                created_at=now,
            )
        )
        db.add(
            Revision(
                task_id=task_id,
                iteration=1,
                previous_output={"v": 1},
                feedback="Old feedback",
                created_at=now,
            )
        )
        db.commit()


def test_retry_failed_task_succeeds_preserves_config_and_emits_fresh_events(retry_delete_client):
    client, session_factory = retry_delete_client
    _seed_task_with_children(session_factory, "failed-task-1", "failed")

    resp = client.post("/api/tasks/failed-task-1/retry")
    assert resp.status_code == 200
    body = resp.json()
    assert body["id"] == "failed-task-1"
    assert body["status"] == "pending"
    assert body["original_prompt"] == "Build a scalable telemetry ingestion pipeline with Kafka and Postgres."
    assert body["category"] == "Data Analysis"
    assert body["complexity"] == "high"

    # Wait for background workflow to complete
    for _ in range(50):
        st = client.get("/api/tasks/failed-task-1/status").json()
        if st["status"] in {"completed", "completed_with_warnings", "failed"}:
            break
        time.sleep(0.05)

    final_st = client.get("/api/tasks/failed-task-1/status").json()
    assert final_st["status"] == "completed"
    assert final_st["approved"] is True
    assert final_st["final_score"] == 94
    assert final_st["error_message"] is None

    logs = client.get("/api/tasks/failed-task-1/logs").json()
    event_types = [entry["event_type"] for entry in logs]
    assert "task_retry_started" in event_types
    assert "final_result" in event_types
    assert all(entry["message"] != "Prior log entry" for entry in logs)


def test_retry_nonexistent_running_completed_and_duplicate_prevented(retry_delete_client, monkeypatch):
    client, session_factory = retry_delete_client

    assert client.post("/api/tasks/does-not-exist/retry").status_code == 404

    _seed_task_with_children(session_factory, "running-task-1", "running")
    assert client.post("/api/tasks/running-task-1/retry").status_code == 409

    _seed_task_with_children(session_factory, "completed-task-1", "completed")
    assert client.post("/api/tasks/completed-task-1/retry").status_code == 400

    # Duplicate retry prevention while launch slot is held
    _seed_task_with_children(session_factory, "failed-dup-1", "failed")
    monkeypatch.setattr(tasks_service.task_runner, "acquire_launch_slot", lambda _tid: False)
    dup_resp = client.post("/api/tasks/failed-dup-1/retry")
    assert dup_resp.status_code == 409


def test_delete_failed_and_completed_tasks_cleans_all_children(retry_delete_client):
    client, session_factory = retry_delete_client
    _seed_task_with_children(session_factory, "del-failed-1", "failed")
    _seed_task_with_children(session_factory, "del-completed-1", "completed")

    r1 = client.delete("/api/tasks/del-failed-1")
    assert r1.status_code == 200
    assert r1.json()["deleted"] is True

    r2 = client.delete("/api/tasks/del-completed-1")
    assert r2.status_code == 200
    assert r2.json()["deleted"] is True

    assert client.get("/api/tasks/del-failed-1").status_code == 404
    assert client.get("/api/tasks/del-completed-1").status_code == 404

    with session_factory() as db:
        for tid in ("del-failed-1", "del-completed-1"):
            assert db.query(Task).filter_by(id=tid).count() == 0
            assert db.query(AgentExecution).filter_by(task_id=tid).count() == 0
            assert db.query(AgentLog).filter_by(task_id=tid).count() == 0
            assert db.query(CriticReview).filter_by(task_id=tid).count() == 0
            assert db.query(Revision).filter_by(task_id=tid).count() == 0


def test_delete_nonexistent_and_active_task_blocked(retry_delete_client):
    client, session_factory = retry_delete_client

    assert client.delete("/api/tasks/unknown-task").status_code == 404

    _seed_task_with_children(session_factory, "active-task-1", "running")
    resp = client.delete("/api/tasks/active-task-1")
    assert resp.status_code == 409

    with session_factory() as db:
        assert db.get(Task, "active-task-1") is not None
