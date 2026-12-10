"""FastAPI REST & SSE routes for WARROOM AI tasks."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session
from sse_starlette.sse import EventSourceResponse

from app.core.dependencies import get_current_user, get_db
from app.database import SessionLocal
from app.models import User
from app.schemas import (
    AgentLogResponse,
    TaskCreateRequest,
    TaskDetailResponse,
    TaskResultResponse,
    TaskStatusResponse,
    TaskSummaryResponse,
)
from app.services import TaskService
from app.utils.event_bus import stream_task_events

router = APIRouter(prefix="/tasks", tags=["Tasks"])


@router.post("", response_model=TaskSummaryResponse, status_code=status.HTTP_201_CREATED)
async def create_task(
    payload: TaskCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskSummaryResponse:
    """Create a new WARROOM AI task and start background LangGraph execution."""
    return TaskService(db).create_task(payload, current_user)


@router.get("", response_model=list[TaskSummaryResponse])
def list_tasks(
    category: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TaskSummaryResponse]:
    """Return task execution history scoped to the authenticated user."""
    return TaskService(db).list_tasks(
        current_user,
        category=category,
        status_filter=status_filter,
        search=search,
        limit=limit,
        offset=offset,
    )


@router.get("/{task_id}", response_model=TaskDetailResponse)
def get_task(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskDetailResponse:
    """Return full task details including executions, critic reviews, and revisions."""
    return TaskService(db).get_task_detail(task_id, current_user)


@router.get("/{task_id}/status", response_model=TaskStatusResponse)
def get_task_status(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskStatusResponse:
    """Return current execution status and latest snapshot per agent."""
    return TaskService(db).get_task_status(task_id, current_user)


@router.get("/{task_id}/logs", response_model=list[AgentLogResponse])
def get_task_logs(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AgentLogResponse]:
    """Return chronological agent execution and communication logs for a task."""
    return TaskService(db).get_task_logs(task_id, current_user)


@router.get("/{task_id}/result", response_model=TaskResultResponse)
def get_task_result(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskResultResponse:
    """Return the consolidated final report and every contributing agent artifact."""
    return TaskService(db).get_task_result(task_id, current_user)


@router.get("/{task_id}/stream")
async def stream_task(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Stream real-time WarroomEvents via Server-Sent Events (SSE)."""
    TaskService(db).get_owned_task(task_id, current_user)
    return EventSourceResponse(stream_task_events(task_id, SessionLocal))


@router.post("/{task_id}/cancel")
async def cancel_task(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Request cancellation of a pending or running task."""
    return TaskService(db).cancel_task(task_id, current_user)


@router.post("/{task_id}/retry-finalization")
async def retry_task_finalization(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Retry ONLY Manager final consolidation when upstream agents already completed."""
    return TaskService(db).retry_finalization(task_id, current_user)


@router.post("/{task_id}/retry", response_model=TaskSummaryResponse)
async def retry_failed_task(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskSummaryResponse:
    """Retry a failed task from the beginning using its original configuration."""
    return await TaskService(db).retry_failed_task(task_id, current_user)


@router.delete("/{task_id}")
def delete_task(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Delete a non-running task and cascade-clean all associated execution records."""
    return TaskService(db).delete_task(task_id, current_user)
