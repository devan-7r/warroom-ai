"""Comprehensive tests for Manager finalization JSON recovery, truncation handling, and partial completion."""

from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage

from app.agents.llm import AgentExecutionError, invoke_structured_agent
from app.database import get_db
from app.main import app
from app.models import AgentExecution, AgentLog, Task, User
from app.orchestration.graph import run_finalization_only, run_warroom_workflow
from app.services import task_service as tasks_service
from app.schemas import CriticEvaluation, FinalConsolidatedReport
from app.core.dependencies import get_current_user
from tests.conftest import (
    ScriptedFakeLLM,
    make_sample_developer,
    make_sample_final_report,
    make_sample_manager_decomp,
    make_sample_plan,
    make_sample_research,
)


def _valid_final_report_dict() -> dict:
    return {
        "title": "Distributed Order Service",
        "executive_summary": "Resilient event-driven architecture with idempotent checkout.",
        "problem_analysis": "High concurrency checkout requires strict idempotency.",
        "proposed_solution": "FastAPI + PostgreSQL outbox + Redis lock.",
        "architecture": "API Gateway -> Order Service -> Outbox Worker",
        "implementation_details": "See orders.py and schema.sql artifacts.",
        "critic_evaluation": "Approved with score 94/100.",
        "revision_history_summary": "0 revisions required.",
        "final_score": 94,
        "approval_status": "approved",
        "remaining_recommendations": ["Add synthetic canary alerts"],
        "consolidated_markdown": "## Summary\nComplete architecture ready.",
        "key_decisions": ["Transactional outbox"],
        "agent_contributions": {
            "Manager": "Orchestrated and consolidated.",
            "Researcher": "Mapped consistency constraints.",
            "Planner": "Sequenced rollout phases.",
            "Developer": "Authored schema and APIs.",
            "Critic": "Verified idempotency & security.",
        },
        "quality_verdict": "Approved",
        "warnings": [],
    }


class SequenceFakeLLM:
    """Fake LLM returning a scripted sequence of responses or exceptions across calls."""

    def __init__(self, responses):
        self._responses = list(responses)
        self.calls = 0
        self.prompts: list[str] = []
        self._schema = None

    def with_structured_output(self, schema_cls, include_raw: bool = True):
        self._schema = (schema_cls, include_raw)
        return self

    async def ainvoke(self, messages):
        self.calls += 1
        self.prompts.append(str(messages[-1].content))
        idx = min(self.calls - 1, len(self._responses) - 1)
        item = self._responses[idx]
        if isinstance(item, BaseException):
            raise item
        if callable(item):
            return item(messages, self._schema)
        return item


# 1. Valid JSON response
@pytest.mark.asyncio
async def test_1_valid_json_response():
    payload = _valid_final_report_dict()
    llm = SequenceFakeLLM([AIMessage(content=json.dumps(payload))])

    report, _ = await invoke_structured_agent(
        agent_name="Manager",
        system_prompt="Consolidate",
        user_prompt="Synthesize",
        schema_cls=FinalConsolidatedReport,
        llm_factory=lambda: llm,
    )
    assert isinstance(report, FinalConsolidatedReport)
    assert report.title == "Distributed Order Service"
    assert report.final_score == 94
    assert report.approval_status == "approved"
    assert llm.calls == 1


# 2. Truncated JSON response (EOF while parsing)
@pytest.mark.asyncio
async def test_2_truncated_json_detected_and_not_blindly_patched():
    truncated = '{"title": "Broken", "executive_summary": "Half-cut'
    llm = SequenceFakeLLM(
        [
            AIMessage(content=truncated),
            AIMessage(content=truncated),
            AIMessage(content=truncated),
        ]
    )
    with pytest.raises(AgentExecutionError) as exc_info:
        await invoke_structured_agent(
            agent_name="Manager",
            system_prompt="Consolidate",
            user_prompt="Synthesize",
            schema_cls=FinalConsolidatedReport,
            llm_factory=lambda: llm,
        )
    assert "truncated" in str(exc_info.value).lower()
    # Must NOT have invented a valid report
    assert llm.calls == 3


# 3. Missing required fields
@pytest.mark.asyncio
async def test_3_missing_required_fields_rejected_and_retried():
    missing_exec_summary = json.dumps({"title": "Only Title"})
    valid = json.dumps(_valid_final_report_dict())
    llm = SequenceFakeLLM(
        [
            AIMessage(content=missing_exec_summary),
            AIMessage(content=valid),
        ]
    )
    report, _ = await invoke_structured_agent(
        agent_name="Manager",
        system_prompt="Consolidate",
        user_prompt="Synthesize",
        schema_cls=FinalConsolidatedReport,
        llm_factory=lambda: llm,
    )
    assert report.title == "Distributed Order Service"
    assert llm.calls == 2
    assert "RECOVERY INSTRUCTION" in llm.prompts[1]


