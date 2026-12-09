"""Structured outputs requested from models. Narrower than the published report contracts:
models never supply values, units, warnings or claim kinds; the system attaches those.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from aegis.contracts.metrics import MetricName
from aegis.contracts.report import CALCULATION_ID, CLAIM_ID, ISSUER_ID, PeriodBasis

_Out = ConfigDict(frozen=True, extra="forbid")


class PlanTask(BaseModel):
    model_config = _Out

    task_id: str = Field(pattern=CLAIM_ID)
    kind: Literal["analyze_issuer", "compare_issuers"]
    issuer_id: str | None = Field(default=None, pattern=ISSUER_ID)
    depends_on: list[str] = []


class PlanOutput(BaseModel):
    model_config = _Out

    issuer_ids: list[str] = Field(min_length=1, max_length=5)
    focus_metrics: list[MetricName] = Field(min_length=1, max_length=6)
    tasks: list[PlanTask] = Field(min_length=1, max_length=12)
    rationale: str = Field(max_length=600)


class AnalystClaimOut(BaseModel):
    model_config = _Out

    claim_id: str = Field(pattern=CLAIM_ID)
    metric: MetricName
    period_label: str = Field(min_length=2, max_length=24)
    calculation_id: str = Field(pattern=CALCULATION_ID)
    statement: str = Field(min_length=1, max_length=400)


class AnalystOutput(BaseModel):
    model_config = _Out

    issuer_id: str = Field(pattern=ISSUER_ID)
    claims: list[AnalystClaimOut] = Field(min_length=1, max_length=12)
    observations: list[Annotated[str, Field(max_length=300)]] = Field(default=[], max_length=6)


class ComparisonClaimOut(BaseModel):
    model_config = _Out

    claim_id: str = Field(pattern=CLAIM_ID)
    metric: MetricName
    issuer_ids: list[Annotated[str, Field(pattern=ISSUER_ID)]] = Field(min_length=2)
    period_basis: PeriodBasis
    calculation_ids: list[Annotated[str, Field(pattern=CALCULATION_ID)]] = Field(min_length=2)
    supporting_claim_ids: list[Annotated[str, Field(pattern=CLAIM_ID)]] = []
    statement: str = Field(min_length=1, max_length=600)


class SynthesisOutput(BaseModel):
    model_config = _Out

    summary: str = Field(max_length=1200)
    comparison_claims: list[ComparisonClaimOut] = Field(max_length=12)
    assumptions: list[str] = Field(default=[], max_length=8)


class RepairOutput(BaseModel):
    """Replacements for failed claims only (same claim_id), or ids to drop."""

    model_config = _Out

    metric_claims: list[AnalystClaimOut] = []
    comparison_claims: list[ComparisonClaimOut] = []
    drop_claim_ids: list[str] = []
    summary: str | None = Field(default=None, max_length=1200)


def response_schema(model: type[BaseModel]) -> dict[str, Any]:
    """JSON schema with ``$ref``s inlined (provider structured-output support varies)."""
    schema = model.model_json_schema()
    defs = schema.pop("$defs", {})

    def inline(node: Any) -> Any:
        if isinstance(node, dict):
            ref = node.get("$ref")
            if isinstance(ref, str):
                return inline(defs[ref.rsplit("/", 1)[-1]])
            return {k: inline(v) for k, v in node.items() if k != "title"}
        if isinstance(node, list):
            return [inline(v) for v in node]
        return node

    result: dict[str, Any] = inline(schema)
    return result
