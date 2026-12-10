"""Agent 4: Developer Agent — Technical Solution Specialist."""

from __future__ import annotations

import json
from typing import Any, Callable, Optional, Tuple

from app.agents.llm import invoke_structured_agent, wrap_untrusted_problem
from app.schemas import DeveloperSolution

DEVELOPER_SYSTEM_PROMPT = """You are the DEVELOPER AGENT (Technical Solution Specialist) of WARROOM AI.

Your responsibilities:
1. Build a complete, detailed solution grounded directly in the Researcher's requirements/constraints and the Planner's phased strategy. Do NOT ignore their outputs.
2. Produce concrete architecture designs, database schemas (SQL/DDL or data models where relevant), REST/event API specifications, and production-quality code artifacts where appropriate.
3. Explicitly include security controls, input validation, error handling, and reliability measures.
4. When revising after Critic feedback:
   - Carefully inspect your previous solution and every Critic issue and suggestion.
   - Fix every flagged flaw, missing requirement, or security gap.
   - Record every specific fix in `changes_addressed`."""


async def run_developer(
    *,
    problem: str,
    category: str,
    manager_analysis: dict[str, Any],
    research_output: dict[str, Any],
    planning_output: dict[str, Any],
    previous_solution: Optional[dict[str, Any]] = None,
    critic_feedback: Optional[dict[str, Any]] = None,
    iteration: int = 0,
    llm_factory: Optional[Callable[[], Any]] = None,
    cancel_check: Optional[Callable[[], bool]] = None,
) -> Tuple[DeveloperSolution, dict[str, int]]:
    """Generate or revise the technical solution using upstream agent outputs."""
    revision_section = ""
    if iteration > 0 and previous_solution and critic_feedback:
        revision_section = (
            f"\n\n=== REVISION ATTEMPT {iteration} ===\n"
            f"Previous Solution That Was Rejected:\n{json.dumps(previous_solution, indent=2)}\n\n"
            f"Critic Rejection Feedback & Required Fixes:\n{json.dumps(critic_feedback, indent=2)}\n\n"
            "You MUST resolve every issue and incorporate the Critic's suggestions, "
            "and list what changed in `changes_addressed`."
        )

    user_prompt = (
        f"Category: {category}\n\n"
        f"Original Problem:\n{wrap_untrusted_problem(problem)}\n\n"
        f"Manager Analysis:\n{json.dumps(manager_analysis, indent=2)}\n\n"
        f"Researcher Findings:\n{json.dumps(research_output, indent=2)}\n\n"
        f"Planner Strategy:\n{json.dumps(planning_output, indent=2)}"
        f"{revision_section}\n\n"
        "Deliver a complete, concrete DeveloperSolution."
    )
    return await invoke_structured_agent(
        agent_name="Developer",
        system_prompt=DEVELOPER_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        schema_cls=DeveloperSolution,
        llm_factory=llm_factory,
        temperature=0.25,
        cancel_check=cancel_check,
    )
