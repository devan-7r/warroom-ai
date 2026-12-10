"""Async background task lifecycle manager with cancellation support."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from typing import Any, Callable, Optional

from app.database import SessionLocal
from app.models import Task
from app.orchestration.graph import run_finalization_only, run_warroom_workflow
from app.utils.event_bus import event_bus

logger = logging.getLogger(__name__)


class TaskRunner:
    """Manages active asyncio tasks for WARROOM executions independently of client connections."""

    def __init__(self) -> None:
        self._tasks: dict[str, asyncio.Task[Any]] = {}
        self._cancel_flags: dict[str, bool] = {}
        self._pending_starts: set[str] = set()

    @property
    def active_count(self) -> int:
        return sum(1 for t in self._tasks.values() if not t.done())

    def is_running(self, task_id: str) -> bool:
        """Return True if an active asyncio task or pending launch exists for task_id."""
        if task_id in self._pending_starts:
            return True
        bg_task = self._tasks.get(task_id)
        return bool(bg_task and not bg_task.done())

    def acquire_launch_slot(self, task_id: str) -> bool:
        """Atomically reserve a launch slot in the event loop to prevent duplicate retries."""
        if self.is_running(task_id):
            return False
        self._pending_starts.add(task_id)
        return True

    def release_launch_slot(self, task_id: str) -> None:
        self._pending_starts.discard(task_id)

    def is_cancelled(self, task_id: str) -> bool:
        return bool(self._cancel_flags.get(task_id, False))

    def start_task(
        self,
        task_id: str,
        *,
        session_factory=SessionLocal,
        llm_factory: Optional[Callable[[], Any]] = None,
    ) -> asyncio.Task[Any]:
        """Spawn a background asyncio Task for the given task_id."""
        self._cancel_flags[task_id] = False

        async def _runner() -> None:
            try:
                await run_warroom_workflow(
                    task_id=task_id,
                    session_factory=session_factory,
                    llm_factory=llm_factory,
                    cancel_check=lambda: self.is_cancelled(task_id),
                )
            except asyncio.CancelledError:
                logger.info("Task %s cancelled", task_id)
                with session_factory() as db:
                    task = db.get(Task, task_id)
                    if task and task.status not in {"completed", "completed_with_warnings", "failed"}:
                        task.status = "cancelled"
                        task.error_message = "Execution cancelled by user."
                        task.completed_at = datetime.now(timezone.utc)
                        db.commit()
                    await event_bus.emit(
                        db,
                        task_id=task_id,
                        agent_name="System",
                        event_type="task_cancelled",
                        status="failed",
                        message="Task execution was cancelled by user.",
                    )
            except Exception as exc:
                safe_error = str(exc) or type(exc).__name__
                logger.error("Task %s failed: %s", task_id, safe_error)
                with session_factory() as db:
                    task = db.get(Task, task_id)
                    if task:
                        task.status = "failed"
                        task.error_message = safe_error
                        task.completed_at = datetime.now(timezone.utc)
                        db.commit()
                    await event_bus.emit(
                        db,
                        task_id=task_id,
                        agent_name="System",
                        event_type="task_failed",
                        status="failed",
                        message=f"Execution failed: {safe_error}",
                        output={"error": safe_error},
                    )
            finally:
                self._tasks.pop(task_id, None)
                self._cancel_flags.pop(task_id, None)

        bg_task = asyncio.create_task(_runner(), name=f"warroom-{task_id}")
        self._tasks[task_id] = bg_task
        return bg_task

    def start_finalization_retry(
        self,
        task_id: str,
        *,
        session_factory=SessionLocal,
        llm_factory: Optional[Callable[[], Any]] = None,
    ) -> asyncio.Task[Any]:
        """Spawn a background asyncio Task to retry ONLY finalization from preserved DB outputs."""
        self._cancel_flags[task_id] = False

        async def _retry_runner() -> None:
            try:
                await run_finalization_only(
                    task_id=task_id,
                    session_factory=session_factory,
                    llm_factory=llm_factory,
                    cancel_check=lambda: self.is_cancelled(task_id),
                )
            except asyncio.CancelledError:
                logger.info("Finalization retry for task %s cancelled", task_id)
                with session_factory() as db:
                    task = db.get(Task, task_id)
                    if task and task.status not in {"completed", "completed_with_warnings", "partially_completed"}:
                        task.status = "partially_completed"
                        task.error_message = "Finalization retry cancelled by user."
                        task.completed_at = datetime.now(timezone.utc)
                        db.commit()
                    await event_bus.emit(
                        db,
                        task_id=task_id,
                        agent_name="System",
                        event_type="task_cancelled",
                        status="failed",
                        message="Finalization retry was cancelled by user.",
                    )
            except Exception as exc:
                safe_error = str(exc) or type(exc).__name__
                logger.error("Finalization retry for task %s failed: %s", task_id, safe_error)
                with session_factory() as db:
                    task = db.get(Task, task_id)
                    if task:
                        task.status = "partially_completed"
                        task.error_message = safe_error
                        task.completed_at = datetime.now(timezone.utc)
                        db.commit()
                    await event_bus.emit(
                        db,
                        task_id=task_id,
                        agent_name="Manager",
                        event_type="finalization_failed",
                        status="failed",
                        message=f"Finalization retry failed: {safe_error}",
                        output={"error": safe_error},
                    )
            finally:
                self._tasks.pop(task_id, None)
                self._cancel_flags.pop(task_id, None)

        bg_task = asyncio.create_task(_retry_runner(), name=f"warroom-retry-{task_id}")
        self._tasks[task_id] = bg_task
        return bg_task

    def cancel_task(self, task_id: str) -> bool:
        """Request cooperative and asyncio cancellation for a running task."""
        self._cancel_flags[task_id] = True
        bg_task = self._tasks.get(task_id)
        if bg_task and not bg_task.done():
            bg_task.cancel()
            return True
        return False


task_runner = TaskRunner()
