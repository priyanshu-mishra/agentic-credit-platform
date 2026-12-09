"""Contracts for paired single-agent vs multi-agent architecture benchmarks (M7)."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

_Frozen = ConfigDict(frozen=True, extra="forbid")
_ISSUER_RE = re.compile(r"^[A-Z][A-Z0-9]{1,9}$")

BenchmarkVariant = Literal["multi_agent_parallel", "single_agent_baseline"]
BenchmarkMode = Literal["live", "fixture"]


class BenchmarkRunRequest(BaseModel):
    """Input parameters for executing a paired architecture benchmark."""

    model_config = _Frozen

    issuer_ids: tuple[str, ...] = Field(
        default=("UPS", "VOD", "CMCSA"),
        min_length=1,
        max_length=5,
    )
    as_of: str = Field(
        default="2026-11-30T00:00:00Z",
        min_length=10,
        max_length=64,
    )
    question: str = Field(
        default="Compare leverage, interest coverage, and free cash flow across the peer group.",
        min_length=5,
        max_length=1000,
    )

    @field_validator("issuer_ids")
    @classmethod
    def _validate_issuer_ids(cls, value: tuple[str, ...]) -> tuple[str, ...]:
        normalized: list[str] = []
        seen: set[str] = set()
        for raw in value:
            ticker = raw.strip().upper()
            if not _ISSUER_RE.fullmatch(ticker):
                raise ValueError(f"invalid issuer_id: {raw!r}")
            if ticker not in seen:
                seen.add(ticker)
                normalized.append(ticker)
        if not normalized:
            raise ValueError("issuer_ids must contain at least one valid issuer")
        return tuple(normalized)

    @field_validator("as_of")
    @classmethod
    def _validate_as_of(cls, value: str) -> str:
        text = value.strip()
        try:
            datetime.fromisoformat(text.replace("Z", "+00:00"))
        except ValueError as exc:
            raise ValueError("as_of must be an ISO-8601 timestamp") from exc
        return text

    @field_validator("question")
    @classmethod
    def _validate_question(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("question must contain at least 5 non-whitespace characters")
        return cleaned


class VariantMetrics(BaseModel):
    """Measured runtime, token, and 9-check verification metrics for one architecture variant."""

    model_config = _Frozen

    variant: BenchmarkVariant
    mode: BenchmarkMode
    model: str | None
    wall_ms: int = Field(ge=0)
    model_calls: int = Field(ge=0)
    total_tokens: int = Field(ge=0)
    claims_count: int = Field(ge=0)
    checks_passed: int = Field(ge=0)
    checks_failed: int = Field(ge=0)
    hard_failures: int = Field(ge=0)
    repair_cycles: int = Field(ge=0)
    passed: bool


class PairedBenchmarkResult(BaseModel):
    """Side-by-side result of a paired multi-agent vs single-agent benchmark trial."""

    model_config = _Frozen

    benchmark_id: str
    created_at: datetime
    issuer_ids: tuple[str, ...]
    as_of: str
    question: str
    multi_agent: VariantMetrics
    single_agent: VariantMetrics
    latency_delta_ms: int
    token_delta: int
    verdict: str
    simulated: bool = True
    disclaimer: str | None = None