# 4. Invalid nested objects
@pytest.mark.asyncio
async def test_4_invalid_nested_objects_detected_and_recovered():
    bad_nested = _valid_final_report_dict()
    bad_nested["agent_contributions"] = ["not-a-dict"]  # Must be dict[str, str]
    bad_nested["remaining_recommendations"] = "should-be-list"
    valid = _valid_final_report_dict()

    llm = SequenceFakeLLM(
        [
            AIMessage(content=json.dumps(bad_nested)),
            AIMessage(content=json.dumps(valid)),
        ]
    )
    report, _ = await invoke_structured_agent(
        agent_name="Manager",
        system_prompt="Consolidate",
        user_prompt="Synthesize",
        schema_cls=FinalConsolidatedReport,
        llm_factory=lambda: llm,
    )
    assert isinstance(report.agent_contributions, dict)
    assert llm.calls == 2


# 5. Gemini API timeout
@pytest.mark.asyncio
async def test_5_gemini_api_timeout_retries_and_fails_cleanly():
    llm = SequenceFakeLLM(
        [
            asyncio.TimeoutError(),
            asyncio.TimeoutError(),
            asyncio.TimeoutError(),
        ]
    )
    with pytest.raises(AgentExecutionError) as exc_info:
        await invoke_structured_agent(
            agent_name="Manager",
            system_prompt="Consolidate",
            user_prompt="Synthesize",
            schema_cls=FinalConsolidatedReport,
            llm_factory=lambda: llm,
        )
    assert "timed out" in str(exc_info.value).lower()
    assert llm.calls == 3


# 6. Output token limit exceeded (finish_reason=MAX_TOKENS)
@pytest.mark.asyncio
async def test_6_output_token_limit_exceeded_triggers_concise_recovery():
    max_token_msg = AIMessage(
        content='{"title": "Truncated"',
        response_metadata={"finish_reason": "MAX_TOKENS"},
    )
    valid_msg = AIMessage(content=json.dumps(_valid_final_report_dict()))

    llm = SequenceFakeLLM([max_token_msg, valid_msg])
    retries: list[tuple[int, int, str]] = []

    report, _ = await invoke_structured_agent(
        agent_name="Manager",
        system_prompt="Consolidate",
        user_prompt="Synthesize",
        schema_cls=FinalConsolidatedReport,
        llm_factory=lambda: llm,
        on_retry=lambda a, m, r: retries.append((a, m, r)),
    )
    assert report.title == "Distributed Order Service"
    assert len(retries) == 1
    assert "MAX_TOKENS" in retries[0][2]
    assert "TRUNCATED RESPONSE" in llm.prompts[1]


# 7. Successful retry after malformed JSON (via with_structured_output raw truncation -> recovery)
@pytest.mark.asyncio
async def test_7_successful_retry_after_malformed_structured_output():
    valid_obj = FinalConsolidatedReport(**_valid_final_report_dict())
    raw_bad = AIMessage(content='{"title": "Cut off mid string', response_metadata={"finish_reason": "STOP"})

    llm = SequenceFakeLLM(
        [
            {"parsed": None, "raw": raw_bad, "parsing_error": ValueError("EOF while parsing an object")},
            {"parsed": valid_obj, "raw": AIMessage(content=valid_obj.model_dump_json()), "parsing_error": None},
        ]
    )
    report, _ = await invoke_structured_agent(
        agent_name="Manager",
        system_prompt="Consolidate",
        user_prompt="Synthesize",
        schema_cls=FinalConsolidatedReport,
        llm_factory=lambda: llm,
    )
    assert report.title == "Distributed Order Service"
    assert llm.calls == 2


