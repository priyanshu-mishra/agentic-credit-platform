"""Structured research report contracts: claims, verification, revisions.

Numbers shown to users come from ``calculations`` (kernel output attached by the verifier),
never from model-written text. ``statement`` text is draft prose that the verifier checks.
"""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from aegis.contracts.metrics import MetricName, WarningCode

_Frozen = ConfigDict(frozen=True, extra="forbid")

ISSUER_ID = r"^[A-Z][A-Z0-9]{1,9}$"
CALCULATION_ID = r"^calc_[0-9a-f]{64}$"
EVIDENCE_ID = r"^evd_[0-9a-f]{64}$"
CLAIM_ID = r"^[a-z0-9][a-z0-9_-]{0,47}$"

ReportState = Literal["draft", "verified", "rejected", "published"]
PeriodBasis = Literal["latest", "LTM", "FY"]


class MetricClaim(BaseModel):
    """One issuer, one metric, one period, backed by exactly one kernel calculation."""

    model_config = _Frozen

    kind: Literal["metric"] = "metric"
    claim_id: str = Field(pattern=CLAIM_ID)
    issuer_id: str = Field(pattern=ISSUER_ID)
    metric: MetricName
    period_label: str = Field(min_length=2, max_length=24)
    calculation_id: str = Field(pattern=CALCULATION_ID)
    statement: str = Field(min_length=1, max_length=400)


class ComparisonClaim(BaseModel):
    """A cross-issuer statement; every number in it must trace to a listed calculation."""

    model_config = _Frozen

    kind: Literal["comparison"] = "comparison"
    claim_id: str = Field(pattern=CLAIM_ID)
    metric: MetricName
    issuer_ids: tuple[Annotated[str, Field(pattern=ISSUER_ID)], ...] = Field(min_length=2)
    period_basis: PeriodBasis
    calculation_ids: tuple[Annotated[str, Field(pattern=CALCULATION_ID)], ...] = Field(min_length=2)
    supporting_claim_ids: tuple[Annotated[str, Field(pattern=CLAIM_ID)], ...] = ()
    statement: str = Field(min_length=1, max_length=600)


Claim = Annotated[MetricClaim | ComparisonClaim, Field(discriminator="kind")]


class CalculationSummary(BaseModel):
    """Kernel output for one calculation, attached by the verifier (not by a model)."""

    model_config = _Frozen

    calculation_id: str = Field(pattern=CALCULATION_ID)
    issuer_id: str
    metric: MetricName
    period_label: str
    output: Decimal | None
    unit: str
    warnings: tuple[WarningCode, ...]
    evidence_ids: tuple[str, ...]


class Report(BaseModel):
    model_config = _Frozen

    run_id: str
    question: str
    as_of: datetime
    issuer_ids: tuple[str, ...]
    summary: str = Field(max_length=1200)
    claims: tuple[Claim, ...]
    assumptions: tuple[str, ...] = ()
    warnings: tuple[str, ...] = ()
    comparability_notes: tuple[str, ...] = ()


CheckName = Literal[
    "calculation_exists",
    "calculation_matches_claim",
    "within_as_of",
    "recompute_matches",
    "numbers_in_text_traced",
    "evidence_exists",
    "required_warnings_present",
    "comparability_disclosed",
    "claim_references_valid",
]


class VerificationCheck(BaseModel):
    model_config = _Frozen

    check: CheckName
    claim_id: str | None
    passed: bool
    hard: bool = True  # hard failures block publication
    detail: str = Field(max_length=500)


class VerificationResult(BaseModel):
    model_config = _Frozen

    passed: bool  # no hard failure
    checks: tuple[VerificationCheck, ...]
    repair_cycle: int = Field(ge=0, le=2)


class ReportRevision(BaseModel):
    """Immutable. ``revision_hash`` = content hash of the canonical report + verification."""

    model_config = _Frozen

    revision_hash: str = Field(pattern=r"^rev_[0-9a-f]{64}$")
    run_id: str
    revision: int = Field(ge=1)
    report: Report
    calculations: dict[str, CalculationSummary]
    verification: VerificationResult
    state: ReportState
    created_at: datetime
