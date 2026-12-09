"""Run lifecycle, API request/response and SSE event contracts (docs/UI.md envelope)."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from aegis.contracts.report import ISSUER_ID, ReportRevision

_Frozen = ConfigDict(frozen=True, extra="forbid")

RUN_ID = r"^run_[0-9a-f]{32}$"
EVENT_SCHEMA_VERSION = 1

RunStatus = Literal[
    "queued",  # waiting for a worker (new run, or resume after an approval decision)
    "running",
    "waiting_approval",
    "cancel_requested",
    "cancelled",
    "failed",
    "rejected",
    "published",
]
TERMINAL_STATUSES: frozenset[str] = frozenset({"cancelled", "failed", "rejected", "published"})
ModelMode = Literal["fixture", "live"]
Decision = Literal["approve", "reject"]


def _aware(value: datetime) -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("timestamp must be timezone-aware")
    return value


class Budget(BaseModel):
    model_config = _Frozen

    max_model_calls: int = Field(default=24, ge=1, le=64)
    max_total_tokens: int = Field(default=150_000, ge=1_000, le=2_000_000)
    deadline_seconds: int = Field(default=300, ge=10, le=3_600)


class RunCreate(BaseModel):
    """POST /v1/runs body. The workflow is fixed to peer credit comparison for the demo."""

    model_config = _Frozen

    question: str = Field(min_length=3, max_length=2_000)
    issuer_ids: tuple[Annotated[str, Field(pattern=ISSUER_ID)], ...] = Field(
        min_length=1, max_length=5
    )
    as_of: datetime
    budget: Budget = Budget()

    _aware_as_of = field_validator("as_of")(_aware)


class RunRecord(BaseModel):
    model_config = _Frozen

    run_id: str = Field(pattern=RUN_ID)
    status: RunStatus
    workflow: Literal["peer_credit_comparison"] = "peer_credit_comparison"
    question: str
    issuer_ids: tuple[str, ...]
    as_of: datetime
    mode: ModelMode
    model: str | None  # provider model id in live mode; None in fixture mode
    budget: Budget
    created_at: datetime
    updated_at: datetime
    error: str | None = None
    current_revision_hash: str | None = None


class ApprovalRequest(BaseModel):
    """POST /v1/runs/{id}/approvals body; Idempotency-Key header required."""

    model_config = _Frozen

    revision_hash: str = Field(pattern=r"^rev_[0-9a-f]{64}$")
    decision: Decision
    reason: str = Field(default="", max_length=1_000)


class ApprovalRecord(BaseModel):
    model_config = _Frozen

    run_id: str
    revision_hash: str
    decision: Decision
    reason: str
    reviewer: str  # "owner" until auth exists (M5)
    decided_at: datetime


class RunDetail(BaseModel):
    """GET /v1/runs/{id}."""

    model_config = _Frozen

    run: RunRecord
    revision: ReportRevision | None
    approvals: tuple[ApprovalRecord, ...]
    last_seq: int


EventType = Literal[
    "run.started",
    "plan.created",
    "node.started",
    "node.completed",
    "tool.started",
    "tool.completed",
    "model.completed",
    "verification.completed",
    "artifact.created",
    "approval.required",
    "approval.recorded",
    "run.terminal",
]


class EventEnvelope(BaseModel):
    """One durable run event. SSE: ``id: seq``, ``event: type``, ``data: <envelope json>``.

    Payload shapes per type (all JSON objects; extra keys must be ignored by clients):
    - run.started: {mode, model, issuer_ids, as_of, budget}
    - plan.created: {plan: {...Plan}}
    - node.started / node.completed: {node, branch: issuer_id|null, duration_ms?, status?}
      node in plan|analyst|join|synthesis|verify|repair|approval|publish
    - tool.started: {call_id, tool, args, role, branch}
    - tool.completed: {call_id, tool, status, duration_ms, calculation_ids, evidence_ids,
      warnings, error|null, summary}
    - model.completed: {call_id, role, branch, provider, model, input_tokens|null,
      output_tokens|null, cost_usd|null, duration_ms, fixture_id|null}
    - verification.completed: {revision_hash, passed, repair_cycle, checks: [...]}
    - artifact.created: {kind: "report_revision", revision_hash, revision, state}
    - approval.required: {revision_hash}
    - approval.recorded: {revision_hash, decision, reason}
    - run.terminal: {status, error|null, revision_hash|null}
    """

    model_config = _Frozen

    schema_version: int = EVENT_SCHEMA_VERSION
    run_id: str
    seq: int = Field(ge=1)
    type: EventType
    ts: datetime
    payload: dict[str, Any]
