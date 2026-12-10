"""Focused regression tests for ManagerDecomposition validation, pre-validation repair, and retries."""

from __future__ import annotations

import json
from datetime import datetime, timezone

import pytest
from langchain_core.messages import AIMessage

from app.agents.llm import AgentExecutionError, invoke_structured_agent
from app.agents.manager import derive_deterministic_title, run_manager_decompose
from app.models import AgentExecution, Task
from app.orchestration.graph import run_warroom_workflow
from app.schemas import CriticEvaluation, ManagerDecomposition
from tests.conftest import (
    make_sample_developer,
    make_sample_final_report,
    make_sample_plan,
    make_sample_research,
)


def _valid_decomp_dict() -> dict:
    return {
        "task_title": "Automated Expense Approval Workflow",
        "problem_summary": "Build an auditable multi-stage expense approval service.",
        "detected_category": "Software Engineering",
        "estimated_complexity": "medium",
        "key_objectives": ["Role-based approvals", "Audit trail"],
        "subtasks": [
            {
                "id": "ST-1",
                "assigned_agent": "Researcher",
                "objective": "Identify compliance rules",
                "deliverable": "ResearchFindings",
            }
        ],
        "success_criteria": ["Immutable approval log"],
    }


class ManagerSequenceLLM:
    """Deterministic mock LLM returning scripted outputs and recording prompts."""

    def __init__(self, responses):
        self._responses = list(responses)
        self.calls = 0
        self.system_prompts: list[str] = []
        self.user_prompts: list[str] = []
        self._schema = None

    def with_structured_output(self, schema_cls, include_raw: bool = True):
        self._schema = (schema_cls, include_raw)
        return self

    async def ainvoke(self, messages):
        self.calls += 1
        self.system_prompts.append(str(messages[0].content))
        self.user_prompts.append(str(messages[-1].content))
        idx = min(self.calls - 1, len(self._responses) - 1)
        item = self._responses[idx]
        return item(messages, self._schema) if callable(item) else item


class RawFallbackOnlyLLM:
    """Mock LLM without with_structured_output to test normal fallback JSON parsing."""

    def __init__(self, text_response: str):
        self.text_response = text_response
        self.calls = 0

    async def ainvoke(self, _messages):
        self.calls += 1
        return AIMessage(
            content=self.text_response,
            usage_metadata={"input_tokens": 90, "output_tokens": 45, "total_tokens": 135},
        )


@pytest.mark.asyncio
async def test_valid_manager_output_and_prompt_requirements():
    payload = _valid_decomp_dict()
    llm = ManagerSequenceLLM(
        [
            {
                "parsed": ManagerDecomposition(**payload),
                "raw": AIMessage(content=json.dumps(payload)),
                "parsing_error": None,
            }
        ]
    )

    result, _ = await run_manager_decompose(
        problem="Build an automated expense approval workflow with audit logs.",
        category="Software Engineering",
        complexity="medium",
        llm_factory=lambda: llm,
    )

    assert isinstance(result, ManagerDecomposition)
    assert result.task_title == "Automated Expense Approval Workflow"
    assert llm.calls == 1
    assert "task_title" in llm.system_prompts[0]
    assert "estimated_complexity" in llm.system_prompts[0]
    assert "task_title" in llm.user_prompts[0]


