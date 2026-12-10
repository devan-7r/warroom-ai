"""LangGraph StateGraph orchestrating the 5 specialized WARROOM AI agents."""

from __future__ import annotations

import asyncio
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Callable, Optional

from langgraph.graph import END, START, StateGraph
from sqlalchemy.orm import Session, sessionmaker

from app.agents.critic import run_critic
from app.agents.developer import run_developer
from app.agents.manager import run_manager_consolidate, run_manager_decompose
from app.agents.planner import run_planner
from app.agents.researcher import run_researcher
from app.config import get_settings
from app.models import AgentExecution, CriticReview, Revision, Task
from app.orchestration.state import WarroomState
from app.utils.event_bus import event_bus


def _accumulate_tokens(totals: dict[str, int], delta: dict[str, int]) -> dict[str, int]:
    merged = {
        "input_tokens": int(totals.get("input_tokens", 0)),
        "output_tokens": int(totals.get("output_tokens", 0)),
        "total_tokens": int(totals.get("total_tokens", 0)),
    }
    if delta:
        merged["input_tokens"] += int(delta.get("input_tokens", 0))
        merged["output_tokens"] += int(delta.get("output_tokens", 0))
        merged["total_tokens"] += int(delta.get("total_tokens", 0))
    return merged


def _build_initial_state(task: Task) -> WarroomState:
    return WarroomState(
        task_id=task.id,
        original_task=task.original_prompt,
        task_category=task.category,
        complexity=task.complexity,
        manager_analysis=None,
        research_output=None,
        planning_output=None,
        developer_output=None,
        critic_output=None,
        revision_feedback=None,
        iteration_count=0,
        execution_status="running",
        agent_logs=[],
        revision_history=[],
        final_result=None,
        error_details=None,
        token_totals={"input_tokens": 0, "output_tokens": 0, "total_tokens": 0},
    )


