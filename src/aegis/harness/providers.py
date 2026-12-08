"""Model provider protocol and a deterministic fixture provider.

The fixture provider never calls a network or model and never fabricates output:
a request without an exact recorded fixture raises ``FixtureNotFoundError``.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping
from decimal import Decimal
from typing import Protocol

from pydantic import BaseModel, ConfigDict, Field


class ModelRequest(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    task: str = Field(min_length=1)
    prompt: str


class ModelUsage(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    input_tokens: int | None = Field(default=None, ge=0)
    output_tokens: int | None = Field(default=None, ge=0)
    # None means unknown cost; it is never silently treated as zero.
    cost_usd: Decimal | None = None


class ModelResponse(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    output: str
    usage: ModelUsage
    provider: str
    fixture_id: str | None = None


class ModelProvider(Protocol):
    name: str

    def complete(self, request: ModelRequest) -> ModelResponse: ...


class FixtureNotFoundError(LookupError):
    """No recorded fixture matches the request."""


def fixture_key(request: ModelRequest) -> str:
    canonical = json.dumps({"task": request.task, "prompt": request.prompt}, sort_keys=True)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


class FixtureModelProvider:
    """Returns recorded outputs keyed by exact request digest.

    Falling back to a per-task output is opt-in (``allow_task_fallback=True``) because it
    returns the same output for any prompt; it is meant for UI demos, not evaluations.
    """

    name = "fixture"

    def __init__(self, fixtures: Mapping[str, str], *, allow_task_fallback: bool = False) -> None:
        self._fixtures = dict(fixtures)
        self._allow_task_fallback = allow_task_fallback

    def complete(self, request: ModelRequest) -> ModelResponse:
        keys = [fixture_key(request)]
        if self._allow_task_fallback:
            keys.append(request.task)
        for key in keys:
            if key in self._fixtures:
                return ModelResponse(
                    output=self._fixtures[key],
                    # No model was called: zero tokens and zero cost are known facts here.
                    usage=ModelUsage(input_tokens=0, output_tokens=0, cost_usd=Decimal("0")),
                    provider=self.name,
                    fixture_id=key,
                )
        raise FixtureNotFoundError(f"no fixture for task {request.task!r}")