@pytest.mark.asyncio
async def test_missing_task_title_repaired_before_validation_across_all_dict_paths():
    missing_title = _valid_decomp_dict()
    del missing_title["task_title"]
    problem = "Design a multi-tenant inventory service with barcode scanning and low-stock alerts."
    expected_title = derive_deterministic_title(problem)

    # 1. response["parsed"] is a dict missing task_title -> repaired on attempt 1 without mutating original dict
    original_dict = dict(missing_title)
    llm_parsed = ManagerSequenceLLM(
        [
            {
                "parsed": original_dict,
                "raw": AIMessage(content=json.dumps(original_dict)),
                "parsing_error": None,
            }
        ]
    )
    res1, _ = await run_manager_decompose(
        problem=problem,
        category="Software Engineering",
        complexity="high",
        llm_factory=lambda: llm_parsed,
    )
    assert llm_parsed.calls == 1
    assert res1.task_title == expected_title
    assert "task_title" not in original_dict  # Copy passed to repair callback

    # 2. JSON dict extracted from raw_text when parsed is None
    llm_raw_text = ManagerSequenceLLM(
        [
            {
                "parsed": None,
                "raw": AIMessage(content=json.dumps(missing_title)),
                "parsing_error": None,
            }
        ]
    )
    res2, _ = await run_manager_decompose(
        problem=problem,
        category="Software Engineering",
        complexity="high",
        llm_factory=lambda: llm_raw_text,
    )
    assert llm_raw_text.calls == 1
    assert res2.task_title == expected_title

    # 3. Direct dict response from with_structured_output
    llm_direct_dict = ManagerSequenceLLM([dict(missing_title)])
    res3, _ = await run_manager_decompose(
        problem=problem,
        category="Software Engineering",
        complexity="high",
        supplied_title="Inventory Platform",
        llm_factory=lambda: llm_direct_dict,
    )
    assert llm_direct_dict.calls == 1
    assert res3.task_title == "Inventory Platform"

    # 4. Normal LLM fallback path (no with_structured_output)
    llm_fallback = RawFallbackOnlyLLM(json.dumps(missing_title))
    res4, usage4 = await run_manager_decompose(
        problem=problem,
        category="Software Engineering",
        complexity="high",
        llm_factory=lambda: llm_fallback,
    )
    assert llm_fallback.calls == 1
    assert res4.task_title == expected_title
    assert usage4["total_tokens"] == 135


@pytest.mark.asyncio
async def test_invalid_dict_still_fails_validation_when_repair_returns_none():
    missing_title = _valid_decomp_dict()
    del missing_title["task_title"]

    llm = ManagerSequenceLLM(
        [
            {"parsed": dict(missing_title), "raw": AIMessage(content=json.dumps(missing_title)), "parsing_error": None},
            {"parsed": dict(missing_title), "raw": AIMessage(content=json.dumps(missing_title)), "parsing_error": None},
            {"parsed": dict(missing_title), "raw": AIMessage(content=json.dumps(missing_title)), "parsing_error": None},
        ]
    )

    repair_calls = {"count": 0}

    def noop_repair(_raw: dict) -> None:
        repair_calls["count"] += 1
        return None

    with pytest.raises(AgentExecutionError) as exc_info:
        await invoke_structured_agent(
            agent_name="Manager",
            system_prompt="Decompose",
            user_prompt="Analyze problem",
            schema_cls=ManagerDecomposition,
            llm_factory=lambda: llm,
            fallback_repair=noop_repair,
        )

    assert llm.calls == 3
    assert repair_calls["count"] >= 3
    assert "task_title" in str(exc_info.value)


@pytest.mark.asyncio
async def test_missing_other_required_fields_triggers_retry_recovery():
    missing_summary = _valid_decomp_dict()
    del missing_summary["problem_summary"]
    valid = _valid_decomp_dict()

    llm = ManagerSequenceLLM(
        [
            {"parsed": missing_summary, "raw": AIMessage(content=json.dumps(missing_summary)), "parsing_error": None},
            {"parsed": valid, "raw": AIMessage(content=json.dumps(valid)), "parsing_error": None},
        ]
    )

    result, _ = await run_manager_decompose(
        problem="Build an automated expense approval workflow with audit logs.",
        category="Software Engineering",
        complexity="medium",
        llm_factory=lambda: llm,
    )

    assert result.problem_summary == valid["problem_summary"]
    assert llm.calls == 2
    assert "problem_summary" in llm.user_prompts[1]


