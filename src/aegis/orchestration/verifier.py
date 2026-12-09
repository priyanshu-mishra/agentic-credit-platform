"""Deterministic report verification (no model). Hard failures block publication.

Checks every claim against the kernel recomputed at the run's as-of:
- the calculation exists and matches the claim's issuer/metric/period;
- recomputing the issuer's metrics at as_of reproduces the same calculation id (calculation ids
  are content hashes of inputs, formula and output, so presence proves an identical recompute);
- every evidence fact was available at as_of (no look-ahead);
- every number written in the claim text equals a referenced calculation within its rounding;
- currency amounts are never compared across currencies.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from datetime import datetime
from decimal import Decimal
from functools import cached_property
from typing import Protocol

from aegis.analytics.coverage import build_coverage, issuer_coverage, source_of
from aegis.analytics.pipeline import MetricsComputation, compute_issuer_metrics
from aegis.contracts.coverage import CoverageReport
from aegis.contracts.evidence import EvidenceDetail
from aegis.contracts.financial import ArtifactRecord, FactRecord, IssuerConfig
from aegis.contracts.metrics import CalculationRecord
from aegis.contracts.report import (
    CalculationSummary,
    CheckName,
    ComparisonClaim,
    MetricClaim,
    Report,
    VerificationCheck,
    VerificationResult,
)
from aegis.data.mapping import load_mapping

CURRENCY_METRICS = frozenset({"fcf_ltm", "liquidity_surplus"})
# Warning codes a reader must see; derived_period is routine and stays in the evidence drawer.
MATERIAL_WARNINGS = frozenset(
    {
        "missing_input",
        "nonpositive_denominator",
        "proxy_concept",
        "mixed_concepts",
        "restated",
        "lease_basis_unverified",
        "unexpected_sign",
        "ambiguous_fact",
        "inconsistent_basis",
    }
)


class KernelRepo(Protocol):
    def get_issuer(self, issuer_id: str) -> IssuerConfig | None: ...

    def facts_for_issuer(self, issuer_id: str) -> tuple[FactRecord, ...]: ...

    def artifacts_for_issuer(self, issuer_id: str) -> tuple[ArtifactRecord, ...]: ...

    def get_calculation(self, calculation_id: str) -> CalculationRecord | None: ...

    def get_evidence(self, evidence_id: str) -> EvidenceDetail | None: ...


class KernelView:
    """Kernel results for a set of issuers at one as-of, computed once per issuer."""

    def __init__(self, repo: KernelRepo, issuer_ids: Iterable[str], as_of: datetime) -> None:
        self.repo = repo
        self.as_of = as_of
        self.issuer_ids = tuple(issuer_ids)
        self._results: dict[str, MetricsComputation] = {}

    def issuer(self, issuer_id: str) -> IssuerConfig | None:
        return self.repo.get_issuer(issuer_id)

    def result(self, issuer_id: str) -> MetricsComputation | None:
        if issuer_id not in self._results:
            issuer = self.repo.get_issuer(issuer_id)
            if issuer is None:
                return None
            self._results[issuer_id] = compute_issuer_metrics(
                issuer,
                self.repo.facts_for_issuer(issuer_id),
                self.repo.artifacts_for_issuer(issuer_id),
                self.as_of,
                load_mapping(issuer),
            )
        return self._results[issuer_id]

    def calculation_ids(self, issuer_id: str) -> frozenset[str]:
        result = self.result(issuer_id)
        if result is None:
            return frozenset()
        return frozenset(c.calculation_id for c in result.calculations)

    @cached_property
    def coverage(self) -> CoverageReport:
        items = []
        for issuer_id in self.issuer_ids:
            issuer, result = self.issuer(issuer_id), self.result(issuer_id)
            if issuer is not None and result is not None:
                items.append(issuer_coverage(issuer, result, source_of(issuer)))
        return build_coverage(items, self.as_of)

    def summary(self, calculation_id: str) -> CalculationSummary | None:
        calc = self.repo.get_calculation(calculation_id)
        if calc is None:
            return None
        return CalculationSummary(
            calculation_id=calc.calculation_id,
            issuer_id=calc.issuer_id,
            metric=calc.metric,
            period_label=calc.period_label,
            output=calc.output,
            unit=calc.unit,
            warnings=calc.warnings,
            evidence_ids=calc.evidence_ids,
        )


# ----------------------------------------------------------------------- numbers in text

_NUMBER = re.compile(
    r"(?<![\w.\-])(-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?)\s*(x|bn|billion|mn|million|m)?\b"
)
_SCALE = {
    "bn": Decimal(10**9),
    "billion": Decimal(10**9),
    "mn": Decimal(10**6),
    "million": Decimal(10**6),
    "m": Decimal(10**6),
}


def numbers_in(text: str) -> list[tuple[Decimal, Decimal, str | None]]:
    """(value, tolerance, suffix) for each number a reader would take as a figure.

    Ignored: 4-digit years, bare integers below 13 (counts such as "8 periods"), digits glued to
    letters (FY2026, Q3, H1, 9M).
    """
    found: list[tuple[Decimal, Decimal, str | None]] = []
    for match in _NUMBER.finditer(text):
        raw, suffix = match.group(1), match.group(2)
        plain = raw.replace(",", "")
        decimals = len(plain.split(".")[1]) if "." in plain else 0
        value = Decimal(plain)
        if suffix is None and decimals == 0 and (abs(value) < 13 or 1900 <= value <= 2100):
            continue
        scale = _SCALE.get(suffix or "", Decimal(1))
        tolerance = Decimal(5) * Decimal(10) ** (-decimals - 1) * scale
        found.append((value * scale, tolerance, suffix))
    return found


def _traced(text: str, outputs: list[tuple[Decimal, str]]) -> list[str]:
    """Numbers in ``text`` that match no referenced output (ratio vs currency aware)."""
    untraced: list[str] = []
    for value, tolerance, suffix in numbers_in(text):
        candidates = [
            out
            for out, unit in outputs
            if (suffix == "x" and unit == "x")
            or (suffix in _SCALE and unit != "x")
            or suffix is None
        ]
        if not any(abs(value - out) <= tolerance for out in candidates):
            untraced.append(f"{value.normalize()}{suffix or ''}")
    return untraced


# ---------------------------------------------------------------------------- verifier


def verify(
    report: Report, kernel: KernelView, *, repair_cycle: int
) -> tuple[VerificationResult, dict[str, CalculationSummary]]:
    checks: list[VerificationCheck] = []
    calcs: dict[str, CalculationSummary] = {}

    def check(name: CheckName, claim_id: str | None, passed: bool, detail: str) -> None:
        checks.append(
            VerificationCheck(check=name, claim_id=claim_id, passed=passed, detail=detail[:500])
        )

    def load(calculation_id: str, claim_id: str) -> CalculationSummary | None:
        if calculation_id not in calcs:
            summary = kernel.summary(calculation_id)
            if summary is None:
                check("calculation_exists", claim_id, False, f"{calculation_id} not found")
                return None
            calcs[calculation_id] = summary
        return calcs[calculation_id]

    def kernel_checks(summary: CalculationSummary, claim_id: str) -> None:
        cid = summary.calculation_id
        reproduced = cid in kernel.calculation_ids(summary.issuer_id)
        status = "reproduced" if reproduced else "NOT reproduced"
        check("recompute_matches", claim_id, reproduced, f"{cid[:17]}… {status} at as_of")
        late, missing = [], []
        for evidence_id in summary.evidence_ids:
            detail = kernel.repo.get_evidence(evidence_id)
            if detail is None:
                missing.append(evidence_id[:17])
            elif detail.fact.available_at > report.as_of:
                late.append(f"{detail.fact.concept}@{detail.fact.available_at.isoformat()}")
        check(
            "evidence_exists",
            claim_id,
            not missing,
            f"{len(summary.evidence_ids)} evidence item(s)"
            + (f"; missing {missing}" if missing else ""),
        )
        check(
            "within_as_of",
            claim_id,
            not late,
            "all evidence available at as_of" if not late else f"after as_of: {late}",
        )

    ids = [c.claim_id for c in report.claims]
    duplicates = sorted({i for i in ids if ids.count(i) > 1})
    check(
        "claim_references_valid",
        None,
        not duplicates,
        "claim ids unique" if not duplicates else f"duplicate claim ids {duplicates}",
    )

    for claim in report.claims:
        if isinstance(claim, MetricClaim):
            summary = load(claim.calculation_id, claim.claim_id)
            if summary is None:
                continue
            check("calculation_exists", claim.claim_id, True, claim.calculation_id[:17] + "…")
            matches = (summary.issuer_id, summary.metric, summary.period_label) == (
                claim.issuer_id,
                claim.metric,
                claim.period_label,
            )
            check(
                "calculation_matches_claim",
                claim.claim_id,
                matches,
                f"calc is {summary.issuer_id} {summary.metric} {summary.period_label}",
            )
            kernel_checks(summary, claim.claim_id)
            outputs = [(summary.output, summary.unit)] if summary.output is not None else []
            untraced = _traced(claim.statement, outputs)
            check(
                "numbers_in_text_traced",
                claim.claim_id,
                not untraced,
                "all figures match the calculation"
                if not untraced
                else f"figures not in the calculation: {untraced}",
            )
        elif isinstance(claim, ComparisonClaim):
            summaries = [s for cid in claim.calculation_ids if (s := load(cid, claim.claim_id))]
            if len(summaries) != len(claim.calculation_ids):
                continue
            check("calculation_exists", claim.claim_id, True, f"{len(summaries)} calculations")
            wrong = [s.calculation_id[:17] for s in summaries if s.metric != claim.metric]
            issuers = {s.issuer_id for s in summaries}
            matches = not wrong and issuers == set(claim.issuer_ids)
            check(
                "calculation_matches_claim",
                claim.claim_id,
                matches,
                f"metric {claim.metric}, issuers {sorted(issuers)}"
                + (f"; wrong metric {wrong}" if wrong else ""),
            )
            for summary in summaries:
                kernel_checks(summary, claim.claim_id)
            unknown = [c for c in claim.supporting_claim_ids if c not in ids]
            check(
                "claim_references_valid",
                claim.claim_id,
                not unknown,
                "supporting claims exist" if not unknown else f"unknown claims {unknown}",
            )
            units = {s.unit for s in summaries}
            mixed_ccy = claim.metric in CURRENCY_METRICS and len(units) > 1
            check(
                "comparability_disclosed",
                claim.claim_id,
                not mixed_ccy,
                f"compares {claim.metric} across {sorted(units)}: amounts in different currencies "
                "are not comparable"
                if mixed_ccy
                else f"units {sorted(units)}",
            )
            outputs = [(s.output, s.unit) for s in summaries if s.output is not None]
            untraced = _traced(claim.statement, outputs)
            check(
                "numbers_in_text_traced",
                claim.claim_id,
                not untraced,
                "all figures match the calculations"
                if not untraced
                else f"figures not in the cited calculations: {untraced}",
            )

    untraced_summary = _traced(
        report.summary, [(s.output, s.unit) for s in calcs.values() if s.output is not None]
    )
    check(
        "numbers_in_text_traced",
        None,
        not untraced_summary,
        "summary figures traced"
        if not untraced_summary
        else f"summary figures not in any cited calculation: {untraced_summary}",
    )

    needed = sorted(
        {
            f"{s.issuer_id}: {w}"
            for s in calcs.values()
            for w in s.warnings
            if w in MATERIAL_WARNINGS
        }
    )
    absent = [w for w in needed if not any(w in line for line in report.warnings)]
    check(
        "required_warnings_present",
        None,
        not absent,
        f"{len(needed)} material warning(s) disclosed" if not absent else f"missing {absent}",
    )
    if kernel.coverage.mixed_lease_basis or kernel.coverage.mixed_currency:
        disclosed = bool(report.comparability_notes)
        check(
            "comparability_disclosed",
            None,
            disclosed,
            "comparability notes present" if disclosed else "mixed basis not disclosed",
        )

    passed = all(c.passed for c in checks if c.hard)
    return VerificationResult(passed=passed, checks=tuple(checks), repair_cycle=repair_cycle), calcs


def material_warnings(summaries: Iterable[CalculationSummary]) -> tuple[str, ...]:
    """Deterministic report warnings from kernel output (never written by a model)."""
    return tuple(
        sorted(
            {f"{s.issuer_id}: {w}" for s in summaries for w in s.warnings if w in MATERIAL_WARNINGS}
        )
    )
