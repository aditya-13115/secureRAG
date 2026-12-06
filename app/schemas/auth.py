from __future__ import annotations

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    password: str = Field(min_length=1, max_length=256)


class SessionStatus(BaseModel):
    # False when APP_PASSWORD is unset (local development).
    required: bool
    signed_in: bool
