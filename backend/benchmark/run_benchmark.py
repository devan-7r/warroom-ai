"""Benchmark evaluator comparing Single-Agent Baseline vs WARROOM Multi-Agent Workflow.

Usage:
  Live Gemini evaluation (requires GOOGLE_API_KEY in .env or environment):
    .venv/bin/python -m benchmark.run_benchmark --live

  Harness verification only (uses mocked LLM responses; labeled clearly as harness check):
    .venv/bin/python -m benchmark.run_benchmark --mock-check
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Optional

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.agents.llm import create_gemini_llm, invoke_structured_agent, wrap_untrusted_problem  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.database import Base  # noqa: E402
from app.models import Task  # noqa: E402
from app.orchestration.graph import run_warroom_workflow  # noqa: E402
from benchmark.scenarios import BENCHMARK_SCENARIOS  # noqa: E402


class JudgeScore(BaseModel):
    """Consistent evaluation rubric applied identically to Single-Agent and WARROOM outputs."""

    completeness: int = Field(..., ge=0, le=100)
    correctness: int = Field(..., ge=0, le=100)
    requirement_coverage: int = Field(..., ge=0, le=100)
    issues_detected_count: int = Field(..., ge=0)
    rationale: str


def compute_deterministic_coverage(text: str, expected_elements: list[str]) -> float:
    """Measure explicit keyword/concept coverage objectively from output text."""
    lowered = text.lower()
    hits = sum(1 for kw in expected_elements if kw.lower() in lowered)
    return round((hits / max(1, len(expected_elements))) * 100.0, 2)


async def run_single_agent_baseline(
    *,
    prompt: str,
    category: str,
    llm_factory: Optional[Callable[[], Any]] = None,
) -> tuple[str, float, dict[str, int]]:
    """Execute a single-agent Gemini baseline on the same problem."""
    start = time.perf_counter()
    llm = llm_factory() if llm_factory else create_gemini_llm(temperature=0.2)
    messages = [
        SystemMessage(
            content=(
                "You are a senior solutions architect. Solve the user's problem comprehensively "
                "with requirements, plan, technical architecture, code/schemas where relevant, and risks."
            )
        ),
        HumanMessage(content=f"Category: {category}\n\n{wrap_untrusted_problem(prompt)}"),
    ]
    resp = await llm.ainvoke(messages)
    latency = round(time.perf_counter() - start, 3)
    content = resp.content if isinstance(resp.content, str) else json.dumps(resp.content)
    usage = getattr(resp, "usage_metadata", None) or {}
    norm_usage = {
        "input_tokens": int(usage.get("input_tokens", 0) or 0),
        "output_tokens": int(usage.get("output_tokens", 0) or 0),
        "total_tokens": int(usage.get("total_tokens", 0) or 0),
    }
    return content, latency, norm_usage


async def evaluate_with_judge(
    *,
    problem: str,
    solution_text: str,
    expected_elements: list[str],
    llm_factory: Optional[Callable[[], Any]] = None,
) -> JudgeScore:
    """Evaluate any solution under identical rubric criteria."""
    user_prompt = (
        f"Problem:\n{wrap_untrusted_problem(problem)}\n\n"
        f"Expected Key Elements: {expected_elements}\n\n"
        f"Candidate Solution:\n{solution_text[:12000]}\n\n"
        "Score completeness (0-100), correctness (0-100), requirement_coverage (0-100), "
        "and count explicit risks/issues detected (issues_detected_count)."
    )
    score, _ = await invoke_structured_agent(
        agent_name="BenchmarkJudge",
        system_prompt="You are an impartial QA benchmark evaluator applying identical standards.",
        user_prompt=user_prompt,
        schema_cls=JudgeScore,
        llm_factory=llm_factory,
        temperature=0.0,
    )
    return score


async def execute_benchmark(live: bool, output_path: Path) -> dict[str, Any]:
    """Run all 10 scenarios comparing Single-Agent vs WARROOM Multi-Agent."""
    settings = get_settings()
    if live and not settings.is_gemini_configured():
        raise RuntimeError(
            "GOOGLE_API_KEY is missing. Live benchmark cannot run without a real Gemini API key."
        )

    db_file = BACKEND_DIR / "benchmark" / "benchmark_tmp.db"
    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False}, future=True)
    Base.metadata.create_all(bind=engine)
    SessionFactory = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)

    llm_factory = None
    if not live:
        from tests.conftest import (
            ScriptedFakeLLM,
            make_sample_developer,
            make_sample_final_report,
            make_sample_manager_decomp,
            make_sample_plan,
            make_sample_research,
        )
        from app.schemas import CriticEvaluation

        def mock_handler(_sys, _user, schema_cls):
            if schema_cls is None:
                return "Single-agent baseline mock response covering architecture and database."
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
                    score=88,
                    issues=["Check scaling limits"],
                    suggestions=["Add cache"],
                    summary="Mock evaluation",
                )
            if name == "FinalConsolidatedReport":
                return make_sample_final_report(approved=True)
            if name == "JudgeScore":
                return JudgeScore(
                    completeness=80,
                    correctness=85,
                    requirement_coverage=80,
                    issues_detected_count=2,
                    rationale="Mock harness check only.",
                )
            raise ValueError(name)

        class MockBaselineWrapper(ScriptedFakeLLM):
            async def ainvoke(self, messages):
                if self._schema:
                    return await super().ainvoke(messages)
                from langchain_core.messages import AIMessage

                return AIMessage(
                    content="Baseline solution covering authentication, api, database.",
                    usage_metadata={"input_tokens": 50, "output_tokens": 60, "total_tokens": 110},
                )

        llm_factory = lambda: MockBaselineWrapper(mock_handler)  # noqa: E731

    results = []
    for scenario in BENCHMARK_SCENARIOS:
        # A. Single-agent baseline
        single_text, single_latency, single_tokens = await run_single_agent_baseline(
            prompt=scenario["prompt"],
            category=scenario["category"],
            llm_factory=llm_factory,
        )
        single_det_cov = compute_deterministic_coverage(single_text, scenario["expected_elements"])
        single_judge = await evaluate_with_judge(
            problem=scenario["prompt"],
            solution_text=single_text,
            expected_elements=scenario["expected_elements"],
            llm_factory=llm_factory,
        )

        # B. Complete WARROOM Multi-Agent workflow
        task_id = str(uuid.uuid4())
        with SessionFactory() as db:
            db.add(
                Task(
                    id=task_id,
                    title=scenario["title"],
                    original_prompt=scenario["prompt"],
                    category=scenario["category"],
                    complexity=scenario["complexity"],
                    status="pending",
                    created_at=datetime.now(timezone.utc),
                )
            )
            db.commit()

        wf_start = time.perf_counter()
        state = await run_warroom_workflow(
            task_id=task_id,
            session_factory=SessionFactory,
            llm_factory=llm_factory,
        )
        wf_latency = round(time.perf_counter() - wf_start, 3)

        warroom_text = json.dumps(
            {
                "final_result": state.get("final_result"),
                "research_output": state.get("research_output"),
                "planning_output": state.get("planning_output"),
                "developer_output": state.get("developer_output"),
                "critic_output": state.get("critic_output"),
            }
        )
        warroom_det_cov = compute_deterministic_coverage(warroom_text, scenario["expected_elements"])
        warroom_judge = await evaluate_with_judge(
            problem=scenario["prompt"],
            solution_text=warroom_text,
            expected_elements=scenario["expected_elements"],
            llm_factory=llm_factory,
        )

        results.append(
            {
                "scenario_id": scenario["id"],
                "title": scenario["title"],
                "category": scenario["category"],
                "single_agent": {
                    "completeness": single_judge.completeness,
                    "correctness": single_judge.correctness,
                    "requirement_coverage_judge": single_judge.requirement_coverage,
                    "requirement_coverage_keyword_pct": single_det_cov,
                    "issues_detected": single_judge.issues_detected_count,
                    "latency_seconds": single_latency,
                    "total_tokens": single_tokens.get("total_tokens", 0),
                },
                "warroom_multi_agent": {
                    "completeness": warroom_judge.completeness,
                    "correctness": warroom_judge.correctness,
                    "requirement_coverage_judge": warroom_judge.requirement_coverage,
                    "requirement_coverage_keyword_pct": warroom_det_cov,
                    "issues_detected": warroom_judge.issues_detected_count,
                    "critic_score": (state.get("critic_output") or {}).get("score"),
                    "revisions": state.get("iteration_count", 0),
                    "latency_seconds": wf_latency,
                    "total_tokens": (state.get("token_totals") or {}).get("total_tokens", 0),
                },
            }
        )

    engine.dispose()
    if db_file.exists():
        db_file.unlink()

    report = {
        "mode": "live_gemini" if live else "mock_harness_verification",
        "gemini_model": settings.GEMINI_MODEL if live else "mocked",
        "scenario_count": len(results),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "scenarios": results,
    }
    output_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Run WARROOM AI 10-scenario benchmark.")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--live", action="store_true", help="Run real Gemini API comparison.")
    group.add_argument(
        "--mock-check",
        action="store_true",
        help="Verify benchmark harness mechanics using mocked LLMs (not real quality metrics).",
    )
    parser.add_argument(
        "--out",
        default=str(BACKEND_DIR / "benchmark" / "benchmark_results.json"),
        help="Path to write JSON benchmark report.",
    )
    args = parser.parse_args()

    try:
        report = asyncio.run(execute_benchmark(live=args.live, output_path=Path(args.out)))
        print(json.dumps(report, indent=2))
    except RuntimeError as exc:
        print(f"BENCHMARK BLOCKED: {exc}", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
