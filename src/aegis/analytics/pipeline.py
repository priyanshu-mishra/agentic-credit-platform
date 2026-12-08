"""As-of issuer metrics: select facts available at the cutoff, build periods, compute metrics."""

from __future__ import annotations

from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime

from aegis.analytics.credit import FORMULA_VERSION, compute_period
from aegis.contracts.financial import ArtifactRecord, FactRecord, IssuerConfig, SnapshotRecord
from aegis.contracts.ids import canonical_json, content_id, sha256_hex
from aegis.contracts.metrics import (
    CalculationRecord,
    Coverage,
    IssuerMetrics,
    MetricValue,
    PeriodMetrics,
)
from aegis.data.mapping import StandardMapping
from aegis.data.normalize import NORMALIZER_VERSION
from aegis.data.periods import Resolver, periods_ending_on_or_before, select_as_of

MAX_PERIODS = 8
SEARCH_PERIODS = 16  # look back further so gaps at the front do not hide older data


@dataclass(frozen=True)
class MetricsComputation:
    metrics: IssuerMetrics
    calculations: tuple[CalculationRecord, ...]
    snapshot: SnapshotRecord


def compute_issuer_metrics(
    issuer: IssuerConfig,
    facts: Sequence[FactRecord],
    artifacts: Sequence[ArtifactRecord],
    as_of: datetime,
    mapping: StandardMapping,
) -> MetricsComputation:
    if as_of.tzinfo is None:
        raise ValueError("as_of must be timezone-aware")
    own_facts = [f for f in facts if f.issuer_id == issuer.issuer_id]
    view = select_as_of(own_facts, as_of)
    resolver = Resolver(issuer, mapping, view)

    # Artifacts the market could have had: fetched at any time, but only facts accepted by the
    # cutoff are used. Record the artifacts that supplied at least one selected fact.
    # Snapshot = facts artifacts that supplied a selected fact + the submissions artifacts that
    # supplied acceptance times. Mapping and formula version are part of the snapshot identity.
    used_shas = {s.fact.artifact_sha256 for s in view.selected.values()}
    own_artifacts = [a for a in artifacts if a.issuer_id == issuer.issuer_id]
    artifact_shas = tuple(
        sorted(
            a.sha256 for a in own_artifacts if a.sha256 in used_shas or a.kind == "sec_submissions"
        )
    )
    manifest_hash = sha256_hex("\n".join(artifact_shas).encode())
    mapping_hash = sha256_hex(canonical_json(mapping.model_dump(mode="json")).encode())
    snapshot = SnapshotRecord(
        snapshot_id=content_id(
            "snp",
            {
                "issuer_id": issuer.issuer_id,
                "cutoff": as_of.isoformat(),
                "manifest_hash": manifest_hash,
                "normalizer_version": NORMALIZER_VERSION,
                "formula_version": FORMULA_VERSION,
                "mapping_hash": mapping_hash,
            },
        ),
        issuer_id=issuer.issuer_id,
        cutoff=as_of,
        manifest_hash=manifest_hash,
        artifact_sha256s=artifact_shas,
        normalizer_version=NORMALIZER_VERSION,
    )

    periods: list[PeriodMetrics] = []
    calculations: list[CalculationRecord] = []
    for period in periods_ending_on_or_before(issuer, as_of.date(), SEARCH_PERIODS):
        if len(periods) >= MAX_PERIODS:
            break
        if not resolver.has_any_data(period):
            continue
        records = compute_period(
            resolver,
            period,
            issuer_id=issuer.issuer_id,
            currency=issuer.reporting_currency,
            lease_basis=mapping.lease_basis,
        )
        calculations.extend(records)
        periods.append(
            PeriodMetrics(
                period_end=period.end,
                period_label=period.label,
                metrics={
                    r.metric: MetricValue(
                        value=r.output,
                        unit=r.unit,
                        calculation_id=r.calculation_id,
                        warnings=r.warnings,
                    )
                    for r in records
                },
            )
        )

    rejected: Counter[str] = Counter()
    if view.ambiguous:
        rejected["ambiguous_same_acceptance"] = view.ambiguous
    # Count only what was knowable at the cutoff: totals must not reveal future filings.
    available = [f for f in own_facts if f.available_at <= as_of]
    other_ccy = sum(1 for f in available if f.unit != issuer.reporting_currency)
    notes = [
        f"Only facts accepted by SEC on or before {as_of.isoformat()} are used.",
        f"Amounts in {issuer.reporting_currency}; facts in other units are never combined"
        f" ({other_ccy} such facts ignored).",
    ]
    notes.append(
        "Leverage and coverage use reported EBITDA (operating profit + D&A as tagged);"
        " impairments and one-off items are not added back."
    )
    if mapping.lease_basis == "unverified":
        notes.append("Lease basis of reported debt is unverified; leverage is not comparable.")
    if view.latest_available_at is not None:
        notes.append(
            f"Latest filing in source data accepted {view.latest_available_at.isoformat()};"
            " later filings are not in this dataset."
        )
    coverage = Coverage(
        artifacts=artifact_shas,
        latest_filing_accepted_at=view.latest_available_at,
        facts_considered=len(available),
        facts_rejected=sum(rejected.values()),
        rejection_reasons=dict(rejected),
        notes=tuple(notes),
    )
    metrics = IssuerMetrics(
        issuer_id=issuer.issuer_id,
        as_of=as_of,
        currency=issuer.reporting_currency,
        frequency=issuer.frequency,
        lease_basis=mapping.lease_basis,
        formula_version=FORMULA_VERSION,
        periods=tuple(periods),
        snapshot_id=snapshot.snapshot_id,
        coverage=coverage,
    )
    return MetricsComputation(metrics=metrics, calculations=tuple(calculations), snapshot=snapshot)
