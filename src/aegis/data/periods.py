"""As-of fact selection, fiscal calendars and canonical value resolution.

Two time axes are kept separate:

* the *period* a value describes (``period_start``/``period_end``), and
* when the market could first know it (``available_at`` = SEC acceptance time).

``select_as_of`` only ever looks at facts with ``available_at <= cutoff``; for each
(concept, unit, period) it takes the latest accepted value, flags earlier differing values
as restated, and drops the period if two values were accepted at the same instant
(ambiguous: fail closed rather than pick one arbitrarily).

Flows are resolved from year-to-date facts:

* discrete quarter/half: reported directly, else ``YTD(n) - YTD(n-1)`` (Q4/H2 = FY - YTD),
* LTM: ``YTD_cur + FY_prev - YTD_prev`` (at fiscal year end: the FY fact itself),
  falling back to the sum of discrete periods.

Stocks (instants) are period-end values and are never differenced. Missing data returns
``None``; it is never treated as zero.
"""

from __future__ import annotations

import calendar
from collections import defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field, replace
from datetime import date, datetime, timedelta
from decimal import Decimal, localcontext

from aegis.contracts.financial import FactRecord, IssuerConfig
from aegis.data.mapping import CanonicalItem, ItemMapping, StandardMapping

DATE_TOLERANCE_DAYS = 7  # 52/53-week calendars end within a few days of month end
PRECISION = 34  # decimal128; every addition/subtraction runs at this precision

FactKey = tuple[str, str, date | None, date]  # concept, unit, start, end


# --------------------------------------------------------------------------- as-of


@dataclass(frozen=True)
class Selected:
    fact: FactRecord
    restated: bool  # an earlier-accepted value for the same key differed


@dataclass(frozen=True)
class AsOfView:
    cutoff: datetime
    selected: dict[FactKey, Selected]
    not_yet_available: int
    ambiguous: int
    latest_available_at: datetime | None
    ambiguous_keys: frozenset[FactKey] = frozenset()
    available_count: int = 0


def _key(fact: FactRecord) -> FactKey:
    return (fact.concept, fact.unit, fact.period_start, fact.period_end)


def select_as_of(facts: Iterable[FactRecord], cutoff: datetime) -> AsOfView:
    if cutoff.tzinfo is None:
        raise ValueError("cutoff must be timezone-aware")
    groups: dict[FactKey, list[FactRecord]] = defaultdict(list)
    not_yet = 0
    latest: datetime | None = None
    for fact in facts:
        if fact.available_at > cutoff:
            not_yet += 1
            continue
        groups[_key(fact)].append(fact)
        if latest is None or fact.available_at > latest:
            latest = fact.available_at
    selected: dict[FactKey, Selected] = {}
    ambiguous_keys: set[FactKey] = set()
    for key, group in groups.items():
        newest_time = max(f.available_at for f in group)
        newest = [f for f in group if f.available_at == newest_time]
        if len({f.value for f in newest}) > 1:
            ambiguous_keys.add(key)
            continue
        # Same value from several artifacts/filings: pick deterministically, not by input order.
        chosen = min(newest, key=lambda f: (f.accession, f.artifact_sha256, f.fact_id))
        restated = any(f.value != chosen.value for f in group if f.available_at < newest_time)
        selected[key] = Selected(fact=chosen, restated=restated)
    return AsOfView(
        cutoff=cutoff,
        selected=selected,
        not_yet_available=not_yet,
        ambiguous=len(ambiguous_keys),
        latest_available_at=latest,
        ambiguous_keys=frozenset(ambiguous_keys),
        available_count=sum(len(g) for g in groups.values()),
    )


# ----------------------------------------------------------------------- calendar


_STEP_MONTHS = {"quarterly": 3, "semiannual": 6, "annual": 12}


def _step_months(frequency: str) -> int:
    """Months per native period. Unknown frequencies fail closed rather than default."""
    try:
        return _STEP_MONTHS[frequency]
    except KeyError:
        raise ValueError(f"unsupported reporting frequency: {frequency!r}") from None


def _per_year(frequency: str) -> int:
    return 12 // _step_months(frequency)


def _month_end(year: int, month: int) -> date:
    return date(year, month, calendar.monthrange(year, month)[1])