def _build_warroom_graph_and_nodes(
    *,
    session_factory: sessionmaker[Session],
    llm_factory: Optional[Callable[[], Any]] = None,
    cancel_check: Optional[Callable[[], bool]] = None,
    max_revisions: Optional[int] = None,
):
    """Build the StateGraph and return (builder, manager_consolidate_node)."""
    settings = get_settings()
    revision_limit = settings.MAX_REVISION_ATTEMPTS if max_revisions is None else max_revisions

    def _check_cancelled() -> None:
        if cancel_check and cancel_check():
            raise asyncio.CancelledError("Task execution cancelled by user.")

    async def _start_execution_record(
        *,
        task_id: str,
        agent_name: str,
        iteration: int,
        status: str,
        activity: str,
        input_data: dict[str, Any],
    ) -> tuple[str, float]:
        exec_id = str(uuid.uuid4())
        started_at = datetime.now(timezone.utc)
        start_perf = time.perf_counter()
        with session_factory() as db:
            row = AgentExecution(
                id=exec_id,
                task_id=task_id,
                agent_name=agent_name,
                iteration=iteration,
                status=status,
                current_activity=activity,
                input_data=input_data,
                started_at=started_at,
            )
            db.add(row)
            db.commit()
            await event_bus.emit(
                db,
                task_id=task_id,
                agent_name=agent_name,
                event_type="agent_started",
                status=status,
                message=activity,
                output={"iteration": iteration},
            )
        return exec_id, start_perf

    async def _complete_execution_record(
        *,
        exec_id: str,
        start_perf: float,
        task_id: str,
        agent_name: str,
        iteration: int,
        output_data: dict[str, Any],
        token_usage: dict[str, int],
        summary_message: str,
    ) -> None:
        elapsed = round(time.perf_counter() - start_perf, 3)
        completed_at = datetime.now(timezone.utc)
        with session_factory() as db:
            row = db.get(AgentExecution, exec_id)
            if row:
                row.status = "completed"
                row.current_activity = summary_message
                row.output_data = output_data
                row.completed_at = completed_at
                row.execution_time = elapsed
                row.token_usage = token_usage
                db.commit()

            await event_bus.emit(
                db,
                task_id=task_id,
                agent_name=agent_name,
                event_type="agent_output",
                status="completed",
                message=summary_message,
                output={"iteration": iteration, "execution_time": elapsed, "data": output_data},
            )
            await event_bus.emit(
                db,
                task_id=task_id,
                agent_name=agent_name,
                event_type="agent_completed",
                status="completed",
                message=f"{agent_name} completed in {elapsed:.2f}s",
                output={"iteration": iteration, "execution_time": elapsed},
            )

    async def _fail_execution_record(
        *,
        exec_id: str,
        start_perf: float,
        task_id: str,
        agent_name: str,
        error_msg: str,
    ) -> None:
        elapsed = round(time.perf_counter() - start_perf, 3)
        with session_factory() as db:
            row = db.get(AgentExecution, exec_id)
            if row:
                row.status = "failed"
                row.current_activity = f"Failed: {error_msg}"
                row.error_message = error_msg
                row.completed_at = datetime.now(timezone.utc)
                row.execution_time = elapsed
                db.commit()

    # ------------------------------------------------------------------
    # Graph Nodes
    # ------------------------------------------------------------------

    async def manager_decompose_node(state: WarroomState) -> dict[str, Any]:
        _check_cancelled()
        task_id = state["task_id"]
        exec_id, start_perf = await _start_execution_record(
            task_id=task_id,
            agent_name="Manager",
            iteration=0,
            status="running",
            activity="Analyzing problem, classifying complexity, and decomposing subtasks",
            input_data={
                "original_task": state["original_task"],
                "category": state["task_category"],
                "complexity": state["complexity"],
            },
        )
        try:
            with session_factory() as db:
                existing_task = db.get(Task, task_id)
                supplied_title = existing_task.title if existing_task else None

            result, usage = await run_manager_decompose(
                problem=state["original_task"],
                category=state["task_category"],
                complexity=state["complexity"],
                supplied_title=supplied_title,
                llm_factory=llm_factory,
                cancel_check=cancel_check,
            )
            output_dict = result.model_dump()

            with session_factory() as db:
                task = db.get(Task, task_id)
                if task and (not task.title or task.title == "Untitled Warroom Task"):
                    task.title = result.task_title[:255]
                if task and task.complexity == "auto":
                    task.complexity = result.estimated_complexity
                db.commit()

            await _complete_execution_record(
                exec_id=exec_id,
                start_perf=start_perf,
                task_id=task_id,
                agent_name="Manager",
                iteration=0,
                output_data=output_dict,
                token_usage=usage,
                summary_message=f"Manager decomposed task into {len(result.subtasks)} subtasks ({result.estimated_complexity} complexity)",
            )
            return {
                "manager_analysis": output_dict,
                "token_totals": _accumulate_tokens(state["token_totals"], usage),
                "agent_logs": state["agent_logs"]
                + [{"agent": "Manager", "phase": "decompose", "summary": result.problem_summary}],
            }
        except Exception as exc:
            await _fail_execution_record(
                exec_id=exec_id, start_perf=start_perf, task_id=task_id, agent_name="Manager", error_msg=str(exc)
            )
            raise

    async def researcher_node(state: WarroomState) -> dict[str, Any]:
        _check_cancelled()
        task_id = state["task_id"]
        manager_analysis = state["manager_analysis"] or {}
        exec_id, start_perf = await _start_execution_record(
            task_id=task_id,
            agent_name="Researcher",
            iteration=0,
            status="running",
            activity="Investigating requirements, verified facts vs assumptions, constraints, and risks",
            input_data={"manager_analysis": manager_analysis},
        )
        try:
            result, usage = await run_researcher(
                problem=state["original_task"],
                category=state["task_category"],
                manager_analysis=manager_analysis,
                llm_factory=llm_factory,
                cancel_check=cancel_check,
            )
            output_dict = result.model_dump()
            await _complete_execution_record(
                exec_id=exec_id,
                start_perf=start_perf,
                task_id=task_id,
                agent_name="Researcher",
                iteration=0,
                output_data=output_dict,
                token_usage=usage,
                summary_message=f"Researcher identified {len(result.requirements)} requirements, {len(result.assumptions)} assumptions, and {len(result.risks)} risks",
            )
            return {
                "research_output": output_dict,
                "token_totals": _accumulate_tokens(state["token_totals"], usage),
                "agent_logs": state["agent_logs"]
                + [{"agent": "Researcher", "phase": "research", "summary": result.domain_overview}],
            }
        except Exception as exc:
            await _fail_execution_record(
                exec_id=exec_id, start_perf=start_perf, task_id=task_id, agent_name="Researcher", error_msg=str(exc)
            )
            raise

    async def planner_node(state: WarroomState) -> dict[str, Any]:
        _check_cancelled()
        task_id = state["task_id"]
        manager_analysis = state["manager_analysis"] or {}
        research_output = state["research_output"] or {}
        exec_id, start_perf = await _start_execution_record(
            task_id=task_id,
            agent_name="Planner",
            iteration=0,
            status="running",
            activity="Synthesizing phased execution roadmap, dependencies, and completion criteria",
            input_data={"manager_analysis": manager_analysis, "research_output": research_output},
        )
        try:
            result, usage = await run_planner(
                problem=state["original_task"],
                category=state["task_category"],
                manager_analysis=manager_analysis,
                research_output=research_output,
                llm_factory=llm_factory,
                cancel_check=cancel_check,
            )
            output_dict = result.model_dump()
            await _complete_execution_record(
                exec_id=exec_id,
                start_perf=start_perf,
                task_id=task_id,
                agent_name="Planner",
                iteration=0,
                output_data=output_dict,
                token_usage=usage,
                summary_message=f"Planner produced {len(result.phases)}-phase implementation roadmap",
            )
            return {
                "planning_output": output_dict,
                "token_totals": _accumulate_tokens(state["token_totals"], usage),
                "agent_logs": state["agent_logs"]
                + [{"agent": "Planner", "phase": "plan", "summary": result.strategy_summary}],
            }
        except Exception as exc:
            await _fail_execution_record(
                exec_id=exec_id, start_perf=start_perf, task_id=task_id, agent_name="Planner", error_msg=str(exc)
            )
            raise

    async def developer_node(state: WarroomState) -> dict[str, Any]:
        _check_cancelled()
        task_id = state["task_id"]
        iteration = state["iteration_count"]
        is_revision = iteration > 0
        previous_solution = state["developer_output"] if is_revision else None
        critic_feedback = state["critic_output"] if is_revision else None

        activity = (
            f"Revising technical solution (revision {iteration}/{revision_limit}) to resolve Critic feedback"
            if is_revision
            else "Engineering architecture, schemas, API specs, and implementation artifacts"
        )
        status_label = "revising" if is_revision else "running"

        if is_revision:
            with session_factory() as db:
                await event_bus.emit(
                    db,
                    task_id=task_id,
                    agent_name="Developer",
                    event_type="revision_started",
                    status="revising",
                    message=activity,
                    output={"iteration": iteration, "feedback": state.get("revision_feedback", "")},
                )

        exec_id, start_perf = await _start_execution_record(
            task_id=task_id,
            agent_name="Developer",
            iteration=iteration,
            status=status_label,
            activity=activity,
            input_data={
                "iteration": iteration,
                "planning_output": state["planning_output"],
                "critic_feedback": critic_feedback,
            },
        )
        try:
            result, usage = await run_developer(
                problem=state["original_task"],
                category=state["task_category"],
                manager_analysis=state["manager_analysis"] or {},
                research_output=state["research_output"] or {},
                planning_output=state["planning_output"] or {},
                previous_solution=previous_solution,
                critic_feedback=critic_feedback,
                iteration=iteration,
                llm_factory=llm_factory,
                cancel_check=cancel_check,
            )
            output_dict = result.model_dump()

            updated_history = list(state["revision_history"])
            if is_revision:
                changes_summary = "; ".join(result.changes_addressed) or "Updated solution per Critic feedback"
                with session_factory() as db:
                    rev_row = (
                        db.query(Revision)
                        .filter(Revision.task_id == task_id, Revision.iteration == iteration)
                        .first()
                    )
                    if rev_row:
                        rev_row.revised_output = output_dict
                        rev_row.changes_summary = changes_summary
                        db.commit()
                if updated_history:
                    updated_history[-1] = {
                        **updated_history[-1],
                        "revised_output": output_dict,
                        "changes_summary": changes_summary,
                    }

            await _complete_execution_record(
                exec_id=exec_id,
                start_perf=start_perf,
                task_id=task_id,
                agent_name="Developer",
                iteration=iteration,
                output_data=output_dict,
                token_usage=usage,
                summary_message=(
                    f"Developer completed revision {iteration} addressing {len(result.changes_addressed)} items"
                    if is_revision
                    else f"Developer produced solution with {len(result.code_artifacts)} code artifacts and {len(result.api_specifications)} API specs"
                ),
            )
            return {
                "developer_output": output_dict,
                "revision_history": updated_history,
                "token_totals": _accumulate_tokens(state["token_totals"], usage),
                "agent_logs": state["agent_logs"]
                + [{"agent": "Developer", "phase": f"build_iter_{iteration}", "summary": result.solution_overview}],
            }
        except Exception as exc:
            await _fail_execution_record(
                exec_id=exec_id, start_perf=start_perf, task_id=task_id, agent_name="Developer", error_msg=str(exc)
            )
            raise

    async def critic_node(state: WarroomState) -> dict[str, Any]:
        _check_cancelled()
        task_id = state["task_id"]
        iteration = state["iteration_count"]
        exec_id, start_perf = await _start_execution_record(
            task_id=task_id,
            agent_name="Critic",
            iteration=iteration,
            status="reviewing",
            activity=f"Independently auditing solution quality, completeness, and security (pass {iteration + 1})",
            input_data={
                "iteration": iteration,
                "developer_output": state["developer_output"],
            },
        )
        try:
            result, usage = await run_critic(
                problem=state["original_task"],
                category=state["task_category"],
                manager_analysis=state["manager_analysis"] or {},
                research_output=state["research_output"] or {},
                planning_output=state["planning_output"] or {},
                developer_output=state["developer_output"] or {},
                iteration=iteration,
                previous_critic_feedback=state["critic_output"] if iteration > 0 else None,
                llm_factory=llm_factory,
                cancel_check=cancel_check,
            )
            output_dict = result.model_dump()

            with session_factory() as db:
                review_row = CriticReview(
                    task_id=task_id,
                    iteration=iteration,
                    score=result.score,
                    approved=result.approved,
                    issues=result.issues,
                    suggestions=result.suggestions,
                    summary=result.summary,
                )
                db.add(review_row)
                task = db.get(Task, task_id)
                if task:
                    task.final_score = result.score
                    task.approved = result.approved
                db.commit()

                await event_bus.emit(
                    db,
                    task_id=task_id,
                    agent_name="Critic",
                    event_type="critic_approved" if result.approved else "critic_rejected",
                    status="completed" if result.approved else "reviewing",
                    message=(
                        f"Critic APPROVED solution with score {result.score}/100"
                        if result.approved
                        else f"Critic REJECTED solution (score {result.score}/100): {len(result.issues)} issues found"
                    ),
                    output={"iteration": iteration, "evaluation": output_dict},
                )

            await _complete_execution_record(
                exec_id=exec_id,
                start_perf=start_perf,
                task_id=task_id,
                agent_name="Critic",
                iteration=iteration,
                output_data=output_dict,
                token_usage=usage,
                summary_message=f"Critic review #{iteration + 1}: score {result.score}/100 ({'Approved' if result.approved else 'Rejected'})",
            )
            return {
                "critic_output": output_dict,
                "token_totals": _accumulate_tokens(state["token_totals"], usage),
                "agent_logs": state["agent_logs"]
                + [{"agent": "Critic", "phase": f"review_{iteration}", "score": result.score, "approved": result.approved}],
            }
        except Exception as exc:
            await _fail_execution_record(
                exec_id=exec_id, start_perf=start_perf, task_id=task_id, agent_name="Critic", error_msg=str(exc)
            )
            raise

    async def manager_revision_node(state: WarroomState) -> dict[str, Any]:
        _check_cancelled()
        task_id = state["task_id"]
        next_iteration = state["iteration_count"] + 1
        critic_output = state["critic_output"] or {}
        issues = critic_output.get("issues", [])
        suggestions = critic_output.get("suggestions", [])
        feedback_text = (
            f"Summary: {critic_output.get('summary', '')}\n"
            f"Issues: {issues}\n"
            f"Suggestions: {suggestions}"
        )

        revision_entry = {
            "iteration": next_iteration,
            "previous_output": state["developer_output"] or {},
            "feedback": feedback_text,
            "revised_output": None,
            "changes_summary": None,
        }

        with session_factory() as db:
            rev_row = Revision(
                task_id=task_id,
                iteration=next_iteration,
                previous_output=state["developer_output"] or {},
                feedback=feedback_text,
            )
            db.add(rev_row)
            task = db.get(Task, task_id)
            if task:
                task.revision_count = next_iteration
            db.commit()

            await event_bus.emit(
                db,
                task_id=task_id,
                agent_name="Manager",
                event_type="agent_output",
                status="running",
                message=f"Manager dispatching revision #{next_iteration}/{revision_limit} to Developer",
                output={"iteration": next_iteration, "issues": issues},
            )

        return {
            "iteration_count": next_iteration,
            "revision_feedback": feedback_text,
            "revision_history": state["revision_history"] + [revision_entry],
        }

    async def manager_consolidate_node(state: WarroomState) -> dict[str, Any]:
        _check_cancelled()
        task_id = state["task_id"]
        critic_output = state["critic_output"] or {}
        approved = bool(critic_output.get("approved", False))
        iteration_count = state["iteration_count"]

        with session_factory() as db:
            await event_bus.emit(
                db,
                task_id=task_id,
                agent_name="Manager",
                event_type="finalization_started",
                status="running",
                message="Starting final report consolidation from preserved agent outputs",
                output={"iteration": iteration_count + 1, "approved": approved},
            )

        exec_id, start_perf = await _start_execution_record(
            task_id=task_id,
            agent_name="Manager",
            iteration=iteration_count + 1,
            status="running",
            activity="Consolidating validated outputs from all agents into final WARROOM report",
            input_data={"approved": approved, "revision_count": iteration_count},
        )

        async def _on_retry(attempt: int, max_attempts: int, reason: str) -> None:
            with session_factory() as db:
                await event_bus.emit(
                    db,
                    task_id=task_id,
                    agent_name="Manager",
                    event_type="finalization_retrying",
                    status="revising",
                    message=f"Retrying finalization (attempt {attempt}/{max_attempts}): {reason}",
                    output={"attempt": attempt, "max_attempts": max_attempts, "reason": reason},
                )

        try:
            report, usage = await run_manager_consolidate(
                problem=state["original_task"],
                category=state["task_category"],
                manager_analysis=state["manager_analysis"] or {},
                research_output=state["research_output"] or {},
                planning_output=state["planning_output"] or {},
                developer_output=state["developer_output"] or {},
                critic_output=critic_output,
                revision_count=iteration_count,
                revision_history=state["revision_history"],
                llm_factory=llm_factory,
                cancel_check=cancel_check,
                on_retry=_on_retry,
            )
            report_dict = report.model_dump()
            if not approved and not report_dict.get("warnings"):
                report_dict["warnings"] = [
                    f"Solution did not achieve Critic approval after {iteration_count} revision attempts "
                    f"(final score: {critic_output.get('score', 0)}/100). Review Critic findings before production use."
                ]

            final_status = "completed" if approved else "completed_with_warnings"
            total_tokens = _accumulate_tokens(state["token_totals"], usage)

            await _complete_execution_record(
                exec_id=exec_id,
                start_perf=start_perf,
                task_id=task_id,
                agent_name="Manager",
                iteration=iteration_count + 1,
                output_data=report_dict,
                token_usage=usage,
                summary_message="Manager consolidated final report",
            )

            with session_factory() as db:
                task = db.get(Task, task_id)
                if task:
                    task.status = final_status
                    task.approved = approved
                    task.final_score = critic_output.get("score")
                    task.revision_count = iteration_count
                    task.final_result = report_dict
                    task.error_message = None
                    task.token_usage = total_tokens
                    task.completed_at = datetime.now(timezone.utc)
                    db.commit()

                await event_bus.emit(
                    db,
                    task_id=task_id,
                    agent_name="Manager",
                    event_type="final_result",
                    status="completed",
                    message=(
                        "Warroom completed with Critic approval"
                        if approved
                        else "Warroom completed with warnings (max revision limit reached without Critic approval)"
                    ),
                    output={"status": final_status, "approved": approved, "score": critic_output.get("score")},
                )

            return {
                "final_result": report_dict,
                "execution_status": final_status,
                "token_totals": total_tokens,
            }
        except asyncio.CancelledError:
            await _fail_execution_record(
                exec_id=exec_id,
                start_perf=start_perf,
                task_id=task_id,
                agent_name="Manager",
                error_msg="Finalization cancelled by user.",
            )
            raise
        except Exception as exc:
            err_text = str(exc) or type(exc).__name__
            await _fail_execution_record(
                exec_id=exec_id, start_perf=start_perf, task_id=task_id, agent_name="Manager", error_msg=err_text
            )
            # Preserve all completed upstream agent outputs, Critic score/approval, and mark task partially_completed
            with session_factory() as db:
                task = db.get(Task, task_id)
                if task:
                    task.status = "partially_completed"
                    task.approved = approved
                    task.final_score = critic_output.get("score")
                    task.revision_count = iteration_count
                    task.error_message = (
                        f"Upstream agents completed, but Manager finalization failed: {err_text}"
                    )
                    task.token_usage = state["token_totals"]
                    task.completed_at = datetime.now(timezone.utc)
                    db.commit()

                await event_bus.emit(
                    db,
                    task_id=task_id,
                    agent_name="Manager",
                    event_type="finalization_failed",
                    status="failed",
                    message=f"Finalization failed (upstream outputs preserved): {err_text}",
                    output={"status": "partially_completed", "error": err_text},
                )

            return {
                "execution_status": "partially_completed",
                "error_details": err_text,
                "token_totals": state["token_totals"],
            }

    def route_after_critic(state: WarroomState) -> str:
        critic_output = state.get("critic_output") or {}
        if bool(critic_output.get("approved", False)):
            return "consolidate"
        if state.get("iteration_count", 0) >= revision_limit:
            return "consolidate"
        return "revise"

    graph = StateGraph(WarroomState)
    graph.add_node("manager_decompose", manager_decompose_node)
    graph.add_node("researcher", researcher_node)
    graph.add_node("planner", planner_node)
    graph.add_node("developer", developer_node)
    graph.add_node("critic", critic_node)
    graph.add_node("manager_revision", manager_revision_node)
    graph.add_node("manager_consolidate", manager_consolidate_node)

    graph.add_edge(START, "manager_decompose")
    graph.add_edge("manager_decompose", "researcher")
    graph.add_edge("researcher", "planner")
    graph.add_edge("planner", "developer")
    graph.add_edge("developer", "critic")
    graph.add_conditional_edges(
        "critic",
        route_after_critic,
        {
            "consolidate": "manager_consolidate",
            "revise": "manager_revision",
        },
    )
    graph.add_edge("manager_revision", "developer")
    graph.add_edge("manager_consolidate", END)

    return graph, manager_consolidate_node


