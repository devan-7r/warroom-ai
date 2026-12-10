"""User Pydantic v2 schemas."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    full_name: str
    email: str
    auth_provider: str
    picture_url: Optional[str] = None
    created_at: datetime
    last_login_at: Optional[datetime] = None
