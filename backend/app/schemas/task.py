"""Pydantic v2 schemas for API contracts, SSE events, and structured agent outputs."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

TaskCategory = Literal[
    "Software Engineering",
    "Research",
    "Business",
    "Project Planning",
    "Data Analysis",
    "General Problem Solving",
]

TaskComplexity = Literal["low", "medium", "high", "auto"]

AgentName = Literal["Manager", "Researcher", "Planner", "Developer", "Critic", "System"]

AgentStatus = Literal[
    "idle",
    "pending",
    "running",
    "completed",
    "failed",
    "reviewing",
    "revising",
]

TaskStatus = Literal[
    "pending",
    "running",
    "completed",
    "completed_with_warnings",
    "partially_completed",
    "failed",
    "cancelled",
]


# ---------------------------------------------------------------------------
# Structured Agent Output Schemas
# ---------------------------------------------------------------------------


class SubtaskItem(BaseModel):
    """Single decomposed subtask assigned to an agent."""

    id: str = Field(..., description="Short identifier such as ST-1")
    assigned_agent: Literal["Researcher", "Planner", "Developer", "Critic"]
    objective: str
    deliverable: str


class ManagerDecomposition(BaseModel):
    """Structured output of Manager Agent initial problem analysis."""

    task_title: str = Field(..., min_length=1, description="Concise title for the problem")
    problem_summary: str = Field(..., min_length=1)
    detected_category: str = Field(..., min_length=1)
    estimated_complexity: Literal["low", "medium", "high"]
    key_objectives: list[str] = Field(default_factory=list)
    subtasks: list[SubtaskItem] = Field(default_factory=list)
    success_criteria: list[str] = Field(default_factory=list)

    @field_validator("task_title", "problem_summary", "detected_category")
    @classmethod
    def require_non_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must not be blank.")
        return cleaned


class ResearchApproach(BaseModel):
    """Technical or strategic approach evaluated by Researcher."""

    name: str
    description: str
    pros: list[str] = Field(default_factory=list)
    cons: list[str] = Field(default_factory=list)


class ResearchFindings(BaseModel):
    """Structured output of Research Agent."""

    domain_overview: str
    requirements: list[str] = Field(default_factory=list)
    verified_facts: list[str] = Field(
        default_factory=list,
        description="Established technical facts or explicit prompt facts (not fabricated live web claims)",
    )
    assumptions: list[str] = Field(
        default_factory=list,
        description="Assumptions made where prompt details were unspecified",
    )
    constraints_and_challenges: list[str] = Field(default_factory=list)
    recommended_technologies: list[str] = Field(default_factory=list)
    technical_approaches: list[ResearchApproach] = Field(default_factory=list)
    risks: list[str] = Field(default_factory=list)


class PlanPhase(BaseModel):
    """Single actionable execution phase from Planner Agent."""

    phase_number: int
    name: str
    objective: str
    tasks: list[str] = Field(default_factory=list)
    dependencies: list[str] = Field(default_factory=list)
    completion_criteria: list[str] = Field(default_factory=list)


class PlannerStrategy(BaseModel):
    """Structured output of Planner Agent."""

    strategy_summary: str
    recommended_stack: list[str] = Field(default_factory=list)
    phases: list[PlanPhase] = Field(default_factory=list)
    priority_order: list[str] = Field(default_factory=list)
    potential_bottlenecks: list[str] = Field(default_factory=list)
    overall_completion_criteria: list[str] = Field(default_factory=list)


class ApiEndpointSpec(BaseModel):
    """API endpoint design produced by Developer Agent."""

    method: str
    path: str
    purpose: str
    request_summary: str = ""
    response_summary: str = ""


class CodeArtifact(BaseModel):
    """Code or schema snippet produced by Developer Agent."""

    filename: str
    language: str
    purpose: str
    code: str


class DeveloperSolution(BaseModel):
    """Structured output of Developer Agent."""

    solution_overview: str
    architecture_design: str
    components: list[str] = Field(default_factory=list)
    database_schema: str = Field(
        default="",
        description="Detailed SQL/ORM schema or data model if applicable to the problem",
    )
    api_specifications: list[ApiEndpointSpec] = Field(default_factory=list)
    code_artifacts: list[CodeArtifact] = Field(default_factory=list)
    implementation_steps: list[str] = Field(default_factory=list)
    security_and_reliability: list[str] = Field(default_factory=list)
    changes_addressed: list[str] = Field(
        default_factory=list,
        description="Specific Critic issues addressed during this revision (empty on initial pass)",
    )


class CriticEvaluation(BaseModel):
    """Structured independent QA evaluation from Critic Agent."""

    approved: bool
    score: int = Field(..., ge=0, le=100)
    issues: list[str] = Field(default_factory=list)
    suggestions: list[str] = Field(default_factory=list)
    security_findings: list[str] = Field(default_factory=list)
    missing_requirements: list[str] = Field(default_factory=list)
    summary: str


class FinalConsolidatedReport(BaseModel):
    """Final consolidated report synthesized by Manager Agent."""

    title: str
    executive_summary: str
    problem_analysis: str = ""
    proposed_solution: str = ""
    architecture: str = ""
    implementation_details: str = ""
    critic_evaluation: str = ""
    revision_history_summary: str = ""
    final_score: int = Field(default=0, ge=0, le=100)
    approval_status: Literal["approved", "approved_with_revisions", "not_approved"] = "not_approved"
    remaining_recommendations: list[str] = Field(default_factory=list)
    consolidated_markdown: str = Field(
        default="",
        description="Concise, structured Markdown report summarizing all agent findings without duplicating full code blobs",
    )
    key_decisions: list[str] = Field(default_factory=list)
    agent_contributions: dict[str, str] = Field(default_factory=dict)
    quality_verdict: str = ""
    warnings: list[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Real-time Event Schema
# ---------------------------------------------------------------------------


class WarroomEvent(BaseModel):
    """Consistent event schema sent over SSE and persisted in agent_logs."""

    event_id: str
    task_id: str
    agent_name: str
    event_type: str
    status: str
    message: str
    timestamp: datetime
    output: Optional[dict[str, Any]] = None


# ---------------------------------------------------------------------------
# REST API Request & Response Schemas
# ---------------------------------------------------------------------------


class TaskCreateRequest(BaseModel):
    """Payload to submit a new problem to WARROOM AI."""

    prompt: str = Field(..., min_length=10, max_length=12000)
    title: Optional[str] = Field(default=None, max_length=255)
    category: TaskCategory = "Software Engineering"
    complexity: TaskComplexity = "auto"

    @field_validator("prompt")
    @classmethod
    def strip_and_validate_prompt(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 10:
            raise ValueError("Problem prompt must contain at least 10 non-whitespace characters.")
        return cleaned


class AgentExecutionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    task_id: str
    agent_name: str
    iteration: int
    status: str
    current_activity: Optional[str] = None
    input_data: Optional[dict[str, Any]] = None
    output_data: Optional[dict[str, Any]] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    execution_time: Optional[float] = None
    token_usage: Optional[dict[str, Any]] = None
    error_message: Optional[str] = None


class AgentLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: str
    task_id: str
    agent_name: str
    event_type: str
    status: str
    message: str
    payload: Optional[dict[str, Any]] = None
    created_at: datetime


class CriticReviewResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    task_id: str
    iteration: int
    score: int
    approved: bool
    issues: list[str]
    suggestions: list[str]
    summary: str
    created_at: datetime


class RevisionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    task_id: str
    iteration: int
    previous_output: dict[str, Any]
    feedback: str
    revised_output: Optional[dict[str, Any]] = None
    changes_summary: Optional[str] = None
    created_at: datetime


class TaskSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    original_prompt: str
    category: str
    complexity: str
    status: str
    revision_count: int
    final_score: Optional[int] = None
    approved: Optional[bool] = None
    created_at: datetime
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    duration_seconds: Optional[float] = None


class TaskDetailResponse(TaskSummaryResponse):
    final_result: Optional[dict[str, Any]] = None
    error_message: Optional[str] = None
    token_usage: Optional[dict[str, Any]] = None
    executions: list[AgentExecutionResponse] = Field(default_factory=list)
    critic_reviews: list[CriticReviewResponse] = Field(default_factory=list)
    revisions: list[RevisionResponse] = Field(default_factory=list)


class TaskStatusResponse(BaseModel):
    task_id: str
    status: str
    revision_count: int
    approved: Optional[bool] = None
    final_score: Optional[int] = None
    error_message: Optional[str] = None
    agents: dict[str, AgentExecutionResponse] = Field(default_factory=dict)
    duration_seconds: Optional[float] = None


class TaskResultResponse(BaseModel):
    task_id: str
    title: str
    original_prompt: str
    category: str
    complexity: str
    status: str
    approved: Optional[bool] = None
    final_score: Optional[int] = None
    revision_count: int
    created_at: datetime
    completed_at: Optional[datetime] = None
    duration_seconds: Optional[float] = None
    token_usage: Optional[dict[str, Any]] = None
    final_result: Optional[dict[str, Any]] = None
    manager_analysis: Optional[dict[str, Any]] = None
    research_output: Optional[dict[str, Any]] = None
    planning_output: Optional[dict[str, Any]] = None
    developer_output: Optional[dict[str, Any]] = None
    critic_reviews: list[CriticReviewResponse] = Field(default_factory=list)
    revisions: list[RevisionResponse] = Field(default_factory=list)
    executions: list[AgentExecutionResponse] = Field(default_factory=list)


class HealthResponse(BaseModel):
    status: Literal["healthy", "degraded"]
    database: Literal["connected", "error"]
    gemini_configured: bool
    gemini_model: str
    active_tasks: int


class GeminiHealthResponse(BaseModel):
    configured: bool
    connected: bool
    model: str
    error_type: Optional[str] = None
    message: str
