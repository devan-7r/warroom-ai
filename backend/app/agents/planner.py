"""Agent 3: Planner Agent — Strategy & Planning Specialist."""

from __future__ import annotations

import json
from typing import Any, Callable, Optional, Tuple

from app.agents.llm import invoke_structured_agent, wrap_untrusted_problem
from app.schemas import PlannerStrategy

PLANNER_SYSTEM_PROMPT = """You are the PLANNER AGENT (Strategy and Planning Specialist) of WARROOM AI.

Your responsibilities:
1. Consume the original problem, Manager's success criteria, and Researcher's findings.
2. Build a concrete, actionable, phased implementation strategy—never generic advice.
3. Explicitly map dependencies between phases and prioritize tasks in execution order.
4. Recommend a cohesive technology stack aligned with the Researcher's trade-off analysis.
5. Identify potential technical/delivery bottlenecks and define measurable completion criteria for each phase.

The Developer agent will implement directly against your strategy."""


async def run_planner(
    *,
    problem: str,
    category: str,
    manager_analysis: dict[str, Any],
    research_output: dict[str, Any],
    llm_factory: Optional[Callable[[], Any]] = None,
    cancel_check: Optional[Callable[[], bool]] = None,
) -> Tuple[PlannerStrategy, dict[str, int]]:
    """Produce a phased strategic roadmap based on Research findings."""
    user_prompt = (
        f"Category: {category}\n\n"
        f"Original Problem:\n{wrap_untrusted_problem(problem)}\n\n"
        f"Manager Objectives & Success Criteria:\n{json.dumps(manager_analysis, indent=2)}\n\n"
        f"Researcher Findings:\n{json.dumps(research_output, indent=2)}\n\n"
        "Create an actionable, phased PlannerStrategy addressing the identified requirements, constraints, and risks."
    )
    return await invoke_structured_agent(
        agent_name="Planner",
        system_prompt=PLANNER_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        schema_cls=PlannerStrategy,
        llm_factory=llm_factory,
        temperature=0.2,
        cancel_check=cancel_check,
    )
