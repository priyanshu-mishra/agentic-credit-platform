"""Issuer, artifact, filing and fact contracts (immutable)."""

from __future__ import annotations

import re
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

AccountingStandard = Literal["us-gaap", "ifrs-full"]
Frequency = Literal["quarterly", "semiannual"]
ArtifactKind = Literal["sec_companyfacts", "sec_submissions"]
LeaseBasis = Literal["finance_leases_only", "all_leases", "unverified"]

_Frozen = ConfigDict(frozen=True, extra="forbid")


def _aware(value: datetime) -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("timestamp must be timezone-aware (UTC)")
    return value


class IssuerConfig(BaseModel):
    model_config = _Frozen

    issuer_id: str = Field(pattern=r"^[A-Z][A-Z0-9]{1,9}$")
    name: str
    cik: str = Field(pattern=r"^\d{10}$")
    lei: str | None = None
    country: str = Field(pattern=r"^[A-Z]{2}$")
    accounting_standard: AccountingStandard
    reporting_currency: str = Field(pattern=r"^[A-Z]{3}$")
    fiscal_year_end: str = Field(pattern=r"^\d{2}-\d{2}$")  # MM-DD
    frequency: Frequency
    entity_scope: str = "consolidated"
    allowed_forms: tuple[str, ...]


class ArtifactRecord(BaseModel):
    """A raw source response, stored byte-identical (gzipped on disk)."""

    model_config = _Frozen

    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")  # of the uncompressed bytes
    uri: str
    issuer_id: str
    kind: ArtifactKind
    fetched_at: datetime
    media_type: str
    byte_size: int = Field(ge=0)
    storage_key: str  # repo-relative path of the .gz file
    license_note: str

    _aware_fetched = field_validator("fetched_at")(_aware)

    @field_validator("uri")
    @classmethod
    def _https(cls, value: str) -> str:
        if not re.match(r"^https://(data|www)\.sec\.gov/", value):
            raise ValueError("artifact URI must be an allowlisted SEC https URL")
        return value


class FilingRecord(BaseModel):
    model_config = _Frozen

    accession: str = Field(pattern=r"^\d{10}-\d{2}-\d{6}$")
    issuer_id: str
    form: str
    accepted_at: datetime  # SEC acceptanceDateTime, UTC: determines availability
    filed_date: date
    artifact_sha256: str  # submissions artifact this came from

    _aware_accepted = field_validator("accepted_at")(_aware)


class FactRecord(BaseModel):
    """One reported XBRL value as filed. Never mutated; restatements are new facts."""

    model_config = _Frozen

    fact_id: str
    issuer_id: str
    taxonomy: str
    concept: str
    unit: str
    period_start: date | None  # None for instant facts
    period_end: date
    value: Decimal
    accession: str
    form: str
    available_at: datetime  # = filing.accepted_at
    artifact_sha256: str
    locator: str  # JSON pointer into the companyfacts artifact

    _aware_available = field_validator("available_at")(_aware)

    @property
    def is_instant(self) -> bool:
        return self.period_start is None

    @property
    def duration_days(self) -> int | None:
        if self.period_start is None:
            return None
        return (self.period_end - self.period_start).days + 1


class EvidenceRecord(BaseModel):
    model_config = _Frozen

    evidence_id: str
    fact_id: str
    artifact_sha256: str
    locator: str
    accession: str
    available_at: datetime


class SnapshotRecord(BaseModel):
    """Reproducible as-of view: which artifacts and normalizer produced a result."""

    model_config = _Frozen

    snapshot_id: str  # content_id("snp", {issuer, cutoff, manifest_hash, normalizer_version})
    issuer_id: str
    cutoff: datetime
    manifest_hash: str  # content hash of sorted artifact sha256s
    artifact_sha256s: tuple[str, ...]
    normalizer_version: str

    _aware_cutoff = field_validator("cutoff")(_aware)