def build_warroom_graph(
    *,
    session_factory: sessionmaker[Session],
    llm_factory: Optional[Callable[[], Any]] = None,
    cancel_check: Optional[Callable[[], bool]] = None,
    max_revisions: Optional[int] = None,
):
    """Compile and return the stateful LangGraph workflow for WARROOM AI."""
    graph, _ = _build_warroom_graph_and_nodes(
        session_factory=session_factory,
        llm_factory=llm_factory,
        cancel_check=cancel_check,
        max_revisions=max_revisions,
    )
    return graph.compile()


async def run_warroom_workflow(
    *,
    task_id: str,
    session_factory: sessionmaker[Session],
    llm_factory: Optional[Callable[[], Any]] = None,
    cancel_check: Optional[Callable[[], bool]] = None,
    max_revisions: Optional[int] = None,
) -> WarroomState:
    """Execute the full LangGraph WARROOM workflow for a persisted Task."""
    with session_factory() as db:
        task = db.get(Task, task_id)
        if not task:
            raise ValueError(f"Task {task_id} not found")
        task.status = "running"
        task.started_at = datetime.now(timezone.utc)
        db.commit()
        initial_state = _build_initial_state(task)

    compiled_graph = build_warroom_graph(
        session_factory=session_factory,
        llm_factory=llm_factory,
        cancel_check=cancel_check,
        max_revisions=max_revisions,
    )
    final_state: WarroomState = await compiled_graph.ainvoke(initial_state)
    return final_state


