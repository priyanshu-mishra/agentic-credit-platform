"""Load raw artifacts into the database: artifacts -> filings -> facts -> evidence.

Idempotent: every insert is ``ON CONFLICT DO NOTHING``. Fails closed when the same
accession carries conflicting acceptance times.
"""

from __future__ import annotations

import argparse
import importlib
import sys
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Protocol

from aegis.config import Settings
from aegis.contracts.financial import (
    ArtifactRecord,
    EvidenceRecord,
    FactRecord,
    FilingRecord,
    IssuerConfig,
)
from aegis.contracts.ids import content_id
from aegis.data.mapping import load_issuers
from aegis.data.normalize import (
    EsefParseError,
    parse_companyfacts,
    parse_esef_facts,
    parse_submissions,
)
from aegis.data.repository import Repository, create_repository


class LoaderError(RuntimeError):
    """Raised when raw data cannot be loaded safely."""


class RawStoreLike(Protocol):
    def records(self) -> tuple[ArtifactRecord, ...]: ...

    def read(self, sha256: str) -> bytes: ...


@dataclass(frozen=True)
class LoadReport:
    issuer_id: str
    artifacts_inserted: int
    filings_inserted: int
    facts_inserted: int
    evidence_inserted: int
    facts_parsed: int
    rejected: dict[str, int] = field(default_factory=dict)


def load_issuer(repo: Repository, store: RawStoreLike, issuer: IssuerConfig) -> LoadReport:
    repo.upsert_issuers([issuer])
    artifacts = [a for a in store.records() if a.issuer_id == issuer.issuer_id]
    artifacts_inserted = repo.insert_artifacts(artifacts)

    filings: dict[str, FilingRecord] = {}
    for art in (a for a in artifacts if a.kind == "sec_submissions"):
        for filing in parse_submissions(store.read(art.sha256), issuer, art.sha256):
            known = filings.get(filing.accession)
            if known is not None and known.accepted_at != filing.accepted_at:
                raise LoaderError(
                    f"conflicting accepted_at for accession {filing.accession}: "
                    f"{known.accepted_at.isoformat()} vs {filing.accepted_at.isoformat()}"
                )
            filings.setdefault(filing.accession, filing)

    facts: list[FactRecord] = []
    rejected: Counter[str] = Counter()
    for art in (a for a in artifacts if a.kind == "sec_companyfacts"):
        result = parse_companyfacts(store.read(art.sha256), issuer, art.sha256, filings)
        facts.extend(result.facts)
        rejected.update(result.rejected)

    # ESEF: one esef_facts artifact yields one filing plus its facts; esef_package
    # artifacts are stored (above) but never parsed for facts.
    for art in (a for a in artifacts if a.kind == "esef_facts"):
        try:
            filing, esef_result = parse_esef_facts(store.read(art.sha256), issuer, art.sha256)
        except EsefParseError as exc:
            raise LoaderError(f"esef_facts {art.sha256[:12]}: {exc}") from exc
        # No accepted_at conflict check: the accession embeds the facts sha, which covers it.
        filings.setdefault(filing.accession, filing)
        facts.extend(esef_result.facts)
        rejected.update(esef_result.rejected)

    filings_inserted = repo.insert_filings(list(filings.values()))
    facts_inserted = repo.insert_facts(facts)

    evidence = [
        EvidenceRecord(
            evidence_id=content_id("evd", {"fact_id": f.fact_id}),
            fact_id=f.fact_id,
            artifact_sha256=f.artifact_sha256,
            locator=f.locator,
            accession=f.accession,
            available_at=f.available_at,
        )
        for f in facts
    ]
    evidence_inserted = repo.insert_evidence(evidence)

    return LoadReport(
        issuer_id=issuer.issuer_id,
        artifacts_inserted=artifacts_inserted,
        filings_inserted=filings_inserted,
        facts_inserted=facts_inserted,
        evidence_inserted=evidence_inserted,
        facts_parsed=len(facts),
        rejected=dict(rejected),
    )


def _default_store() -> RawStoreLike:
    try:
        module = importlib.import_module("aegis.data.raw_store")
        factory = getattr(module, "default_store", None) or module.RawStore
        store: RawStoreLike = factory()
    except (ImportError, AttributeError) as exc:
        raise LoaderError(f"aegis.data.raw_store.RawStore is unavailable: {exc}") from exc
    return store


def load_main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="aegis load", description="Load raw artifacts into DB.")
    parser.add_argument("--issuer", nargs="+", help="issuer ids (default: all configured)")
    args = parser.parse_args(list(argv) if argv is not None else None)

    configured = {i.issuer_id: i for i in load_issuers()}
    wanted = args.issuer or sorted(configured)
    unknown = [i for i in wanted if i not in configured]
    if unknown:
        print(f"unknown issuer(s): {', '.join(unknown)}", file=sys.stderr)
        return 2

    try:
        store = _default_store()
        repo = create_repository(Settings(_env_file=".env"))
        try:
            for issuer_id in wanted:
                report = load_issuer(repo, store, configured[issuer_id])
                print(
                    f"{report.issuer_id}: artifacts+{report.artifacts_inserted} "
                    f"filings+{report.filings_inserted} facts+{report.facts_inserted} "
                    f"evidence+{report.evidence_inserted} parsed={report.facts_parsed} "
                    f"rejected={report.rejected}"
                )
        finally:
            repo.dispose()
    except LoaderError as exc:
        print(f"load failed: {exc}", file=sys.stderr)
        return 1
    return 0
