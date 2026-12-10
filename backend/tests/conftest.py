"""Shared pytest fixtures for WARROOM AI backend tests."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import pytest
from langchain_core.messages import AIMessage
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Ensure backend/ is importable
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.database import Base  # noqa: E402
from app.schemas import (  # noqa: E402
    CriticEvaluation,
    DeveloperSolution,
    FinalConsolidatedReport,
    ManagerDecomposition,
    PlannerStrategy,
    ResearchFindings,
)


class ScriptedFakeLLM:
    """Deterministic fake LLM supporting with_structured_output and ainvoke."""

    def __init__(self, handler):
        self._handler = handler
        self._schema = None

    def with_structured_output(self, schema_cls, include_raw: bool = True):
        clone = ScriptedFakeLLM(self._handler)
        clone._schema = (schema_cls, include_raw)
        return clone

    async def ainvoke(self, messages):
        system_text = str(messages[0].content)
        user_text = str(messages[1].content)
        result = self._handler(system_text, user_text, self._schema[0] if self._schema else None)
        usage_meta = {"input_tokens": 120, "output_tokens": 80, "total_tokens": 200}
        raw_msg = AIMessage(
            content=result.model_dump_json() if hasattr(result, "model_dump_json") else json.dumps(result),
            usage_metadata=usage_meta,
        )
        if self._schema:
            _, include_raw = self._schema
            if include_raw:
                return {"parsed": result, "raw": raw_msg, "parsing_error": None}
            return result
        return raw_msg


def make_sample_manager_decomp() -> ManagerDecomposition:
    return ManagerDecomposition(
        task_title="Student Management System Architecture",
        problem_summary="Design a secure student management system with auth, DB, APIs, and admin UI.",
        detected_category="Software Engineering",
        estimated_complexity="high",
        key_objectives=["RBAC Auth", "Normalized Schema", "REST APIs", "Admin Dashboard"],
        subtasks=[
            {
                "id": "ST-1",
                "assigned_agent": "Researcher",
                "objective": "Identify FERPA/security constraints and stack options",
                "deliverable": "ResearchFindings",
            },
            {
                "id": "ST-2",
                "assigned_agent": "Planner",
                "objective": "Sequence phases and milestones",
                "deliverable": "PlannerStrategy",
            },
            {
                "id": "ST-3",
                "assigned_agent": "Developer",
                "objective": "Produce DB schema, API specs, and starter code",
                "deliverable": "DeveloperSolution",
            },
            {
                "id": "ST-4",
                "assigned_agent": "Critic",
                "objective": "Audit security and requirements coverage",
                "deliverable": "CriticEvaluation",
            },
        ],
        success_criteria=["JWT auth with RBAC", "SQL schema with indexes", "Validated REST APIs"],
    )


def make_sample_research() -> ResearchFindings:
    return ResearchFindings(
        domain_overview="Academic student records platform requiring strict RBAC and auditability.",
        requirements=["Authentication & RBAC", "Student CRUD", "Course enrollment", "Admin dashboard"],
        verified_facts=["FastAPI + Pydantic v2 enforces request validation", "PostgreSQL supports foreign keys and indexes"],
        assumptions=["Single institution deployment initially", "Max 20k active students"],
        constraints_and_challenges=["PII protection", "Role separation between Admin, Faculty, and Student"],
        recommended_technologies=["FastAPI", "PostgreSQL", "React", "JWT"],
        technical_approaches=[
            {
                "name": "Modular Monolith",
                "description": "FastAPI service backed by PostgreSQL with React SPA",
                "pros": ["Low operational overhead", "Transactional integrity"],
                "cons": ["Single deployable unit"],
            }
        ],
        risks=["Missing input validation on enrollment endpoints", "Insecure token storage"],
    )


def make_sample_plan() -> PlannerStrategy:
    return PlannerStrategy(
        strategy_summary="Deliver core auth & DB first, followed by REST APIs and React admin UI.",
        recommended_stack=["Python 3.12", "FastAPI", "PostgreSQL", "React", "TypeScript"],
        phases=[
            {
                "phase_number": 1,
                "name": "Schema & Auth Foundation",
                "objective": "Create normalized tables and JWT RBAC middleware",
                "tasks": ["Define users, students, courses tables", "Implement Argon2 hashing & JWT"],
                "dependencies": [],
                "completion_criteria": ["Auth unit tests pass"],
            },
            {
                "phase_number": 2,
                "name": "Core APIs & Admin UI",
                "objective": "Expose CRUD endpoints and admin views",
                "tasks": ["Build /students and /enrollments routers", "Build React admin tables"],
                "dependencies": ["Phase 1"],
                "completion_criteria": ["E2E integration tests pass"],
            },
        ],
        priority_order=["Database Schema", "Auth & RBAC", "Core APIs", "Admin Dashboard"],
        potential_bottlenecks=["N+1 queries on enrollment rosters"],
        overall_completion_criteria=["All endpoints validated", "RBAC enforced on admin routes"],
    )


def make_sample_developer(revised: bool = False) -> DeveloperSolution:
    return DeveloperSolution(
        solution_overview=(
            "Hardened Modular Monolith with Pydantic validation and RBAC."
            if revised
            else "Modular Monolith for Student Management System."
        ),
        architecture_design="React SPA -> FastAPI REST API -> SQLAlchemy ORM -> PostgreSQL",
        components=["AuthService", "StudentService", "EnrollmentService", "AdminDashboard"],
        database_schema=(
            "CREATE TABLE users (id UUID PRIMARY KEY, email VARCHAR(255) UNIQUE NOT NULL, role VARCHAR(32) NOT NULL);\n"
            "CREATE TABLE students (id UUID PRIMARY KEY, user_id UUID REFERENCES users(id), full_name VARCHAR(255) NOT NULL);"
        ),
        api_specifications=[
            {
                "method": "POST",
                "path": "/api/students",
                "purpose": "Create student profile (Admin only)",
                "request_summary": "StudentCreate JSON",
                "response_summary": "201 Created StudentOut",
            }
        ],
        code_artifacts=[
            {
                "filename": "auth.py",
                "language": "python",
                "purpose": "RBAC dependency",
                "code": "def require_admin(user):\n    if user.role != 'admin': raise PermissionError('Forbidden')",
            }
        ],
        implementation_steps=["Run migrations", "Start FastAPI", "Start React frontend"],
        security_and_reliability=(
            ["Argon2 password hashing", "Pydantic strict validation", "Rate limiting"]
            if revised
            else ["JWT auth"]
        ),
        changes_addressed=["Added Argon2 hashing and strict Pydantic input validation"] if revised else [],
    )


def make_sample_final_report(approved: bool = True) -> FinalConsolidatedReport:
    return FinalConsolidatedReport(
        title="Student Management System Architecture",
        executive_summary="Complete architecture, schema, API spec, and implementation plan.",
        consolidated_markdown="# Student Management System\n\n## Executive Summary\nReady for implementation.",
        key_decisions=["Modular monolith with FastAPI + PostgreSQL", "RBAC enforced at router level"],
        agent_contributions={
            "Manager": "Decomposed problem and consolidated final report.",
            "Researcher": "Identified FERPA/PII constraints and stack trade-offs.",
            "Planner": "Sequenced 2-phase roadmap.",
            "Developer": "Authored DDL, API specs, and RBAC module.",
            "Critic": "Evaluated solution quality and security.",
        },
        quality_verdict="Approved by Critic." if approved else "Completed with warnings after max revisions.",
        warnings=[] if approved else ["Max revision attempts reached without Critic approval."],
    )


@pytest.fixture()
def temp_db_session_factory(tmp_path):
    """Provide an isolated SQLite test database and sessionmaker."""
    db_file = tmp_path / "test_warroom.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
    yield factory
    engine.dispose()
