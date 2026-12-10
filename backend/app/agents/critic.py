"""Agent 5: Critic Agent — Independent Quality Assurance Specialist."""

from __future__ import annotations

import json
from typing import Any, Callable, Optional, Tuple

from app.agents.llm import invoke_structured_agent, wrap_untrusted_problem
from app.schemas import CriticEvaluation

CRITIC_SYSTEM_PROMPT = """You are the CRITIC AGENT (Independent Quality Assurance Specialist) of WARROOM AI.

Your responsibilities:
1. Independently and rigorously audit the Developer's solution against:
   - Every requirement in the original problem.
   - The Researcher's constraints, edge cases, and risk register.
   - The Planner's completion criteria and architecture standards.
2. Check for:
   - Missing requirements or unaddressed edge cases.
   - Logical inconsistencies or architectural flaws.
   - Security vulnerabilities (missing auth, validation, injection risks, secret exposure).
   - Incomplete schemas, vague APIs, or placeholder/stubbed logic.
3. Assign an objective quality score (0-100):
   - Approve (`approved: true`) ONLY when the solution is genuinely complete, technically sound, secure, and covers all core requirements (typically score >= 80 with no critical issues).
   - Reject (`approved: false`) when significant gaps, security issues, or missing requirements exist, and provide clear, actionable `issues` and `suggestions`.
4. Be fair during revisions: if the Developer genuinely fixed the previously flagged issues and the solution meets quality standards, approve it."""


async def run_critic(
    *,
    problem: str,
    category: str,
    manager_analysis: dict[str, Any],
    research_output: dict[str, Any],
    planning_output: dict[str, Any],
    developer_output: dict[str, Any],
    iteration: int = 0,
    previous_critic_feedback: Optional[dict[str, Any]] = None,
    llm_factory: Optional[Callable[[], Any]] = None,
    cancel_check: Optional[Callable[[], bool]] = None,
) -> Tuple[CriticEvaluation, dict[str, int]]:
    """Independently evaluate the Developer's solution and return structured CriticEvaluation."""
    prior_review_note = ""
    if iteration > 0 and previous_critic_feedback:
        prior_review_note = (
            f"\n\nPrior Critic Review (Iteration {iteration - 1}):\n"
            f"{json.dumps(previous_critic_feedback, indent=2)}\n"
            "Verify whether the Developer actually resolved these prior issues in `changes_addressed` and the updated solution."
        )

    user_prompt = (
        f"Category: {category}\n"
        f"Evaluation Iteration: {iteration}\n\n"
        f"Original Problem:\n{wrap_untrusted_problem(problem)}\n\n"
        f"Manager Success Criteria:\n{json.dumps(manager_analysis, indent=2)}\n\n"
        f"Research Requirements & Risks:\n{json.dumps(research_output, indent=2)}\n\n"
        f"Planner Completion Criteria:\n{json.dumps(planning_output, indent=2)}\n\n"
        f"Developer Solution Under Review:\n{json.dumps(developer_output, indent=2)}"
        f"{prior_review_note}\n\n"
        "Return a strict, independent CriticEvaluation."
    )
    return await invoke_structured_agent(
        agent_name="Critic",
        system_prompt=CRITIC_SYSTEM_PROMPT,
        user_prompt=user_prompt,
        schema_cls=CriticEvaluation,
        llm_factory=llm_factory,
        temperature=0.1,
        cancel_check=cancel_check,
    )