async def run_finalization_only(
    *,
    task_id: str,
    session_factory: sessionmaker[Session],
    llm_factory: Optional[Callable[[], Any]] = None,
    cancel_check: Optional[Callable[[], bool]] = None,
) -> WarroomState:
    """Retry ONLY Manager final consolidation using preserved DB outputs from the 5 upstream agents."""
    with session_factory() as db:
        task = db.get(Task, task_id)
        if not task:
            raise ValueError(f"Task {task_id} not found")

        def _latest_completed(agent_name: str, iteration_filter: Optional[int] = None) -> Optional[dict[str, Any]]:
            matches = [
                e
                for e in task.executions
                if e.agent_name == agent_name
                and e.status == "completed"
                and e.output_data is not None
                and (iteration_filter is None or e.iteration == iteration_filter)
            ]
            return matches[-1].output_data if matches else None

        manager_analysis = _latest_completed("Manager", iteration_filter=0)
        research_output = _latest_completed("Researcher")
        planning_output = _latest_completed("Planner")
        developer_output = _latest_completed("Developer")
        critic_output = _latest_completed("Critic")

        if not all([manager_analysis, research_output, planning_output, developer_output, critic_output]):
            raise ValueError(
                "Cannot retry finalization alone because one or more upstream agent outputs are missing."
            )

        revisions = [
            {
                "iteration": r.iteration,
                "previous_output": r.previous_output,
                "feedback": r.feedback,
                "revised_output": r.revised_output,
                "changes_summary": r.changes_summary,
            }
            for r in task.revisions
        ]

        prior_tokens = task.token_usage or {"input_tokens": 0, "output_tokens": 0, "total_tokens": 0}
        task.status = "running"
        task.error_message = None
        db.commit()

        await event_bus.emit(
            db,
            task_id=task_id,
            agent_name="Manager",
            event_type="finalization_retry_started",
            status="running",
            message="Retrying Manager final consolidation using preserved agent outputs",
        )

        reconstructed_state = WarroomState(
            task_id=task.id,
            original_task=task.original_prompt,
            task_category=task.category,
            complexity=task.complexity,
            manager_analysis=manager_analysis,
            research_output=research_output,
            planning_output=planning_output,
            developer_output=developer_output,
            critic_output=critic_output,
            revision_feedback=revisions[-1]["feedback"] if revisions else None,
            iteration_count=task.revision_count,
            execution_status="running",
            agent_logs=[],
            revision_history=revisions,
            final_result=None,
            error_details=None,
            token_totals=prior_tokens,
        )

    # Compile a minimal single-node graph so finalization executes via LangGraph using preserved state
    consolidate_graph = StateGraph(WarroomState)
    _, consolidate_node = _build_warroom_graph_and_nodes(
        session_factory=session_factory,
        llm_factory=llm_factory,
        cancel_check=cancel_check,
    )
    consolidate_graph.add_node("manager_consolidate", consolidate_node)
    consolidate_graph.add_edge(START, "manager_consolidate")
    consolidate_graph.add_edge("manager_consolidate", END)
    compiled = consolidate_graph.compile()

    final_state: WarroomState = await compiled.ainvoke(reconstructed_state)
    return final_state
