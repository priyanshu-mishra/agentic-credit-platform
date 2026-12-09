"""Model provider protocol, request/response types and a deterministic fixture provider.

The fixture provider never calls a network or model and never fabricates output:
a request without an exact recorded fixture raises ``FixtureNotFoundError``.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping
from decimal import Decimal
from pathlib import Path
from typing import Any, Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field

_Frozen = ConfigDict(frozen=True, extra="forbid")


class ToolCall(BaseModel):
    model_config = _Frozen

    id: str
    name: str
    args: dict[str, Any]
    signature: str | None = None  # provider's opaque thought signature (base64); echoed back


class Message(BaseModel):
    model_config = _Frozen

    role: Literal["user", "model", "tool"]
    text: str | None = None
    tool_calls: tuple[ToolCall, ...] = ()  # role "model": calls the model made
    tool_call_id: str | None = None  # role "tool": the call this answers
    tool_name: str | None = None
    tool_result: dict[str, Any] | None = None


class ModelRequest(BaseModel):
    model_config = _Frozen

    task: str = Field(min_length=1)  # e.g. "plan", "analyst", "synthesis", "repair"
    system: str
    messages: tuple[Message, ...]
    tools: tuple[dict[str, Any], ...] = ()  # {name, description, parameters} from the registry
    response_schema: dict[str, Any] | None = None  # JSON schema; output is JSON text
    temperature: float = 0.0


class ModelUsage(BaseModel):
    model_config = _Frozen

    input_tokens: int | None = Field(default=None, ge=0)
    output_tokens: int | None = Field(default=None, ge=0)
    # None means unknown cost; it is never silently treated as zero.
    cost_usd: Decimal | None = None


class ModelResponse(BaseModel):
    model_config = _Frozen

    text: str | None
    tool_calls: tuple[ToolCall, ...] = ()
    usage: ModelUsage
    provider: str
    model: str | None
    fixture_id: str | None = None
    duration_ms: int = Field(ge=0)


class ModelProvider(Protocol):
    @property
    def name(self) -> str: ...

    @property
    def model(self) -> str | None: ...

    def complete(self, request: ModelRequest) -> ModelResponse: ...


class ProviderError(RuntimeError):
    """The provider failed after bounded retries (message never contains credentials)."""


class FixtureNotFoundError(LookupError):
    """No recorded fixture matches the request."""


def fixture_key(request: ModelRequest) -> str:
    """sha256 of the canonical JSON of the whole request (every field affects the key)."""
    canonical = json.dumps(
        request.model_dump(mode="json"), sort_keys=True, separators=(",", ":"), ensure_ascii=True
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


class FixtureModelProvider:
    """Replays recorded responses keyed by the exact request digest."""

    name = "fixture"
    model: str | None = None

    def __init__(self, fixtures: Mapping[str, ModelResponse]) -> None:
        self._fixtures = dict(fixtures)

    @classmethod
    def from_file(cls, path: Path) -> FixtureModelProvider:
        if not path.exists():  # nothing recorded yet: every request fails honestly as not found
            return cls({})
        raw = json.loads(path.read_text(encoding="utf-8"))
        return cls({key: ModelResponse.model_validate(value) for key, value in raw.items()})

    def complete(self, request: ModelRequest) -> ModelResponse:
        key = fixture_key(request)
        try:
            return self._fixtures[key]
        except KeyError:
            raise FixtureNotFoundError(
                f"no fixture for task {request.task!r} (key {key[:12]})"
            ) from None
