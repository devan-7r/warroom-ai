"""End-to-end LangGraph orchestration tests covering approval, rejection, and max-2-revision cap."""

from __future__ import annotations

from datetime import datetime, timezone

import pytest

from app.models import AgentExecution, AgentLog, CriticReview, Revision, Task
from app.orchestration.graph import run_warroom_workflow
from app.schemas import CriticEvaluation
from tests.conftest import (
    ScriptedFakeLLM,
    make_sample_developer,
    make_sample_final_report,
    make_sample_manager_decomp,
    make_sample_plan,
    make_sample_research,
)


def _create_task(session_factory, task_id: str) -> None:
    with session_factory() as db:
        db.add(
            Task(
                id=task_id,
                title="Untitled Warroom Task",
                original_prompt="Build a student management system with auth, DB, APIs, and admin UI.",
                category="Software Engineering",
                complexity="auto",
                status="pending",
                created_at=datetime.now(timezone.utc),
            )
        )
        db.commit()


@pytest.mark.asyncio
async def test_workflow_direct_approval(temp_db_session_factory):
    _create_task(temp_db_session_factory, "task-approve")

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
                approved=True,
                score=92,
                issues=[],
                suggestions=[],
                summary="Approved on first pass.",
            )
        if name == "FinalConsolidatedReport":
            return make_sample_final_report(approved=True)
        raise AssertionError(name)

    state = await run_warroom_workflow(
        task_id="task-approve",
        session_factory=temp_db_session_factory,
        llm_factory=lambda: ScriptedFakeLLM(handler),
    )

    assert state["execution_status"] == "completed"
    assert state["iteration_count"] == 0
    assert state["critic_output"]["approved"] is True

    with temp_db_session_factory() as db:
        task = db.get(Task, "task-approve")
        assert task.status == "completed"
        assert task.approved is True
        assert task.final_score == 92
        assert task.revision_count == 0
        assert len(db.query(CriticReview).filter_by(task_id="task-approve").all()) == 1
        assert len(db.query(Revision).filter_by(task_id="task-approve").all()) == 0
        assert len(db.query(AgentExecution).filter_by(task_id="task-approve").all()) == 6
        assert len(db.query(AgentLog).filter_by(task_id="task-approve").all()) > 0


@pytest.mark.asyncio
async def test_workflow_rejection_then_revision_approved(temp_db_session_factory):
    _create_task(temp_db_session_factory, "task-revise-ok")
    critic_calls = {"count": 0}
    dev_calls = {"count": 0}

    def handler(_sys, _user, schema_cls):
        name = schema_cls.__name__
        if name == "ManagerDecomposition":
            return make_sample_manager_decomp()
        if name == "ResearchFindings":
            return make_sample_research()
        if name == "PlannerStrategy":
            return make_sample_plan()
        if name == "DeveloperSolution":
            dev_calls["count"] += 1
            return make_sample_developer(revised=dev_calls["count"] > 1)
        if name == "CriticEvaluation":
            critic_calls["count"] += 1
            if critic_calls["count"] == 1:
                return CriticEvaluation(
                    approved=False,
                    score=62,
                    issues=["Missing input validation", "Missing Argon2 password hashing"],
                    suggestions=["Use Pydantic strict models", "Hash passwords with Argon2"],
                    summary="Needs security improvements.",
                )
            return CriticEvaluation(
                approved=True,
                score=89,
                issues=[],
                suggestions=[],
                summary="Revision addressed all security issues.",
            )
        if name == "FinalConsolidatedReport":
            return make_sample_final_report(approved=True)
        raise AssertionError(name)

    state = await run_warroom_workflow(
        task_id="task-revise-ok",
        session_factory=temp_db_session_factory,
        llm_factory=lambda: ScriptedFakeLLM(handler),
    )

    assert state["execution_status"] == "completed"
    assert state["iteration_count"] == 1
    assert dev_calls["count"] == 2
    assert critic_calls["count"] == 2

    with temp_db_session_factory() as db:
        task = db.get(Task, "task-revise-ok")
        assert task.status == "completed"
        assert task.approved is True
        assert task.revision_count == 1
        revisions = db.query(Revision).filter_by(task_id="task-revise-ok").all()
        assert len(revisions) == 1
        assert revisions[0].revised_output is not None
        assert "Argon2" in (revisions[0].changes_summary or "")


@pytest.mark.asyncio
async def test_workflow_respects_max_two_revisions_and_marks_warnings(temp_db_session_factory):
    _create_task(temp_db_session_factory, "task-max-rev")
    critic_calls = {"count": 0}
    dev_calls = {"count": 0}

    def handler(_sys, _user, schema_cls):
        name = schema_cls.__name__
        if name == "ManagerDecomposition":
            return make_sample_manager_decomp()
        if name == "ResearchFindings":
            return make_sample_research()
        if name == "PlannerStrategy":
            return make_sample_plan()
        if name == "DeveloperSolution":
            dev_calls["count"] += 1
            return make_sample_developer(revised=dev_calls["count"] > 1)
        if name == "CriticEvaluation":
            critic_calls["count"] += 1
            return CriticEvaluation(
                approved=False,
                score=68,
                issues=["Persistent scalability gap"],
                suggestions=["Add horizontal read replicas"],
                summary=f"Rejected on pass {critic_calls['count']}.",
            )
        if name == "FinalConsolidatedReport":
            return make_sample_final_report(approved=False)
        raise AssertionError(name)

    state = await run_warroom_workflow(
        task_id="task-max-rev",
        session_factory=temp_db_session_factory,
        llm_factory=lambda: ScriptedFakeLLM(handler),
    )

    # Initial pass + 2 revisions = 3 developer runs & 3 critic runs; never infinite!
    assert dev_calls["count"] == 3
    assert critic_calls["count"] == 3
    assert state["iteration_count"] == 2
    assert state["execution_status"] == "completed_with_warnings"

    with temp_db_session_factory() as db:
        task = db.get(Task, "task-max-rev")
        assert task.status == "completed_with_warnings"
        assert task.approved is False
        assert task.revision_count == 2
        assert len(db.query(CriticReview).filter_by(task_id="task-max-rev").all()) == 3
        assert len(db.query(Revision).filter_by(task_id="task-max-rev").all()) == 2
