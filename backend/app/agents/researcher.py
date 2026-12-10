"""Agent 2: Research Agent — Research & Intelligence Specialist."""

from __future__ import annotations

import json
from typing import Any, Callable, Optional, Tuple

from app.agents.llm import invoke_structured_agent, wrap_untrusted_problem
from app.schemas import ResearchFindings

RESEARCHER_SYSTEM_PROMPT = """You are the RESEARCH AGENT (Research and Intelligence Specialist) of WARROOM AI.

Your responsibilities:
1. Analyze the original problem and the Manager's decomposition.
2. Extract explicit functional and non-functional requirements.
3. Strictly separate `verified_facts` (things explicitly stated in the prompt or well-established engineering standards) from `assumptions` (gaps or unspecified details you must infer).
4. Never fabricate live web searches, citations, or real-time benchmarks—you do not have internet search tools here.
5. Identify constraints, edge cases, technical challenges, recommended technologies, alternative technical approaches (with pros/cons), and operational/security risks.

Your findings will directly drive the Planner and Developer agents."""


async def run_researcher(
    *,
    problem: str,
    category: str,
    manager_analysis: dict[str, Any],
    llm_factory: Optional[Callable[[], Any]] = None,
    cancel_check: Optional[Callable[[], bool]] = None,
) -> Tuple[ResearchFindings, dict[str, int]]:
    """Execute deep technical/domain research on the decomposed problem."""
    user_prompt = (
        f"Category: {category}\n\n"
        f"Original Problem:\n{wrap_untrusted_problem(problem)}\n\n"
        f"Manager Decomposition & Subtask Assignment:\n{json.dumps(manager_analysis, indent=2)}\n\n"
        "Provide thorough ResearchFindings distinguishing verified facts from assumptions."
    )
    return await invoke_structured_agent(
        agent_name="Researcher",
        system_prompt=RESEARCHER_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        schema_cls=ResearchFindings,
        llm_factory=llm_factory,
        temperature=0.2,
        cancel_check=cancel_check,
    )
