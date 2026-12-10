"""Task orchestration and history service."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import Task, User
from app.repositories import TaskRepository
from app.schemas import (
    AgentExecutionResponse,
    AgentLogResponse,
    CriticReviewResponse,
    RevisionResponse,
    TaskCreateRequest,
    TaskDetailResponse,
    TaskResultResponse,
    TaskStatusResponse,
    TaskSummaryResponse,
)
from app.utils.event_bus import event_bus
from app.utils.helpers import calc_duration, derive_title
from app.workers.task_runner import task_runner


class TaskService:
    """Service coordinating task creation, queries, cancellation, retries, and deletion."""

    def __init__(self, db: Session) -> None:
        self.db = db
        self.repo = TaskRepository(db)

    def get_owned_task(self, task_id: str, current_user: User) -> Task:
        task = self.repo.get_owned_task(task_id, current_user.id)
        if not task:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
        return task

    @staticmethod
    def _to_summary(task: Task, *, include_duration: bool = False) -> TaskSummaryResponse:
        duration = (
            calc_duration(task.started_at or task.created_at, task.completed_at)
            if include_duration and (task.completed_at or task.status == "running")
            else None
        )
        return TaskSummaryResponse(
            id=task.id,
            title=task.title,
            original_prompt=task.original_prompt,
            category=task.category,
            complexity=task.complexity,
            status=task.status,
            revision_count=task.revision_count,
            final_score=task.final_score,
            approved=task.approved,
            created_at=task.created_at,
            started_at=task.started_at,
            completed_at=task.completed_at,
            duration_seconds=duration,
        )

    def create_task(self, payload: TaskCreateRequest, current_user: User) -> TaskSummaryResponse:
        task_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc)

        task = Task(
            id=task_id,
            user_id=current_user.id,
            title=derive_title(payload.prompt, payload.title),
            original_prompt=payload.prompt,
            category=payload.category,
            complexity=payload.complexity,
            status="pending",
            revision_count=0,
            created_at=now,
        )
        self.db.add(task)
        self.db.commit()
        self.db.refresh(task)

        task_runner.start_task(task_id, session_factory=SessionLocal)
        return self._to_summary(task)

    def list_tasks(
        self,
        current_user: User,
        *,
        category: Optional[str] = None,
        status_filter: Optional[str] = None,
        search: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[TaskSummaryResponse]:
        rows = self.repo.list_for_user(
            current_user.id,
            category=category,
            status_filter=status_filter,
            search=search,
            limit=limit,
            offset=offset,
        )
        return [self._to_summary(t, include_duration=True) for t in rows]

    def get_task_detail(self, task_id: str, current_user: User) -> TaskDetailResponse:
        task = self.get_owned_task(task_id, current_user)
        return TaskDetailResponse(
            id=task.id,
            title=task.title,
            original_prompt=task.original_prompt,
            category=task.category,
            complexity=task.complexity,
            status=task.status,
            revision_count=task.revision_count,
            final_score=task.final_score,
            approved=task.approved,
            created_at=task.created_at,
            started_at=task.started_at,
            completed_at=task.completed_at,
            duration_seconds=calc_duration(task.started_at or task.created_at, task.completed_at),
            final_result=task.final_result,
            error_message=task.error_message,
            token_usage=task.token_usage,
            executions=[AgentExecutionResponse.model_validate(e) for e in task.executions],
            critic_reviews=[CriticReviewResponse.model_validate(c) for c in task.critic_reviews],
            revisions=[RevisionResponse.model_validate(r) for r in task.revisions],
        )

    def get_task_status(self, task_id: str, current_user: User) -> TaskStatusResponse:
        task = self.get_owned_task(task_id, current_user)
        latest_by_agent: dict[str, AgentExecutionResponse] = {}
        for ex in self.repo.list_executions(task_id):
            latest_by_agent[ex.agent_name] = AgentExecutionResponse.model_validate(ex)

        return TaskStatusResponse(
            task_id=task.id,
            status=task.status,
            revision_count=task.revision_count,
            approved=task.approved,
            final_score=task.final_score,
            error_message=task.error_message,
            agents=latest_by_agent,
            duration_seconds=calc_duration(task.started_at or task.created_at, task.completed_at),
        )

    def get_task_logs(self, task_id: str, current_user: User) -> list[AgentLogResponse]:
        self.get_owned_task(task_id, current_user)
        return [AgentLogResponse.model_validate(entry) for entry in self.repo.list_logs(task_id)]

    def get_task_result(self, task_id: str, current_user: User) -> TaskResultResponse:
        task = self.get_owned_task(task_id, current_user)
        executions = [AgentExecutionResponse.model_validate(e) for e in task.executions]

        def _latest_output(agent_name: str, iteration_filter: Optional[int] = None) -> Optional[dict]:
            matches = [
                e
                for e in task.executions
                if e.agent_name == agent_name
                and e.status == "completed"
                and e.output_data is not None
                and (iteration_filter is None or e.iteration == iteration_filter)
            ]
            return matches[-1].output_data if matches else None

        return TaskResultResponse(
            task_id=task.id,
            title=task.title,
            original_prompt=task.original_prompt,
            category=task.category,
            complexity=task.complexity,
            status=task.status,
            approved=task.approved,
            final_score=task.final_score,
            revision_count=task.revision_count,
            created_at=task.created_at,
            completed_at=task.completed_at,
            duration_seconds=calc_duration(task.started_at or task.created_at, task.completed_at),
            token_usage=task.token_usage,
            final_result=task.final_result,
            manager_analysis=_latest_output("Manager", iteration_filter=0),
            research_output=_latest_output("Researcher"),
            planning_output=_latest_output("Planner"),
            developer_output=_latest_output("Developer"),
            critic_reviews=[CriticReviewResponse.model_validate(c) for c in task.critic_reviews],
            revisions=[RevisionResponse.model_validate(r) for r in task.revisions],
            executions=executions,
        )

    def cancel_task(self, task_id: str, current_user: User) -> dict[str, str]:
        task = self.get_owned_task(task_id, current_user)
        if task.status in {"completed", "completed_with_warnings", "failed", "cancelled"}:
            return {"task_id": task_id, "status": task.status, "message": "Task already finished."}

        cancelled = task_runner.cancel_task(task_id)
        if not cancelled and task.status in {"pending", "running"}:
            task.status = "cancelled"
            task.error_message = "Execution cancelled by user."
            task.completed_at = datetime.now(timezone.utc)
            self.db.commit()

        return {"task_id": task_id, "status": "cancelling", "message": "Cancellation requested."}

    def retry_finalization(self, task_id: str, current_user: User) -> dict[str, str]:
        task = self.get_owned_task(task_id, current_user)
        if task.status in {"completed", "completed_with_warnings"}:
            return {"task_id": task_id, "status": task.status, "message": "Final report already completed."}

        if task.status == "running":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Task is currently running.",
            )

        completed_agents = {
            e.agent_name for e in task.executions if e.status == "completed" and e.output_data is not None
        }
        required_agents = {"Manager", "Researcher", "Planner", "Developer", "Critic"}
        if not required_agents.issubset(completed_agents):
            missing = sorted(required_agents - completed_agents)
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Cannot retry finalization alone; missing completed upstream outputs for: "
                    f"{', '.join(missing)}"
                ),
            )

        task_runner.start_finalization_retry(task_id, session_factory=SessionLocal)
        return {
            "task_id": task_id,
            "status": "running",
            "message": "Retrying Manager final consolidation using preserved agent outputs.",
        }

    async def retry_failed_task(self, task_id: str, current_user: User) -> TaskSummaryResponse:
        task = self.get_owned_task(task_id, current_user)
        if not task_runner.acquire_launch_slot(task_id):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Task execution is already pending or running.",
            )

        try:
            if task.status in {"pending", "running"}:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Task execution is already pending or running.",
                )

            if task.status != "failed":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Only failed tasks can be retried (current status: {task.status}).",
                )

            self.repo.clear_run_artifacts(task_id)

            task.status = "pending"
            task.revision_count = 0
            task.final_score = None
            task.approved = None
            task.final_result = None
            task.error_message = None
            task.token_usage = None
            task.started_at = None
            task.completed_at = None
            self.db.commit()
            self.db.refresh(task)

            await event_bus.emit(
                self.db,
                task_id=task_id,
                agent_name="System",
                event_type="task_retry_started",
                status="pending",
                message="Retrying failed task with fresh multi-agent execution.",
            )
            task_runner.start_task(task_id, session_factory=SessionLocal)
        except HTTPException:
            raise
        except Exception as exc:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to reset task for retry.",
            ) from exc
        finally:
            task_runner.release_launch_slot(task_id)

        return self._to_summary(task)

    def delete_task(self, task_id: str, current_user: User) -> dict[str, object]:
        task = self.get_owned_task(task_id, current_user)
        if task_runner.is_running(task_id) or task.status in {"pending", "running"}:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot delete an active or running task. Cancel execution first.",
            )

        try:
            self.db.delete(task)
            self.db.commit()
        except Exception as exc:
            self.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to delete task from database.",
            ) from exc

        return {
            "task_id": task_id,
            "deleted": True,
            "message": "Task and associated execution history deleted.",
        }
