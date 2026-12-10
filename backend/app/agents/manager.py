"""Agent 1: Manager Agent — Chief Orchestrator."""

from __future__ import annotations

import json
from typing import Any, Callable, Optional, Tuple

from app.agents.llm import invoke_structured_agent, wrap_untrusted_problem
from app.schemas import FinalConsolidatedReport, ManagerDecomposition

MANAGER_DECOMPOSE_SYSTEM_PROMPT = """You are the MANAGER AGENT (Chief Orchestrator) of WARROOM AI.

Your responsibilities:
1. Analyze the user's submitted problem, classify its domain and real technical/business complexity.
2. Produce a concise, clear, non-empty `task_title` and `problem_summary`.
3. Decompose the problem into specific, non-overlapping subtasks delegated across:
   - Researcher: requirements, facts vs assumptions, constraints, technical approaches, risks.
   - Planner: phased execution roadmap, dependencies, prioritization, bottlenecks, completion criteria.
   - Developer: concrete technical architecture, database schema, API specifications, and code/implementation artifacts.
   - Critic: independent QA, requirement coverage audit, security review, and scoring.
4. Define explicit measurable `success_criteria` for the final solution.

CRITICAL OUTPUT REQUIREMENT:
You MUST return a valid JSON object matching the `ManagerDecomposition` schema containing EVERY required field:
- `task_title` (REQUIRED non-empty concise title derived from the user's request)
- `problem_summary` (REQUIRED concise summary of the problem)
- `detected_category` (REQUIRED domain/category string)
- `estimated_complexity` (REQUIRED: "low", "medium", or "high")
- `key_objectives` (list of key objectives)
- `subtasks` (list of objects each with `id`, `assigned_agent`, `objective`, `deliverable`)
- `success_criteria` (list of measurable completion criteria)

Never omit `task_title`. Be decisive, structured, and concrete. Do not solve the entire problem yourself; orchestrate the team."""

MANAGER_CONSOLIDATE_SYSTEM_PROMPT = """You are the MANAGER AGENT (Chief Orchestrator) of WARROOM AI performing final solution synthesis.

Your responsibilities:
1. Consolidate the existing outputs from Researcher, Planner, Developer, and Critic into a concise, authoritative `FinalConsolidatedReport`.
2. Do NOT regenerate full source code files or repeat the entire conversation verbatim—the raw Developer code artifacts and database DDL are already preserved separately. Reference artifact filenames and summarize implementation details concisely.
3. Populate ALL structured fields clearly:
   - `title`, `executive_summary`, `problem_analysis`, `proposed_solution`, `architecture`, `implementation_details`
   - `critic_evaluation`, `revision_history_summary`, `final_score`, `approval_status`, `remaining_recommendations`
   - `consolidated_markdown` (concise structured Markdown synthesis), `key_decisions`, `agent_contributions`, `quality_verdict`, `warnings`
4. Accurately reflect the Critic's final evaluation:
   - If approved on first pass -> `approval_status = "approved"`.
   - If approved after revisions -> `approval_status = "approved_with_revisions"`.
   - If not approved after max revisions -> `approval_status = "not_approved"` and explain remaining concerns in `warnings`. NEVER falsely claim an unapproved solution is approved."""


def _compact_consolidation_inputs(
    *,
    manager_analysis: dict[str, Any],
    research_output: dict[str, Any],
    planning_output: dict[str, Any],
    developer_output: dict[str, Any],
    critic_output: dict[str, Any],
    revision_history: list[dict[str, Any]],
) -> dict[str, Any]:
    """Summarize upstream agent outputs concisely so final consolidation never overflows output token limits."""
    compact_dev = {
        "solution_overview": developer_output.get("solution_overview", ""),
        "architecture_design": developer_output.get("architecture_design", ""),
        "components": developer_output.get("components", []),
        "has_database_schema": bool(developer_output.get("database_schema")),
        "api_endpoints": [
            f"{ep.get('method', '')} {ep.get('path', '')}: {ep.get('purpose', '')}"
            for ep in (developer_output.get("api_specifications") or [])
            if isinstance(ep, dict)
        ],
        "code_artifact_summaries": [
            {
                "filename": art.get("filename", ""),
                "language": art.get("language", ""),
                "purpose": art.get("purpose", ""),
            }
            for art in (developer_output.get("code_artifacts") or [])
            if isinstance(art, dict)
        ],
        "implementation_steps": developer_output.get("implementation_steps", []),
        "security_and_reliability": developer_output.get("security_and_reliability", []),
        "changes_addressed": developer_output.get("changes_addressed", []),
    }

    compact_revisions = [
        {
            "iteration": rev.get("iteration"),
            "feedback": str(rev.get("feedback", ""))[:600],
            "changes_summary": rev.get("changes_summary", ""),
        }
        for rev in revision_history
    ]

    return {
        "manager_analysis": {
            "task_title": manager_analysis.get("task_title", ""),
            "problem_summary": manager_analysis.get("problem_summary", ""),
            "estimated_complexity": manager_analysis.get("estimated_complexity", ""),
            "key_objectives": manager_analysis.get("key_objectives", []),
            "success_criteria": manager_analysis.get("success_criteria", []),
        },
        "research_summary": {
            "domain_overview": research_output.get("domain_overview", ""),
            "requirements": research_output.get("requirements", []),
            "verified_facts": research_output.get("verified_facts", []),
            "assumptions": research_output.get("assumptions", []),
            "constraints_and_challenges": research_output.get("constraints_and_challenges", []),
            "recommended_technologies": research_output.get("recommended_technologies", []),
            "risks": research_output.get("risks", []),
        },
        "planning_summary": {
            "strategy_summary": planning_output.get("strategy_summary", ""),
            "recommended_stack": planning_output.get("recommended_stack", []),
            "phases": [
                {
                    "phase_number": p.get("phase_number"),
                    "name": p.get("name"),
                    "objective": p.get("objective"),
                }
                for p in (planning_output.get("phases") or [])
                if isinstance(p, dict)
            ],
            "priority_order": planning_output.get("priority_order", []),
            "potential_bottlenecks": planning_output.get("potential_bottlenecks", []),
        },
        "developer_summary": compact_dev,
        "critic_evaluation": critic_output,
        "revision_history": compact_revisions,
    }


