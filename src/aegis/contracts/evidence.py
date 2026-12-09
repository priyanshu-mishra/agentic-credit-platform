"""Evidence drilldown contract: metric -> calculation -> evidence -> fact -> artifact."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict

from aegis.contracts.financial import ArtifactRecord, EvidenceRecord, FactRecord, FilingRecord


class EvidenceDetail(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    evidence: EvidenceRecord
    fact: FactRecord
    filing: FilingRecord
    artifact: ArtifactRecord
    # SEC: https://www.sec.gov/Archives/edgar/data/<cik int>/<accession no dashes>/
    # ESEF: the owner-declared official source URL of the esef_facts artifact.
    source_url: str


def filing_index_url(cik: str, accession: str) -> str:
    return f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{accession.replace('-', '')}/"
