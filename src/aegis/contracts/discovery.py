"""Contracts for dynamic public-data SEC EDGAR issuer discovery and opt-in ingest."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

_Frozen = ConfigDict(frozen=True, extra="forbid")

DirectorySource = Literal["sec_live_index", "curated_public_index"]
DiscoverIngestStatus = Literal[
    "previewed",
    "ingested",
    "already_tracked",
    "requires_sec_user_agent",
    "error",
]


class SecDirectoryEntry(BaseModel):
    """A public SEC EDGAR issuer entry returned by directory search."""

    model_config = _Frozen

    ticker: str
    name: str
    cik: str
    exchange: str
    sector: str
    already_tracked: bool = False
    source: DirectorySource = "curated_public_index"


class IssuerSearchResponse(BaseModel):
    """Ranked search results from the SEC EDGAR or curated public issuer directory."""

    model_config = _Frozen

    query: str
    source: DirectorySource
    results: tuple[SecDirectoryEntry, ...]


class DiscoverIngestRequest(BaseModel):
    """Opt-in request to ingest a discovered public SEC EDGAR issuer."""

    model_config = _Frozen

    ticker: str = Field(pattern=r"^[A-Z][A-Z0-9]{0,9}$")
    cik: str = Field(pattern=r"^[0-9]{1,10}$")
    name: str = Field(min_length=2, max_length=160)


class DiscoverIngestResponse(BaseModel):
    """Structured result of an opt-in SEC EDGAR discovery ingest request."""

    model_config = _Frozen

    issuer_id: str
    cik: str
    name: str
    status: DiscoverIngestStatus
    filings_loaded: int = Field(default=0, ge=0)
    facts_loaded: int = Field(default=0, ge=0)
    message: str
