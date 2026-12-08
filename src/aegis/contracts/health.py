"""Liveness and readiness contracts."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict


class HealthResponse(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    status: Literal["ok"]
    service: Literal["aegis-api"]
    version: str
    mode: Literal["fixture", "live"]
    synthetic_data: bool


class ReadinessChecks(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    database: Literal["ok"]
    migrations: Literal["at_head"]


class ReadinessResponse(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    status: Literal["ready"]
    checks: ReadinessChecks