def derive_deterministic_title(problem: str, supplied_title: Optional[str] = None) -> str:
    """Deterministically derive a concise title from the supplied title or original problem."""
    if supplied_title:
        cleaned_supplied = supplied_title.strip()
        if cleaned_supplied and cleaned_supplied != "Untitled Warroom Task":
            return cleaned_supplied[:120]

    for line in problem.strip().splitlines():
        cleaned = " ".join(line.strip().split())
        if cleaned:
            if len(cleaned) <= 72:
                return cleaned
            truncated = cleaned[:69].rsplit(" ", 1)[0].rstrip(".,;:-")
            return (truncated or cleaned[:69].rstrip()) + "..."
    return "Warroom Problem Analysis"


async def run_manager_decompose(
    *,
    problem: str,
    category: str,
    complexity: str,
    supplied_title: Optional[str] = None,
    llm_factory: Optional[Callable[[], Any]] = None,
    cancel_check: Optional[Callable[[], bool]] = None,
) -> Tuple[ManagerDecomposition, dict[str, int]]:
    """Decompose the user problem and prepare team delegation."""
    fallback_title = derive_deterministic_title(problem, supplied_title)
    title_hint = (
        f"Supplied Task Title: {supplied_title.strip()}\n"
        if supplied_title and supplied_title.strip() and supplied_title.strip() != "Untitled Warroom Task"
        else ""
    )
    user_prompt = (
        f"Category selected by user: {category}\n"
        f"Requested complexity hint: {complexity}\n"
        f"{title_hint}\n"
        f"Problem Statement:\n{wrap_untrusted_problem(problem)}\n\n"
        "Analyze this problem and return ALL required ManagerDecomposition fields: "
        "`task_title` (required concise non-empty title), `problem_summary`, `detected_category`, "
        "`estimated_complexity` ('low', 'medium', or 'high'), `key_objectives`, `subtasks`, and `success_criteria`."
    )

    def _repair_missing_title(raw_dict: dict[str, Any]) -> Optional[dict[str, Any]]:
        title_val = raw_dict.get("task_title")
        if not isinstance(title_val, str) or not title_val.strip():
            raw_dict["task_title"] = fallback_title
            return raw_dict
        return None

    return await invoke_structured_agent(
        agent_name="Manager",
        system_prompt=MANAGER_DECOMPOSE_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        schema_cls=ManagerDecomposition,
        llm_factory=llm_factory,
        temperature=0.2,
        cancel_check=cancel_check,
        fallback_repair=_repair_missing_title,
    )


async def run_manager_consolidate(
    *,
    problem: str,
    category: str,
    manager_analysis: dict[str, Any],
    research_output: dict[str, Any],
    planning_output: dict[str, Any],
    developer_output: dict[str, Any],
    critic_output: dict[str, Any],
    revision_count: int,
    revision_history: list[dict[str, Any]],
    llm_factory: Optional[Callable[[], Any]] = None,
    cancel_check: Optional[Callable[[], bool]] = None,
    on_retry: Optional[Callable[[int, int, str], Any]] = None,
) -> Tuple[FinalConsolidatedReport, dict[str, int]]:
    """Synthesize the final WARROOM AI report concisely from preserved agent outputs."""
    approved = bool(critic_output.get("approved", False))
    score = int(critic_output.get("score", 0) or 0)
    expected_approval_status = (
        "approved_with_revisions"
        if (approved and revision_count > 0)
        else "approved"
        if approved
        else "not_approved"
    )

    compact_context = _compact_consolidation_inputs(
        manager_analysis=manager_analysis,
        research_output=research_output,
        planning_output=planning_output,
        developer_output=developer_output,
        critic_output=critic_output,
        revision_history=revision_history,
    )

    user_prompt = (
        f"Category: {category}\n"
        f"Revision Attempts Completed: {revision_count} (Max allowed: 2)\n"
        f"Critic Final Status: {'APPROVED' if approved else 'NOT APPROVED'} | "
        f"approval_status={expected_approval_status} | final_score={score}/100\n\n"
        f"Original Problem:\n{wrap_untrusted_problem(problem)}\n\n"
        f"Consolidated Agent Summaries:\n{json.dumps(compact_context, indent=2)}\n\n"
        "Generate a concise, complete FinalConsolidatedReport JSON object. "
        "Summarize architecture, implementation details, critic evaluation, revision history, and remaining recommendations. "
        "Do NOT repeat large raw code blocks inside consolidated_markdown—reference the artifact filenames instead."
    )
    report, usage = await invoke_structured_agent(
        agent_name="Manager",
        system_prompt=MANAGER_CONSOLIDATE_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        schema_cls=FinalConsolidatedReport,
        llm_factory=llm_factory,
        temperature=0.1,
        cancel_check=cancel_check,
        on_retry=on_retry,
    )
    # Enforce factual score and approval status from Critic evaluation (never let LLM misreport unapproved as approved)
    report.final_score = score
    report.approval_status = expected_approval_status
    if not approved and not report.warnings:
        report.warnings = [
            f"Solution did not achieve Critic approval after {revision_count} revision attempts "
            f"(final score: {score}/100). Review Critic findings before production use."
        ]
    return report, usage