@pytest.mark.asyncio
async def test_retry_exhaustion_on_missing_substantive_fields_preserves_task(temp_db_session_factory):
    task_id = "task-mgr-exhaust"
    original_prompt = "Design a fault-tolerant telemetry collector for IoT edge devices."
    with temp_db_session_factory() as db:
        db.add(
            Task(
                id=task_id,
                title="Untitled Warroom Task",
                original_prompt=original_prompt,
                category="Software Engineering",
                complexity="high",
                status="pending",
                created_at=datetime.now(timezone.utc),
            )
        )
        db.commit()

    broken = {"task_title": "Telemetry Collector"}  # Missing problem_summary, detected_category, estimated_complexity
    llm = ManagerSequenceLLM(
        [
            {"parsed": dict(broken), "raw": AIMessage(content=json.dumps(broken)), "parsing_error": None},
            {"parsed": dict(broken), "raw": AIMessage(content=json.dumps(broken)), "parsing_error": None},
            {"parsed": dict(broken), "raw": AIMessage(content=json.dumps(broken)), "parsing_error": None},
        ]
    )

    with pytest.raises(AgentExecutionError) as exc_info:
        await run_warroom_workflow(
            task_id=task_id,
            session_factory=temp_db_session_factory,
            llm_factory=lambda: llm,
        )

    assert llm.calls == 3  # Strictly capped at initial + 2 retries
    assert "problem_summary" in str(exc_info.value)

    with temp_db_session_factory() as db:
        task = db.get(Task, task_id)
        assert task is not None
        assert task.original_prompt == original_prompt
        failed_exec = db.query(AgentExecution).filter_by(task_id=task_id, agent_name="Manager").first()
        assert failed_exec is not None
        assert failed_exec.status == "failed"
        assert "problem_summary" in (failed_exec.error_message or "")


@pytest.mark.asyncio
async def test_successful_workflow_execution_after_manager_prevalidation_title_repair(temp_db_session_factory):
    task_id = "task-mgr-recover-e2e"
    prompt = "Design a secure student portal with RBAC and grade analytics."
    with temp_db_session_factory() as db:
        db.add(
            Task(
                id=task_id,
                title="Untitled Warroom Task",
                original_prompt=prompt,
                category="Software Engineering",
                complexity="auto",
                status="pending",
                created_at=datetime.now(timezone.utc),
            )
        )
        db.commit()

    missing_title = _valid_decomp_dict()
    del missing_title["task_title"]
    missing_title["estimated_complexity"] = "high"

    mgr_attempts = {"count": 0}

    class WorkflowRecoveryLLM:
        def with_structured_output(self, schema_cls, include_raw: bool = True):
            self._schema = (schema_cls, include_raw)
            return self

        async def ainvoke(self, _messages):
            schema_cls, include_raw = self._schema
            name = schema_cls.__name__
            if name == "ManagerDecomposition":
                mgr_attempts["count"] += 1
                return {
                    "parsed": dict(missing_title),
                    "raw": AIMessage(content=json.dumps(missing_title)),
                    "parsing_error": None,
                }
            if name == "ResearchFindings":
                res = make_sample_research()
            elif name == "PlannerStrategy":
                res = make_sample_plan()
            elif name == "DeveloperSolution":
                res = make_sample_developer(revised=False)
            elif name == "CriticEvaluation":
                res = CriticEvaluation(approved=True, score=94, issues=[], suggestions=[], summary="Approved.")
            elif name == "FinalConsolidatedReport":
                res = make_sample_final_report(approved=True)
            else:
                raise AssertionError(name)

            raw_msg = AIMessage(content=res.model_dump_json())
            return {"parsed": res, "raw": raw_msg, "parsing_error": None} if include_raw else res

    state = await run_warroom_workflow(
        task_id=task_id,
        session_factory=temp_db_session_factory,
        llm_factory=lambda: WorkflowRecoveryLLM(),
    )

    expected_title = derive_deterministic_title(prompt)
    assert mgr_attempts["count"] == 1  # Repaired deterministically on first attempt before validation
    assert state["execution_status"] == "completed"
    assert state["manager_analysis"]["task_title"] == expected_title

    with temp_db_session_factory() as db:
        task = db.get(Task, task_id)
        assert task.status == "completed"
        assert task.title == expected_title
        assert task.complexity == "high"
        assert task.approved is True