def _add_months(d: date, months: int) -> date:
    total = d.year * 12 + (d.month - 1) + months
    return _month_end(total // 12, total % 12 + 1)


@dataclass(frozen=True)
class FiscalPeriod:
    """A nominal fiscal quarter or half. ``fiscal_year`` = calendar year the FY ends in."""

    fiscal_year: int
    index: int  # quarter 1-4, half 1-2, or 1 for annual reporters
    frequency: str
    start: date
    end: date
    fy_start: date
    fy_end: date

    @property
    def is_fy_end(self) -> bool:
        return self.end == self.fy_end

    @property
    def label(self) -> str:
        if self.is_fy_end:
            return f"FY{self.fiscal_year}"
        prefix = "Q" if self.frequency == "quarterly" else "H"
        return f"{prefix}{self.index} FY{self.fiscal_year}"

    @property
    def ytd_label(self) -> str:
        if self.is_fy_end:
            return f"FY{self.fiscal_year}"
        months = self.index * _step_months(self.frequency)
        return f"{months}M FY{self.fiscal_year}"


def fiscal_period(issuer: IssuerConfig, fiscal_year: int, index: int) -> FiscalPeriod:
    month, day = (int(part) for part in issuer.fiscal_year_end.split("-"))
    fy_end = _month_end(fiscal_year, month)
    # Nominal month-end calendar; February ends on the 28th or 29th depending on the year.
    if not (fy_end.day == day or (month == 2 and day in (28, 29))):
        raise ValueError(f"{issuer.issuer_id}: fiscal_year_end must be a month end")
    fy_start = _add_months(fy_end, -12) + timedelta(days=1)
    step = _step_months(issuer.frequency)
    per_year = 12 // step
    if not 1 <= index <= per_year:
        raise ValueError(f"period index {index} out of range")
    end = _add_months(fy_end, -step * (per_year - index))
    start = _add_months(end, -step) + timedelta(days=1)
    return FiscalPeriod(
        fiscal_year=fiscal_year,
        index=index,
        frequency=issuer.frequency,
        start=start,
        end=end,
        fy_start=fy_start,
        fy_end=fy_end,
    )


def previous_period(issuer: IssuerConfig, period: FiscalPeriod) -> FiscalPeriod:
    if period.index > 1:
        return fiscal_period(issuer, period.fiscal_year, period.index - 1)
    per_year = _per_year(issuer.frequency)
    return fiscal_period(issuer, period.fiscal_year - 1, per_year)


def same_period_prior_year(issuer: IssuerConfig, period: FiscalPeriod) -> FiscalPeriod:
    return fiscal_period(issuer, period.fiscal_year - 1, period.index)


def periods_ending_on_or_before(issuer: IssuerConfig, last: date, count: int) -> list[FiscalPeriod]:
    """Nominal periods, newest first, whose end is on or before ``last``."""
    per_year = _per_year(issuer.frequency)
    fy = last.year + 1
    period = fiscal_period(issuer, fy, per_year)
    while period.end > last:
        period = previous_period(issuer, period)
    out = [period]
    while len(out) < count:
        out.append(previous_period(issuer, out[-1]))
    return out


# ------------------------------------------------------------------ canonical values


@dataclass(frozen=True)
class Value:
    """A canonical amount with full provenance."""

    value: Decimal
    fact_ids: tuple[str, ...]
    concepts: tuple[str, ...]
    warnings: frozenset[str] = field(default_factory=frozenset)
    derivation: str | None = None
    available_at: datetime | None = None  # set for single-fact values only

    def __add__(self, other: Value) -> Value:
        with localcontext() as ctx:
            ctx.prec = PRECISION
            total = self.value + other.value
        return Value(
            value=total,
            fact_ids=self.fact_ids + other.fact_ids,
            concepts=tuple(dict.fromkeys(self.concepts + other.concepts)),
            warnings=self.warnings | other.warnings,
            derivation=_join(self.derivation, other.derivation),
        )

    def __sub__(self, other: Value) -> Value:
        with localcontext() as ctx:
            ctx.prec = PRECISION
            total = self.value - other.value
        return Value(
            value=total,
            fact_ids=self.fact_ids + other.fact_ids,
            concepts=tuple(dict.fromkeys(self.concepts + other.concepts)),
            warnings=self.warnings | other.warnings,
            derivation=_join(self.derivation, other.derivation),
        )


def _join(a: str | None, b: str | None) -> str | None:
    parts = [p for p in (a, b) if p]
    return "; ".join(parts) if parts else None


def _near(a: date, b: date) -> bool:
    return abs((a - b).days) <= DATE_TOLERANCE_DAYS


def _consistent_basis(*pieces: Value) -> bool:
    """Pieces combined in one derivation must be reported on the same basis.

    The first restated piece shows that a new basis existed from its acceptance time ``t``.
    A piece last reported before ``t`` is presumed to be on the old basis, so combining it
    would mix recast and unrecast figures (e.g. LTM = YTD + FY_prev(old) - YTD_prev(recast)).
    Pieces accepted at or after ``t`` are presumed to be on the new basis.
    """
    restated_at = [p.available_at for p in pieces if "restated" in p.warnings and p.available_at]
    if not restated_at:
        return True
    basis_time = min(restated_at)
    return all(p.available_at is not None and p.available_at >= basis_time for p in pieces)


class Resolver:
    """Resolves canonical items for an issuer from an as-of view and a concept mapping."""

    def __init__(self, issuer: IssuerConfig, mapping: StandardMapping, view: AsOfView) -> None:
        self.issuer = issuer
        self.mapping = mapping
        self.currency = issuer.reporting_currency
        self._by_concept: dict[str, list[Selected]] = defaultdict(list)
        for (concept, unit, _start, _end), sel in view.selected.items():
            if unit == self.currency:  # never combine units
                self._by_concept[concept].append(sel)
        self._ambiguous: dict[str, list[tuple[date | None, date]]] = defaultdict(list)
        for concept, unit, start, end in view.ambiguous_keys:
            if unit == self.currency:
                self._ambiguous[concept].append((start, end))
        # Why a concept could not be resolved for a period end: "ambiguous_fact",
        # "inconsistent_basis". Surfaced as warnings by the metrics layer.
        self._problems: dict[tuple[str, date], set[str]] = defaultdict(set)

    def _matches(self, a_start: date | None, a_end: date, start: date | None, end: date) -> bool:
        if not _near(a_end, end):
            return False
        if start is None or a_start is None:
            return start is None and a_start is None
        return _near(a_start, start)

    # -- raw lookups -------------------------------------------------------------

    def _lookup(self, concept: str, start: date | None, end: date) -> Value | None:
        # An ambiguous fact in the window blocks the lookup: never fall back to a nearby fact.
        if any(
            self._matches(a_s, a_e, start, end) for a_s, a_e in self._ambiguous.get(concept, [])
        ):
            self._problems[(concept, end)].add("ambiguous_fact")
            return None
        matches = [
            s
            for s in self._by_concept.get(concept, [])
            if self._matches(s.fact.period_start, s.fact.period_end, start, end)
        ]
        if not matches:
            return None
        exact = [s for s in matches if s.fact.period_end == end and s.fact.period_start == start]
        pool = exact or matches
        if len(pool) > 1:
            return None  # several candidates within tolerance: refuse to guess
        sel = pool[0]
        return Value(
            value=sel.fact.value,
            fact_ids=(sel.fact.fact_id,),
            concepts=(concept,),
            warnings=frozenset({"restated"}) if sel.restated else frozenset(),
            available_at=sel.fact.available_at,
        )

    def _ytd(self, concept: str, period: FiscalPeriod) -> Value | None:
        return self._lookup(concept, period.fy_start, period.end)

    def _discrete(self, concept: str, period: FiscalPeriod) -> Value | None:
        direct = self._lookup(concept, period.start, period.end)
        if direct is not None:
            return direct
        if period.index == 1:
            return None
        current = self._ytd(concept, period)
        prior = self._ytd(concept, previous_period(self.issuer, period))
        if current is None or prior is None:
            return None
        if not _consistent_basis(current, prior):
            self._problems[(concept, period.end)].add("inconsistent_basis")
            return None
        prev_label = previous_period(self.issuer, period).ytd_label
        derived = current - prior
        return replace(
            derived,
            warnings=derived.warnings | {"derived_period"},
            derivation=f"{period.label} = {period.ytd_label} - {prev_label}",
        )

    def _ltm(self, concept: str, period: FiscalPeriod) -> Value | None:
        if period.is_fy_end:
            fy = self._ytd(concept, period)
            if fy is not None:
                return replace(fy, derivation=f"LTM {period.label} = {period.ytd_label}")
        else:
            current = self._ytd(concept, period)
            prior_period = same_period_prior_year(self.issuer, period)
            per_year = _per_year(self.issuer.frequency)
            prior_fy_end = fiscal_period(self.issuer, prior_period.fiscal_year, per_year)
            prior_ytd = self._ytd(concept, prior_period)
            prior_fy = self._ytd(concept, prior_fy_end)
            if current is not None and prior_ytd is not None and prior_fy is not None:
                if not _consistent_basis(current, prior_fy, prior_ytd):
                    self._problems[(concept, period.end)].add("inconsistent_basis")
                    return None  # the discrete-sum fallback would mix the same bases
                total = current + prior_fy - prior_ytd
                return replace(
                    total,
                    warnings=total.warnings | {"derived_period"},
                    derivation=(
                        f"LTM {period.label} = {period.ytd_label} + {prior_fy_end.ytd_label}"
                        f" - {prior_period.ytd_label}"
                    ),
                )
        # Fallback: sum of discrete periods over the trailing year.
        per_year = _per_year(self.issuer.frequency)
        parts: list[Value] = []
        cursor = period
        for _ in range(per_year):
            part = self._discrete(concept, cursor)
            if part is None:
                return None
            parts.append(part)
            cursor = previous_period(self.issuer, cursor)
        total = parts[0]
        for part in parts[1:]:
            total = total + part
        return replace(
            total,
            warnings=total.warnings | {"derived_period"},
            derivation=f"LTM {period.label} = sum of {per_year} discrete periods",
        )

    # -- canonical items ---------------------------------------------------------

    def _item(self, item: CanonicalItem) -> ItemMapping:
        return self.mapping.items[item]

    def _resolve(
        self,
        item: CanonicalItem,
        resolve_one: Callable[[str, FiscalPeriod], Value | None],
        period: FiscalPeriod,
    ) -> Value | None:
        mapping = self._item(item)
        for index, candidate in enumerate(mapping.candidates):
            parts = [resolve_one(concept, period) for concept in candidate.concepts]
            if any(p is None for p in parts):
                continue
            values = [p for p in parts if p is not None]
            total = values[0]
            for part in values[1:]:
                total = total + part
            if candidate.proxy:
                total = replace(total, warnings=total.warnings | {"proxy_concept"})
            if index > 0:
                # Not the preferred concept: the definition may differ from other periods.
                total = replace(total, warnings=total.warnings | {"mixed_concepts"})
            return total
        return None

    def problems(self, item: CanonicalItem, period: FiscalPeriod) -> frozenset[str]:
        """Reasons an item could not be resolved at this period (empty if merely missing)."""
        concepts = {c for cand in self._item(item).candidates for c in cand.concepts}
        found: set[str] = set()
        for concept in concepts:
            found |= self._problems.get((concept, period.end), set())
        return frozenset(found)

    def instant(self, item: CanonicalItem, period: FiscalPeriod) -> Value | None:
        if self._item(item).period != "instant":
            raise ValueError(f"{item} is not an instant item")
        return self._resolve(item, lambda c, p: self._lookup(c, None, p.end), period)

    def discrete(self, item: CanonicalItem, period: FiscalPeriod) -> Value | None:
        if self._item(item).period != "duration":
            raise ValueError(f"{item} is not a duration item")
        return self._resolve(item, self._discrete, period)

    def ltm(self, item: CanonicalItem, period: FiscalPeriod) -> Value | None:
        if self._item(item).period != "duration":
            raise ValueError(f"{item} is not a duration item")
        return self._resolve(item, self._ltm, period)

    def sign_convention(self, item: CanonicalItem) -> str:
        return self._item(item).sign

    def has_any_data(self, period: FiscalPeriod) -> bool:
        return any(
            self.instant(item, period) is not None
            for item, mapping in self.mapping.items.items()
            if mapping.period == "instant"
        )
