"""Calculation and metric contracts. Decimals serialize as strings in JSON."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict

_Frozen = ConfigDict(frozen=True, extra="forbid")

MetricName = Literal[
    "gross_leverage",
    "net_leverage",
    "fcf_ltm",
    "interest_coverage",
    "liquidity_ratio",
    "liquidity_surplus",
]

# Warning codes. Missing or invalid inputs yield null outputs, never zero.
# "mixed_concepts": a fallback (non-preferred) concept was used, so the definition may differ
# from other periods of the same series.
WarningCode = Literal[
    "missing_input",
    "nonpositive_denominator",
    "derived_period",
    "proxy_concept",
    "mixed_concepts",
    "restated",
    "lease_basis_unverified",
    "unexpected_sign",
    "ambiguous_fact",  # conflicting values accepted at the same instant: fail closed
    "inconsistent_basis",  # derivation would mix restated and unrestated pieces: fail closed
]


class CalculationInput(BaseModel):
    model_config = _Frozen

    name: str  # canonical item, e.g. "ebit_ltm"
    value: Decimal | None
    unit: str
    fact_ids: tuple[str, ...]
    concepts: tuple[str, ...]
    derivation: str | None = None  # e.g. "Q3 = 9M - H1"


class CalculationRecord(BaseModel):
    model_config = _Frozen

    calculation_id: str  # content_id("calc", formula_version+metric+issuer+period+inputs)
    issuer_id: str
    metric: MetricName
    period_end: date
    period_label: str  # e.g. "Q3 2026", "H1 FY2026", "FY2025"
    formula_version: str
    formula: str  # human-readable, e.g. "total_debt / (ebit_ltm + d_and_a_ltm)"
    inputs: tuple[CalculationInput, ...]
    output: Decimal | None
    unit: str  # "x" for ratios, ISO currency for amounts
    warnings: tuple[WarningCode, ...]
    evidence_ids: tuple[str, ...]


class MetricValue(BaseModel):
    model_config = _Frozen

    value: Decimal | None
    unit: str
    calculation_id: str
    warnings: tuple[WarningCode, ...]


class PeriodMetrics(BaseModel):
    model_config = _Frozen

    period_end: date
    period_label: str
    metrics: dict[MetricName, MetricValue]


class Coverage(BaseModel):
    model_config = _Frozen

    artifacts: tuple[str, ...]  # sha256 of artifacts used
    latest_filing_accepted_at: datetime | None
    facts_considered: int
    facts_rejected: int
    rejection_reasons: dict[str, int]
    notes: tuple[str, ...]


class IssuerMetrics(BaseModel):
    model_config = _Frozen

    issuer_id: str
    as_of: datetime
    currency: str
    frequency: Literal["quarterly", "semiannual", "annual"]
    lease_basis: Literal["finance_leases_only", "all_leases", "unverified"]
    formula_version: str
    periods: tuple[PeriodMetrics, ...]  # newest first, at most 8
    snapshot_id: str
    coverage: Coverage
