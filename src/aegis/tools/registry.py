"""Tool registry with a policy gate. Model-caused problems become results, never exceptions."""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Literal, Protocol

from pydantic import BaseModel, ValidationError

from aegis.contracts.evidence import EvidenceDetail
from aegis.contracts.financial import ArtifactRecord, FactRecord, IssuerConfig, SnapshotRecord
from aegis.contracts.metrics import CalculationRecord
from aegis.harness.providers import ToolCall

Role = Literal["planner", "analyst", "synthesis"]


@dataclass(frozen=True)
class ToolContext:
    run_id: str
    role: Role
    as_of: datetime  # fixed by the run; the model can never pass or override it
    deadline: float  # time.monotonic() value
    issuer_ids: tuple[str, ...]  # scope: the only issuers this caller may touch


class ToolResult(BaseModel):
    call_id: str
    tool: str
    status: Literal["ok", "error", "rejected"]
    data: dict[str, Any] | None = None
    calculation_ids: tuple[str, ...] = ()
    evidence_ids: tuple[str, ...] = ()
    warnings: tuple[str, ...] = ()
    error: str | None = None
    duration_ms: int = 0


class ToolFailure(Exception):  # noqa: N818
    """Expected failure inside a tool (unknown issuer, no data): becomes status "error"."""


@dataclass(frozen=True)
class ToolOutput:
    data: dict[str, Any]
    calculation_ids: tuple[str, ...] = ()
    evidence_ids: tuple[str, ...] = ()
    warnings: tuple[str, ...] = ()


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    roles: frozenset[str]
    args: type[BaseModel]
    run: Callable[[Any, ToolContext], ToolOutput]
    # Declarations never expose as_of: it is injected from the context.
    declaration: dict[str, Any] = field(init=False)

    def __post_init__(self) -> None:
        object.__setattr__(
            self,
            "declaration",
            {
                "name": self.name,
                "description": self.description,
                "parameters": self.args.model_json_schema(),
            },
        )


class ToolRepository(Protocol):
    def get_issuer(self, issuer_id: str) -> IssuerConfig | None: ...

    def facts_for_issuer(self, issuer_id: str) -> tuple[FactRecord, ...]: ...

    def artifacts_for_issuer(self, issuer_id: str) -> tuple[ArtifactRecord, ...]: ...

    def insert_calculations(self, records: Any) -> int: ...

    def insert_snapshot(self, record: SnapshotRecord) -> int: ...

    def get_calculation(self, calculation_id: str) -> CalculationRecord | None: ...

    def get_evidence(self, evidence_id: str) -> EvidenceDetail | None: ...


class ToolRegistry:
    def __init__(self, specs: list[ToolSpec]) -> None:
        self._specs = {s.name: s for s in specs}

    def declarations(self, role: str) -> tuple[dict[str, Any], ...]:
        return tuple(s.declaration for s in self._specs.values() if role in s.roles)

    def invoke(self, call: ToolCall, ctx: ToolContext) -> ToolResult:
        start = time.perf_counter()

        def done(status: Literal["ok", "error", "rejected"], **kw: Any) -> ToolResult:
            ms = int((time.perf_counter() - start) * 1000)
            return ToolResult(call_id=call.id, tool=call.name, status=status, duration_ms=ms, **kw)

        spec = self._specs.get(call.name)
        if spec is None:
            return done("rejected", error=f"unknown tool {call.name!r}")
        if ctx.role not in spec.roles:
            return done("rejected", error=f"tool {call.name!r} not allowed for role {ctx.role!r}")
        if "as_of" in call.args:
            return done("rejected", error="as_of is fixed by the run and cannot be passed")
        if time.monotonic() >= ctx.deadline:
            return done("rejected", error="deadline exceeded")
        try:
            args = spec.args.model_validate(call.args)
        except ValidationError as exc:
            # Field names and messages only: input values are not echoed back.
            detail = "; ".join(
                f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in exc.errors()
            )
            return done("rejected", error=f"invalid arguments: {detail}")
        issuer_id = getattr(args, "issuer_id", None)
        if issuer_id is not None and issuer_id not in ctx.issuer_ids:
            return done(
                "rejected", error=f"issuer outside this task's scope {list(ctx.issuer_ids)}"
            )
        try:
            out = spec.run(args, ctx)
        except ToolFailure as exc:
            return done("error", error=str(exc))
        except Exception as exc:
            return done("error", error=f"tool failed: {type(exc).__name__}")
        return done(
            "ok",
            data=out.data,
            calculation_ids=out.calculation_ids,
            evidence_ids=out.evidence_ids,
            warnings=out.warnings,
        )


def build_registry(repo: ToolRepository) -> ToolRegistry:
    from aegis.tools.credit import credit_tools  # lazy: credit imports this module

    return ToolRegistry(credit_tools(repo))