# 8. All retries exhausted -> preserves upstream outputs & marks partially_completed
# 9. Preservation of completed agent outputs + retry finalization without rerunning 5 agents
# 10. Final report successfully stored in database after retry
@pytest.mark.asyncio
async def test_8_9_10_exhausted_finalization_preserves_outputs_and_allows_retry_to_db(temp_db_session_factory):
    task_id = "task-partial-retry"
    with temp_db_session_factory() as db:
        db.add(
            Task(
                id=task_id,
                title="Untitled Warroom Task",
                original_prompt="Build a secure URL shortener with Redis rate limiting and analytics.",
                category="Software Engineering",
                complexity="medium",
                status="pending",
                created_at=datetime.now(timezone.utc),
            )
        )
        db.commit()

    agent_call_counts = {"ManagerDecomp": 0, "Researcher": 0, "Planner": 0, "Developer": 0, "Critic": 0, "Consolidate": 0}

    class FailingConsolidateLLM:
        def with_structured_output(self, schema_cls, include_raw: bool = True):
            self._schema = (schema_cls, include_raw)
            return self

        async def ainvoke(self, messages):
            schema_cls, include_raw = self._schema
            name = schema_cls.__name__
            if name == "ManagerDecomposition":
                agent_call_counts["ManagerDecomp"] += 1
                res = make_sample_manager_decomp()
            elif name == "ResearchFindings":
                agent_call_counts["Researcher"] += 1
                res = make_sample_research()
            elif name == "PlannerStrategy":
                agent_call_counts["Planner"] += 1
                res = make_sample_plan()
            elif name == "DeveloperSolution":
                agent_call_counts["Developer"] += 1
                res = make_sample_developer(revised=False)
            elif name == "CriticEvaluation":
                agent_call_counts["Critic"] += 1
                res = CriticEvaluation(
                    approved=True, score=93, issues=[], suggestions=[], summary="Solid."
                )
            elif name == "FinalConsolidatedReport":
                agent_call_counts["Consolidate"] += 1
                raw_eof = AIMessage(content='{"title": "Truncated')
                return {"parsed": None, "raw": raw_eof, "parsing_error": ValueError("EOF while parsing an object")}
            else:
                raise AssertionError(name)

            raw_msg = AIMessage(content=res.model_dump_json(), usage_metadata={"input_tokens": 100, "output_tokens": 50, "total_tokens": 150})
            return {"parsed": res, "raw": raw_msg, "parsing_error": None} if include_raw else res

    state = await run_warroom_workflow(
        task_id=task_id,
        session_factory=temp_db_session_factory,
        llm_factory=lambda: FailingConsolidateLLM(),
    )

    # All retries exhausted (1 + 2 = 3 consolidate calls), status is partially_completed
    assert agent_call_counts["Consolidate"] == 3
    assert state["execution_status"] == "partially_completed"

    with temp_db_session_factory() as db:
        task = db.get(Task, task_id)
        assert task.status == "partially_completed"
        assert task.approved is True
        assert task.final_score == 93
        assert task.final_result is None
        assert "Manager finalization failed" in (task.error_message or "")

        # Verify all 5 upstream agent outputs are preserved in DB!
        completed_names = {
            e.agent_name for e in task.executions if e.status == "completed" and e.output_data is not None
        }
        assert completed_names == {"Manager", "Researcher", "Planner", "Developer", "Critic"}

        # Verify SSE retry & failure logs were emitted
        event_types = [l.event_type for l in db.query(AgentLog).filter_by(task_id=task_id).all()]
        assert "finalization_started" in event_types
        assert "finalization_retrying" in event_types
        assert "finalization_failed" in event_types

    # Now retry ONLY finalization with a healthy LLM and confirm upstream agents are NOT re-executed
    before_counts = dict(agent_call_counts)

    def healthy_consolidate_handler(_sys, _user, schema_cls):
        assert schema_cls.__name__ == "FinalConsolidatedReport"
        return make_sample_final_report(approved=True)

    retried_state = await run_finalization_only(
        task_id=task_id,
        session_factory=temp_db_session_factory,
        llm_factory=lambda: ScriptedFakeLLM(healthy_consolidate_handler),
    )

    assert retried_state["execution_status"] == "completed"
    # Upstream agent call counts remain identical!
    assert agent_call_counts["ManagerDecomp"] == before_counts["ManagerDecomp"]
    assert agent_call_counts["Researcher"] == before_counts["Researcher"]
    assert agent_call_counts["Planner"] == before_counts["Planner"]
    assert agent_call_counts["Developer"] == before_counts["Developer"]
    assert agent_call_counts["Critic"] == before_counts["Critic"]

    # 10. Final report stored cleanly in DB
    with temp_db_session_factory() as db:
        task = db.get(Task, task_id)
        assert task.status == "completed"
        assert task.approved is True
        assert task.final_score == 93
        assert task.final_result is not None
        assert task.final_result["title"] == "Student Management System Architecture"
        assert task.error_message is None


def test_retry_finalization_rest_endpoint(temp_db_session_factory, monkeypatch):
    def override_get_db():
        db = temp_db_session_factory()
        try:
            yield db
        finally:
            db.close()

    with temp_db_session_factory() as db:
        test_user = User(
            id="test-user-fin",
            full_name="Finalization Tester",
            email="fin-test@warroom.test",
            auth_provider="email",
        )
        db.add(test_user)
        db.commit()
        db.refresh(test_user)

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = lambda: test_user
    monkeypatch.setattr(tasks_service, "SessionLocal", temp_db_session_factory)

    task_id = "api-partial-1"
    with temp_db_session_factory() as db:
        db.add(
            Task(
                id=task_id,
                user_id="test-user-fin",
                title="Partial API Task",
                original_prompt="Test retry-finalization REST endpoint.",
                category="Software Engineering",
                complexity="medium",
                status="partially_completed",
                created_at=datetime.now(timezone.utc),
            )
        )
        for idx, agent in enumerate(["Manager", "Researcher", "Planner", "Developer", "Critic"]):
            db.add(
                AgentExecution(
                    id=f"ex-{idx}",
                    task_id=task_id,
                    agent_name=agent,
                    iteration=0,
                    status="completed",
                    output_data={"ok": True},
                    started_at=datetime.now(timezone.utc),
                    completed_at=datetime.now(timezone.utc),
                )
            )
        db.commit()

    called = {"retried": False}

    def fake_start_retry(tid: str, **_kwargs):
        called["retried"] = tid == task_id

    monkeypatch.setattr(tasks_service.task_runner, "start_finalization_retry", fake_start_retry)

    with TestClient(app) as client:
        resp = client.post(f"/api/tasks/{task_id}/retry-finalization")
        assert resp.status_code == 200
        assert resp.json()["status"] == "running"
        assert called["retried"] is True

    app.dependency_overrides.clear()
