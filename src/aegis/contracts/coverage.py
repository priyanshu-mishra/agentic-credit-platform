"""Data coverage report contracts: what each issuer's as-of metrics are (and are not) built on."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from aegis.contracts.financial import Frequency
from aegis.contracts.metrics import MetricName, WarningCode

_Frozen = ConfigDict(frozen=True, extra="forbid")

CoverageSource = Literal["sec", "esef"]
LeaseBasis = Literal["finance_leases_only", "all_leases", "unverified"]


class IssuerCoverage(BaseModel):
    model_config = _Frozen

    issuer_id: str
    snapshot_id: str
    source: CoverageSource
    accounting_standard: str
    currency: str
    frequency: Frequency
    lease_basis: LeaseBasis
    periods_returned: int
    periods_complete: int  # periods where all six metrics are non-null
    null_counts: dict[MetricName, int]  # periods with a null value, per metric
    warning_counts: dict[WarningCode, int]  # metric values carrying each warning code
    latest_filing_accepted_at: datetime | None
    facts_considered: int
    facts_rejected: int
    rejection_reasons: dict[str, int]
    known_gaps: tuple[str, ...]


class CoverageReport(BaseModel):
    model_config = _Frozen

    as_of: datetime
    snapshot_ids: dict[str, str]  # issuer_id -> snapshot_id the report was generated from
    issuers: tuple[IssuerCoverage, ...]
    mixed_lease_basis: bool
    mixed_currency: bool
    mixed_frequency: bool
    comparability_notes: tuple[str, ...]
