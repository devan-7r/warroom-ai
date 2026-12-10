"""Typed shared state definition for WARROOM AI LangGraph workflow."""

from __future__ import annotations

from typing import Any, Optional, TypedDict


class WarroomState(TypedDict):
    """Shared state passed across all LangGraph nodes in WARROOM AI."""

    task_id: str
    original_task: str
    task_category: str
    complexity: str
    manager_analysis: Optional[dict[str, Any]]
    research_output: Optional[dict[str, Any]]
    planning_output: Optional[dict[str, Any]]
    developer_output: Optional[dict[str, Any]]
    critic_output: Optional[dict[str, Any]]
    revision_feedback: Optional[str]
    iteration_count: int
    execution_status: str
    agent_logs: list[dict[str, Any]]
    revision_history: list[dict[str, Any]]
    final_result: Optional[dict[str, Any]]
    error_details: Optional[str]
    token_totals: dict[str, int]
