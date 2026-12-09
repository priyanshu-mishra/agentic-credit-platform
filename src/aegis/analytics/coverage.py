"""Data coverage report: pure functions over `compute_issuer_metrics` output.

Nothing here recomputes a ratio; it only counts and labels what the pipeline returned.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from collections.abc import Callable, Sequence
from datetime import UTC, datetime, timedelta
from typing import Protocol, get_args

from aegis.analytics.pipeline import MetricsComputation, compute_issuer_metrics
from aegis.contracts.coverage import CoverageReport, CoverageSource, IssuerCoverage
from aegis.contracts.financial import ArtifactRecord, FactRecord, IssuerConfig
from aegis.contracts.metrics import MetricName, WarningCode
from aegis.data.mapping import StandardMapping


class CoverageRepository(Protocol):
    def facts_for_issuer(self, issuer_id: str) -> tuple[FactRecord, ...]: ...

    def artifacts_for_issuer(self, issuer_id: str) -> tuple[ArtifactRecord, ...]: ...


# Days after which the latest filing counts as stale; annual reporters file once a year.
STALE_FILING_DAYS = {"quarterly": 200, "semiannual": 200, "annual": 400}

# Static, owner-recorded gaps per issuer. Source: M1 ingest findings for VOD (SEC companyfacts
# vs submissions history, observed at ingest); revisit when data is re-ingested.
STATIC_GAPS: dict[str, tuple[str, ...]] = {
    "VOD": (
        "SEC companyfacts coverage ends with filings dated 2025-11-14; later 6-K data absent",
        "601 facts from 2018 20-F rejected: accession absent from submissions history",
    ),
}

MappingLoader = Callable[[IssuerConfig], StandardMapping]


def source_of(issuer: IssuerConfig) -> CoverageSource:
    # From config, not loaded artifacts: an ESEF issuer with no data yet is still ESEF.
    return "esef" if "ESEF-AFR" in issuer.allowed_forms else "sec"


def issuer_coverage(
    issuer: IssuerConfig, result: MetricsComputation, source: CoverageSource
) -> IssuerCoverage:
    m = result.metrics
    metric_names: tuple[MetricName, ...] = get_args(MetricName)
    null_counts: dict[MetricName, int] = dict.fromkeys(metric_names, 0)
    warnings: Counter[WarningCode] = Counter()
    complete = 0
    for period in m.periods:
        period_complete = True
        for name in metric_names:
            value = period.metrics.get(name)
            if value is None or value.value is None:
                null_counts[name] += 1
                period_complete = False
            if value is not None:
                warnings.update(value.warnings)
        complete += period_complete

    gaps: list[str] = []
    if m.frequency == "annual":
        gaps.append("annual only (ESEF); no interim tagged data")
    if source == "esef":
        gaps.append("ESEF publication time is owner-declared, not a regulator timestamp")
    if not m.periods:
        gaps.append("no periods available at this as-of")
    latest = m.coverage.latest_filing_accepted_at
    stale_days = STALE_FILING_DAYS[m.frequency]
    if latest is not None and m.as_of - latest > timedelta(days=stale_days):
        gaps.append(
            f"latest filing older than {stale_days} days before as_of"
            f" (accepted {latest.date().isoformat()})"
        )
    gaps.extend(STATIC_GAPS.get(issuer.issuer_id, ()))

    return IssuerCoverage(
        issuer_id=issuer.issuer_id,
        snapshot_id=m.snapshot_id,
        source=source,
        accounting_standard=issuer.accounting_standard,
        currency=m.currency,
        frequency=m.frequency,
        lease_basis=m.lease_basis,
        periods_returned=len(m.periods),
        periods_complete=complete,
        null_counts=null_counts,
        warning_counts=dict(warnings),
        latest_filing_accepted_at=latest,
        facts_considered=m.coverage.facts_considered,
        facts_rejected=m.coverage.facts_rejected,
        rejection_reasons=dict(m.coverage.rejection_reasons),
        known_gaps=tuple(gaps),
    )


def build_coverage(items: Sequence[IssuerCoverage], as_of: datetime) -> CoverageReport:
    mixed_lease = len({i.lease_basis for i in items}) > 1
    mixed_ccy = len({i.currency for i in items}) > 1
    mixed_freq = len({i.frequency for i in items}) > 1
    notes: list[str] = []
    if mixed_lease:
        notes.append(
            "Lease basis of reported debt differs across issuers; leverage is not like-for-like."
        )
    if mixed_ccy:
        notes.append("Reporting currencies differ; amounts are never converted or combined.")
    if mixed_freq:
        notes.append("Reporting frequencies differ; compare peers on FY/LTM only.")
    return CoverageReport(
        as_of=as_of,
        snapshot_ids={i.issuer_id: i.snapshot_id for i in items},
        issuers=tuple(items),
        mixed_lease_basis=mixed_lease,
        mixed_currency=mixed_ccy,
        mixed_frequency=mixed_freq,
        comparability_notes=tuple(notes),
    )


def coverage_for_universe(
    repo: CoverageRepository,
    issuers: Sequence[IssuerConfig],
    as_of: datetime,
    mapping_loader: MappingLoader,
) -> CoverageReport:
    items: list[IssuerCoverage] = []
    for issuer in issuers:
        artifacts = repo.artifacts_for_issuer(issuer.issuer_id)
        result = compute_issuer_metrics(
            issuer,
            repo.facts_for_issuer(issuer.issuer_id),
            artifacts,
            as_of,
            mapping_loader(issuer),
        )
        items.append(issuer_coverage(issuer, result, source_of(issuer)))
    return build_coverage(items, as_of)


def _parse_as_of(raw: str) -> datetime:
    # Copy of cli._parse_as_of (cli.py is owned elsewhere).
    value = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    if value.tzinfo is None:
        raise ValueError("--as-of must include a timezone, e.g. 2026-11-30T00:00:00Z")
    if value > datetime.now(UTC):
        raise ValueError("--as-of cannot be in the future")
    return value


def format_text(report: CoverageReport) -> str:
    lines = [f"coverage as of {report.as_of.isoformat()}"]
    header = (
        f"{'issuer':<8}{'src':<5}{'std':<10}{'ccy':<5}{'freq':<11}{'lease':<21}"
        f"{'periods':>8}{'complete':>9}{'facts':>8}{'rejected':>9}  latest filing"
    )
    lines.append(header)
    for i in report.issuers:
        latest = (
            i.latest_filing_accepted_at.date().isoformat() if i.latest_filing_accepted_at else "-"
        )
        lines.append(
            f"{i.issuer_id:<8}{i.source:<5}{i.accounting_standard:<10}{i.currency:<5}"
            f"{i.frequency:<11}{i.lease_basis:<21}{i.periods_returned:>8}{i.periods_complete:>9}"
            f"{i.facts_considered:>8}{i.facts_rejected:>9}  {latest}"
        )
    for i in report.issuers:
        nulls = {k: v for k, v in i.null_counts.items() if v}
        lines.append(f"\n{i.issuer_id}  snapshot {i.snapshot_id}")
        lines.append(f"  null periods per metric: {nulls or 'none'}")
        lines.append(f"  warnings: {dict(sorted(i.warning_counts.items())) or 'none'}")
        if i.rejection_reasons:
            lines.append(f"  rejected: {i.rejection_reasons}")
        for gap in i.known_gaps:
            lines.append(f"  gap: {gap}")
    lines.append(
        "\ncomparability: "
        f"mixed_lease_basis={report.mixed_lease_basis} mixed_currency={report.mixed_currency}"
        f" mixed_frequency={report.mixed_frequency}"
    )
    lines.extend(f"  - {n}" for n in report.comparability_notes)
    return "\n".join(lines)


def coverage_main(argv: Sequence[str]) -> int:
    from aegis.config import Settings
    from aegis.data.mapping import load_mapping
    from aegis.data.repository import create_repository

    parser = argparse.ArgumentParser(prog="aegis coverage")
    parser.add_argument("--as-of", default=None, help="ISO-8601 with timezone (default: now, UTC)")
    parser.add_argument("--issuer", action="append", default=None, help="repeatable; default all")
    parser.add_argument("--json", action="store_true", help="emit JSON")
    args = parser.parse_args(list(argv))
    try:
        as_of = datetime.now(UTC) if args.as_of is None else _parse_as_of(args.as_of)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    repo = create_repository(Settings(_env_file=".env"))
    try:
        if args.issuer:
            selected: list[IssuerConfig] = []
            for issuer_id in args.issuer:
                found = repo.get_issuer(issuer_id)
                if found is None:
                    print(f"unknown issuer {issuer_id} (run `aegis load` first?)", file=sys.stderr)
                    return 2
                selected.append(found)
        else:
            selected = list(repo.list_issuers())
        report = coverage_for_universe(repo, selected, as_of, load_mapping)
    finally:
        repo.dispose()

    if args.json:
        print(json.dumps(report.model_dump(mode="json"), indent=2, sort_keys=True))
    else:
        print(format_text(report))
    return 0
