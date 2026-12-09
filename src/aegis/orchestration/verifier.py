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
from dataclasses import dataclass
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
    def aliases(self) -> dict[str, str]:
        """Lower-case names a writer uses for each run issuer: id and first name word.

        Words shared by two issuers (e.g. "deutsche") are dropped as ambiguous.
        """
        seen: dict[str, set[str]] = {}
        for issuer_id in self.issuer_ids:
            issuer = self.issuer(issuer_id)
            words = {issuer_id.lower()}
            if issuer is not None:
                words.add(re.split(r"[\s,.(]+", issuer.name.strip())[0].lower())
            for word in words:
                seen.setdefault(word, set()).add(issuer_id)
        return {w: next(iter(ids)) for w, ids in seen.items() if len(ids) == 1 and len(w) > 1}

    def latest_calculation_id(self, issuer_id: str, metric: str) -> str | None:
        """Newest period with a value for this metric at as_of."""
        result = self.result(issuer_id)
        if result is None:
            return None
        valued = [c for c in result.calculations if c.metric == metric and c.output is not None]
        return max(valued, key=lambda c: c.period_end).calculation_id if valued else None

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
    r"(?<![\w.])(-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?)\s*(x|bn|billion|mn|million|m)?\b"
)
_SCALE = {
    "bn": Decimal(10**9),
    "billion": Decimal(10**9),
    "mn": Decimal(10**6),
    "million": Decimal(10**6),
    "m": Decimal(10**6),
}
_ISO_DATE = re.compile(r"(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)")
_YEAR = re.compile(r"(?<![A-Za-z\d])(19\d{2}|20\d{2})(?!\d)")
_COUNT_NOUN = re.compile(
    r"\s*(?:periods?|issuers?|quarters?|years?|months?|metrics?|claims?|calculations?)\b"
)
_CCY_BEFORE = re.compile(r"\b([A-Z]{3})\s*$")
_FORBIDDEN = re.compile(
    r"%|\bper\s?cent\b|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|"
    r"twice|thrice|half|double|triple)\s+(?:times|x|turns|percent)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class Figure:
    value: Decimal
    tolerance: Decimal
    suffix: str | None
    decimals: int
    start: int
    currency: str | None  # ISO code written right before the figure, if any
    text: str  # as written (after normalisation), for messages


def _normalize(text: str) -> str:
    text = (
        text.replace("\N{MINUS SIGN}", "-").replace("\N{EN DASH}", " ").replace("\N{EM DASH}", " ")
    )
    text = _ISO_DATE.sub(" ", text)  # dates are checked for look-ahead separately
    text = re.sub(r"\b([A-Z]{3})(?=-?\d)", r"\1 ", text)  # "USD9.9bn" -> "USD 9.9bn"
    return re.sub(  # accounting negatives: "(2,100m)" -> "-2,100m"
        r"\((\d[\d,]*(?:\.\d+)?)(\s*(?:x|bn|billion|mn|million|m)?)\)", r"-\1\2", text
    )


def numbers_in(text: str) -> list[Figure]:
    """Every figure a reader would take as a number.

    Ignored: 4-digit years (checked for look-ahead instead), ISO dates, small counts followed by a
    count noun ("8 periods"), and digits glued to letters (FY2026, Q3, H1, 9M).
    """
    text = _normalize(text)
    found: list[Figure] = []
    for match in _NUMBER.finditer(text):
        raw, suffix = match.group(1), match.group(2)
        plain = raw.replace(",", "")
        decimals = len(plain.split(".")[1]) if "." in plain else 0
        value = Decimal(plain)
        if suffix is None and decimals == 0:
            if 1900 <= value <= 2100:
                continue
            if abs(value) < 13 and _COUNT_NOUN.match(text, match.end()):
                continue
        scale = _SCALE.get(suffix or "", Decimal(1))
        ccy = _CCY_BEFORE.search(text[max(0, match.start() - 5) : match.start()])
        found.append(
            Figure(
                value=value * scale,
                tolerance=Decimal(5) * Decimal(10) ** (-decimals - 1) * scale,
                suffix=suffix,
                decimals=decimals,
                start=match.start(),
                currency=ccy.group(1) if ccy else None,
                text=match.group(0).strip(),
            )
        )
    return found


def text_red_flags(text: str, as_of: datetime) -> list[str]:
    """Look-ahead years/dates and forms the verifier cannot trace (percentages, number words)."""
    flags = [f"forbidden form {m.group(0)!r}" for m in _FORBIDDEN.finditer(text)]
    flags += [
        f"date {m.group(0)} after as_of"
        for m in _ISO_DATE.finditer(text)
        if m.group(0) > as_of.date().isoformat()
    ]
    flags += [
        f"year {m.group(1)} after as_of"
        for m in _YEAR.finditer(_ISO_DATE.sub(" ", text))
        if int(m.group(1)) > as_of.year
    ]
    return flags


def _mentions(text: str, aliases: dict[str, str]) -> list[tuple[int, str]]:
    """(position, issuer_id) of each issuer mention, in text order."""
    found = [
        (m.start(), issuer)
        for alias, issuer in aliases.items()
        for m in re.finditer(rf"(?<![\w&]){re.escape(alias)}(?![\w&])", text, re.IGNORECASE)
    ]
    return sorted(found)


def _traced(
    text: str, summaries: list[CalculationSummary], aliases: dict[str, str] | None = None
) -> list[str]:
    """Figures in ``text`` that match no cited output.

    With several issuers cited, a figure only matches the calculation of the issuer named nearest
    before it, so values cannot be swapped between issuers.
    """
    multi = len({s.issuer_id for s in summaries}) > 1
    mentions = _mentions(_normalize(text), aliases or {}) if multi else []
    untraced: list[str] = []
    for fig in numbers_in(text):
        label = fig.text
        if fig.suffix == "x" and fig.decimals < 2:
            untraced.append(f"{label} (ratios need two decimals)")
            continue
        pool = summaries
        if multi:
            before = [issuer for pos, issuer in mentions if pos < fig.start]
            pool = [s for s in summaries if before and s.issuer_id == before[-1]]
        candidates = [
            s.output
            for s in pool
            if s.output is not None
            and (
                (fig.suffix == "x" and s.unit == "x")
                or (fig.suffix in _SCALE and s.unit != "x" and fig.currency in (None, s.unit))
                or fig.suffix is None
            )
        ]
        if not any(abs(fig.value - out) <= fig.tolerance for out in candidates):
            untraced.append(label)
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
            ) and summary.issuer_id in report.issuer_ids
            check(
                "calculation_matches_claim",
                claim.claim_id,
                matches,
                f"calc is {summary.issuer_id} {summary.metric} {summary.period_label}",
            )
            kernel_checks(summary, claim.claim_id)
            untraced = _traced(claim.statement, [summary]) + text_red_flags(
                claim.statement, report.as_of
            )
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
            outside = sorted(issuers - set(report.issuer_ids))
            if claim.period_basis == "FY":
                off_basis = [
                    f"{s.issuer_id} {s.period_label}"
                    for s in summaries
                    if not re.fullmatch(r"FY\d{4}", s.period_label)
                ]
            else:  # latest / LTM: each issuer's newest valued period at as_of
                off_basis = [
                    f"{s.issuer_id} {s.period_label}"
                    for s in summaries
                    if kernel.latest_calculation_id(s.issuer_id, s.metric) != s.calculation_id
                ]
            matches = (
                not wrong
                and not outside
                and not off_basis
                and issuers == set(claim.issuer_ids)
                and len(issuers) == len(summaries)
            )
            check(
                "calculation_matches_claim",
                claim.claim_id,
                matches,
                f"metric {claim.metric}, issuers {sorted(issuers)}, basis {claim.period_basis}"
                + (f"; wrong metric {wrong}" if wrong else "")
                + (f"; outside run scope {outside}" if outside else "")
                + (f"; not on {claim.period_basis} basis: {off_basis}" if off_basis else ""),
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
            untraced = _traced(claim.statement, summaries, kernel.aliases) + text_red_flags(
                claim.statement, report.as_of
            )
            check(
                "numbers_in_text_traced",
                claim.claim_id,
                not untraced,
                "all figures match the calculations"
                if not untraced
                else f"figures not in the cited calculations: {untraced}",
            )

    # Figures live in claim cards rendered from calculations; free text carries none.
    for label, text in [("summary", report.summary)] + [
        (f"assumption {i + 1}", t) for i, t in enumerate(report.assumptions)
    ]:
        problems = [f"figure {f.text}" for f in numbers_in(text)] + text_red_flags(
            text, report.as_of
        )
        check(
            "numbers_in_text_traced",
            None,
            not problems,
            f"{label}: no figures"
            if not problems
            else f"{label} must not state figures: {problems}",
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
