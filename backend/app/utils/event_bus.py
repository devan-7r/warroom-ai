"""Thread-safe / asyncio-safe event bus for real-time SSE streaming and DB logging."""

from __future__ import annotations

import asyncio
import logging
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, AsyncGenerator, Optional

from sqlalchemy.orm import Session

from app.models import AgentLog, Task
from app.schemas import WarroomEvent

logger = logging.getLogger(__name__)

TERMINAL_EVENT_TYPES = {"final_result", "finalization_failed", "task_failed", "task_cancelled"}
TERMINAL_TASK_STATUSES = {
    "completed",
    "completed_with_warnings",
    "partially_completed",
    "failed",
    "cancelled",
}


class EventBus:
    """In-memory pub-sub fanout paired with SQLAlchemy AgentLog persistence."""

    def __init__(self) -> None:
        self._subscribers: dict[str, set[asyncio.Queue[WarroomEvent]]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def subscribe(self, task_id: str) -> asyncio.Queue[WarroomEvent]:
        queue: asyncio.Queue[WarroomEvent] = asyncio.Queue(maxsize=256)
        async with self._lock:
            self._subscribers[task_id].add(queue)
        return queue

    async def unsubscribe(self, task_id: str, queue: asyncio.Queue[WarroomEvent]) -> None:
        async with self._lock:
            subs = self._subscribers.get(task_id)
            if subs and queue in subs:
                subs.remove(queue)
            if subs is not None and len(subs) == 0:
                self._subscribers.pop(task_id, None)

    async def publish(self, event: WarroomEvent) -> None:
        async with self._lock:
            queues = list(self._subscribers.get(event.task_id, set()))
        for queue in queues:
            try:
                queue.put_nowait(event)
            except asyncio.QueueFull:
                logger.warning("SSE subscriber queue full for task %s; dropping oldest", event.task_id)
                try:
                    queue.get_nowait()
                    queue.put_nowait(event)
                except Exception:
                    pass

    def emit_sync(
        self,
        db: Session,
        *,
        task_id: str,
        agent_name: str,
        event_type: str,
        status: str,
        message: str,
        output: Optional[dict[str, Any]] = None,
        loop: Optional[asyncio.AbstractEventLoop] = None,
    ) -> WarroomEvent:
        """Persist an AgentLog record and publish the event to async SSE subscribers."""
        event = WarroomEvent(
            event_id=str(uuid.uuid4()),
            task_id=task_id,
            agent_name=agent_name,
            event_type=event_type,
            status=status,
            message=message,
            timestamp=datetime.now(timezone.utc),
            output=output,
        )
        log_row = AgentLog(
            event_id=event.event_id,
            task_id=task_id,
            agent_name=agent_name,
            event_type=event_type,
            status=status,
            message=message,
            payload=output,
            created_at=event.timestamp,
        )
        db.add(log_row)
        db.commit()

        if loop and loop.is_running():
            asyncio.run_coroutine_threadsafe(self.publish(event), loop)
        else:
            try:
                running_loop = asyncio.get_running_loop()
                running_loop.create_task(self.publish(event))
            except RuntimeError:
                pass
        return event

    async def emit(
        self,
        db: Session,
        *,
        task_id: str,
        agent_name: str,
        event_type: str,
        status: str,
        message: str,
        output: Optional[dict[str, Any]] = None,
    ) -> WarroomEvent:
        """Async wrapper to persist an AgentLog record and notify SSE subscribers."""
        event = WarroomEvent(
            event_id=str(uuid.uuid4()),
            task_id=task_id,
            agent_name=agent_name,
            event_type=event_type,
            status=status,
            message=message,
            timestamp=datetime.now(timezone.utc),
            output=output,
        )
        log_row = AgentLog(
            event_id=event.event_id,
            task_id=task_id,
            agent_name=agent_name,
            event_type=event_type,
            status=status,
            message=message,
            payload=output,
            created_at=event.timestamp,
        )
        db.add(log_row)
        db.commit()
        await self.publish(event)
        return event


event_bus = EventBus()


async def stream_task_events(
    task_id: str,
    session_factory,
) -> AsyncGenerator[dict[str, str], None]:
    """Yield SSE event dicts for a task, replaying DB history then streaming live events."""
    queue = await event_bus.subscribe(task_id)
    seen_ids: set[str] = set()
    is_terminal = False

    try:
        with session_factory() as db:
            task = db.get(Task, task_id)
            if not task:
                return

            historical_logs = (
                db.query(AgentLog)
                .filter(AgentLog.task_id == task_id)
                .order_by(AgentLog.id.asc())
                .all()
            )
            for row in historical_logs:
                seen_ids.add(row.event_id)
                evt = WarroomEvent(
                    event_id=row.event_id,
                    task_id=row.task_id,
                    agent_name=row.agent_name,
                    event_type=row.event_type,
                    status=row.status,
                    message=row.message,
                    timestamp=row.created_at,
                    output=row.payload,
                )
                yield {
                    "event": evt.event_type,
                    "id": evt.event_id,
                    "data": evt.model_dump_json(),
                }
                if evt.event_type in TERMINAL_EVENT_TYPES:
                    is_terminal = True

            if task.status in TERMINAL_TASK_STATUSES:
                is_terminal = True

        if is_terminal:
            return

        while True:
            try:
                evt = await asyncio.wait_for(queue.get(), timeout=15.0)
            except asyncio.TimeoutError:
                with session_factory() as db:
                    task = db.get(Task, task_id)
                    if task and task.status in TERMINAL_TASK_STATUSES:
                        break
                yield {"comment": "keepalive"}
                continue

            if evt.event_id in seen_ids:
                continue
            seen_ids.add(evt.event_id)

            yield {
                "event": evt.event_type,
                "id": evt.event_id,
                "data": evt.model_dump_json(),
            }
            if evt.event_type in TERMINAL_EVENT_TYPES:
                break
    finally:
        await event_bus.unsubscribe(task_id, queue)
