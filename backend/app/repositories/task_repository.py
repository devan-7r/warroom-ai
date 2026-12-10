"""Task and execution history persistence operations."""

from __future__ import annotations

from typing import Optional

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models import AgentExecution, AgentLog, CriticReview, Revision, Task


class TaskRepository:
    """Data-access layer for tasks and child execution records."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def get_by_id(self, task_id: str) -> Optional[Task]:
        return self.db.get(Task, task_id)

    def get_owned_task(self, task_id: str, user_id: str) -> Optional[Task]:
        task = self.db.get(Task, task_id)
        if not task or task.user_id != user_id:
            return None
        return task

    def list_for_user(
        self,
        user_id: str,
        *,
        category: Optional[str] = None,
        status_filter: Optional[str] = None,
        search: Optional[str] = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[Task]:
        query = self.db.query(Task).filter(Task.user_id == user_id)
        if category and category != "All":
            query = query.filter(Task.category == category)
        if status_filter and status_filter != "All":
            query = query.filter(Task.status == status_filter)
        if search and search.strip():
            pattern = f"%{search.strip()}%"
            query = query.filter(
                or_(Task.title.ilike(pattern), Task.original_prompt.ilike(pattern))
            )
        return query.order_by(Task.created_at.desc()).offset(offset).limit(limit).all()

    def list_executions(self, task_id: str) -> list[AgentExecution]:
        return (
            self.db.query(AgentExecution)
            .filter(AgentExecution.task_id == task_id)
            .order_by(AgentExecution.started_at.asc())
            .all()
        )

    def list_logs(self, task_id: str) -> list[AgentLog]:
        return (
            self.db.query(AgentLog)
            .filter(AgentLog.task_id == task_id)
            .order_by(AgentLog.id.asc())
            .all()
        )

    def clear_run_artifacts(self, task_id: str) -> None:
        self.db.query(AgentExecution).filter(AgentExecution.task_id == task_id).delete(synchronize_session=False)
        self.db.query(AgentLog).filter(AgentLog.task_id == task_id).delete(synchronize_session=False)
        self.db.query(CriticReview).filter(CriticReview.task_id == task_id).delete(synchronize_session=False)
        self.db.query(Revision).filter(Revision.task_id == task_id).delete(synchronize_session=False)
