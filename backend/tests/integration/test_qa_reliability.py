"""Additional QA tests for SSE streaming, LLM JSON fallback/retries, and DB persistence across restarts."""

from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone

import pytest
from langchain_core.messages import AIMessage
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.agents.llm import AgentExecutionError, invoke_structured_agent
from app.database import Base
from app.models import Task
from app.schemas import CriticEvaluation
from app.utils.event_bus import event_bus, stream_task_events


class RawMarkdownJsonLLM:
    """Fake LLM that returns JSON wrapped in markdown fences without with_structured_output."""

    async def ainvoke(self, _messages):
        payload = {
            "approved": True,
            "score": 88,
            "issues": [],
            "suggestions": ["Document backup cadence"],
            "security_findings": [],
            "missing_requirements": [],
            "summary": "Valid fenced JSON fallback.",
        }
        return AIMessage(content=f"```json\n{json.dumps(payload)}\n```")


class AlwaysFailingLLM:
    """Fake LLM that always raises a connection error to test retry limit & safe error."""

    def __init__(self):
        self.calls = 0

    async def ainvoke(self, _messages):
        self.calls += 1
        raise RuntimeError("Simulated upstream failure with secret AIzaSyFakeKey123456")


@pytest.mark.asyncio
async def test_llm_json_fence_fallback():
    result, _ = await invoke_structured_agent(
        agent_name="Critic",
        system_prompt="Audit",
        user_prompt="Check",
        schema_cls=CriticEvaluation,
        llm_factory=lambda: RawMarkdownJsonLLM(),
    )
    assert result.approved is True
    assert result.score == 88


@pytest.mark.asyncio
async def test_llm_retry_exhaustion_and_secret_redaction(monkeypatch):
    from app import config

    monkeypatch.setenv("GOOGLE_API_KEY", "AIzaSyFakeKey123456")
    config.get_settings.cache_clear()
    fake = AlwaysFailingLLM()

    with pytest.raises(AgentExecutionError) as exc_info:
        await invoke_structured_agent(
            agent_name="Researcher",
            system_prompt="Research",
            user_prompt="Check",
            schema_cls=CriticEvaluation,
            llm_factory=lambda: fake,
        )

    assert "AIzaSyFakeKey123456" not in str(exc_info.value)
    assert "***REDACTED***" in str(exc_info.value)
    assert fake.calls == 3  # 1 initial + 2 retries
    config.get_settings.cache_clear()


@pytest.mark.asyncio
async def test_sse_stream_replays_history_and_closes_on_terminal(temp_db_session_factory):
    with temp_db_session_factory() as db:
        db.add(
            Task(
                id="sse-task-1",
                title="SSE Replay Test",
                original_prompt="Verify SSE replay from database logs.",
                category="Research",
                complexity="low",
                status="completed",
                created_at=datetime.now(timezone.utc),
            )
        )
        db.commit()
        await event_bus.emit(
            db,
            task_id="sse-task-1",
            agent_name="Manager",
            event_type="agent_started",
            status="running",
            message="Manager started",
        )
        await event_bus.emit(
            db,
            task_id="sse-task-1",
            agent_name="Manager",
            event_type="final_result",
            status="completed",
            message="Done",
        )

    frames = []
    async for frame in stream_task_events("sse-task-1", temp_db_session_factory):
        frames.append(frame)

    assert len(frames) == 2
    assert frames[0]["event"] == "agent_started"
    assert frames[1]["event"] == "final_result"


def test_sqlite_persistence_across_engine_restart(tmp_path):
    db_path = tmp_path / "persist_restart.db"
    url = f"sqlite:///{db_path}"

    eng1 = create_engine(url, connect_args={"check_same_thread": False}, future=True)
    Base.metadata.create_all(bind=eng1)
    Session1 = sessionmaker(bind=eng1, future=True)
    with Session1() as db:
        db.add(
            Task(
                id="persist-1",
                title="Persisted Report",
                original_prompt="Ensure tasks survive process restart.",
                category="Software Engineering",
                complexity="medium",
                status="completed",
                final_score=93,
                approved=True,
                final_result={"title": "Persisted Report", "consolidated_markdown": "# OK"},
                created_at=datetime.now(timezone.utc),
            )
        )
        db.commit()
    eng1.dispose()

    # Simulate fresh backend startup connecting to same SQLite file
    eng2 = create_engine(url, connect_args={"check_same_thread": False}, future=True)
    Session2 = sessionmaker(bind=eng2, future=True)
    with Session2() as db:
        reloaded = db.get(Task, "persist-1")
        assert reloaded is not None
        assert reloaded.title == "Persisted Report"
        assert reloaded.final_score == 93
        assert reloaded.final_result["consolidated_markdown"] == "# OK"
    eng2.dispose()


@pytest.mark.asyncio
async def test_verify_gemini_connectivity_handles_missing_key(monkeypatch):
    from app import config
    from app.agents import llm
    from app.agents.llm import verify_gemini_connectivity

    monkeypatch.setenv("GOOGLE_API_KEY", "")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("gemini_api_key", "")
    monkeypatch.setattr(config, "ENV_FILE_PATH", config.BACKEND_DIR / ".nonexistent.env")
    empty_settings = lambda: config.Settings(_env_file=None, GOOGLE_API_KEY="", GEMINI_API_KEY="")  # noqa: E731
    monkeypatch.setattr(config, "get_settings", empty_settings)
    monkeypatch.setattr(llm, "get_settings", empty_settings)
    res = await verify_gemini_connectivity()
    assert res["configured"] is False
    assert res["connected"] is False
    assert res["error_type"] == "missing_key"
