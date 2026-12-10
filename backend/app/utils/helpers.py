"""Shared date/time and task formatting helpers."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional


def as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def calc_duration(start: Optional[datetime], end: Optional[datetime]) -> Optional[float]:
    s = as_utc(start)
    e = as_utc(end)
    if not s:
        return None
    ref_end = e or datetime.now(timezone.utc)
    return round(max(0.0, (ref_end - s).total_seconds()), 2)


def derive_title(prompt: str, requested_title: Optional[str]) -> str:
    if requested_title and requested_title.strip():
        return requested_title.strip()[:255]
    first_line = prompt.strip().splitlines()[0]
    if len(first_line) <= 72:
        return first_line
    return first_line[:69].rstrip() + "..."
