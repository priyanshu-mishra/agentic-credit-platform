"""Regression tests for the independent M1 review findings (2026-12-08). Synthetic data."""

from __future__ import annotations

from datetime import date
from decimal import Decimal, getcontext, localcontext

import pytest

from aegis.analytics.pipeline import compute_issuer_metrics
from aegis.contracts.financial import IssuerConfig
from aegis.data.mapping import load_mapping
from aegis.data.periods import Resolver, fiscal_period, select_as_of
from tests.unit.kernel_factory import QUARTERLY, fact, full_quarterly_book, ts

AFTER = ts("2026-06-30T00:00:00")
Q3_2025 = fiscal_period(QUARTERLY, 2025, 3)


def _resolver(facts: list, cutoff=AFTER) -> Resolver:  # type: ignore[type-arg,no-untyped-def]
    return Resolver(QUARTERLY, load_mapping(QUARTERLY), select_as_of(facts, cutoff))


# Finding 1: ids must change when anything in the record changes.
def test_calculation_and_snapshot_ids_cover_mapping_and_lease_basis() -> None:
    facts = full_quarterly_book()
    base = load_mapping(QUARTERLY)
    unverified = base.model_copy(update={"lease_basis": "unverified"})
    a = compute_issuer_metrics(QUARTERLY, facts, [], AFTER, base)
    b = compute_issuer_metrics(QUARTERLY, facts, [], AFTER, unverified)
    ids_a = {c.calculation_id: c for c in a.calculations}
    for calc in b.calculations:
        same = ids_a.get(calc.calculation_id)
        assert same is None or same == calc, "one id, two different records"
    gross_a = next(c for c in a.calculations if c.metric == "gross_leverage")
    gross_b = next(c for c in b.calculations if c.metric == "gross_leverage")
    assert gross_a.calculation_id != gross_b.calculation_id
    assert a.snapshot.snapshot_id != b.snapshot.snapshot_id


# Finding 2: coverage must not count facts accepted after the cutoff.
def test_coverage_counts_only_available_facts() -> None:
    eur = fact("DebtCurrent", None, "2025-12-31", 5, "2026-02-19T16:00:00", unit="EUR")
    result = compute_issuer_metrics(
        QUARTERLY,
        [*full_quarterly_book(), eur],
        [],
        ts("2025-05-01T00:00:00"),
        load_mapping(QUARTERLY),
    )
    assert all("1 such" not in n for n in result.metrics.coverage.notes)
    assert any("(0 such facts ignored)" in n for n in result.metrics.coverage.notes)


# Finding 3: an ambiguous exact fact must block the tolerance fallback.
def test_ambiguous_exact_fact_does_not_fall_back_to_nearby_fact() -> None:
    accepted = "2025-11-04T16:00:00"
    facts = [
        fact("DebtCurrent", None, "2025-09-30", 100, accepted, accession="A-1"),
        fact("DebtCurrent", None, "2025-09-30", 999, accepted, accession="A-2"),
        fact("DebtCurrent", None, "2025-09-26", 5, accepted, accession="A-3"),
    ]
    r = _resolver(facts)
    assert r.instant("current_debt", Q3_2025) is None
    assert "ambiguous_fact" in r.problems("current_debt", Q3_2025)


def test_exact_fact_wins_over_nearby_duration_fact() -> None:
    facts = [
        fact("DebtCurrent", None, "2025-09-30", 100, "2025-11-04T16:00:00"),
        fact("DebtCurrent", None, "2025-09-27", 7, "2025-11-04T16:00:00"),
        fact("OperatingIncomeLoss", "2024-12-29", "2025-09-27", 349, "2025-11-04T16:00:00"),
    ]
    r = _resolver(facts)
    got = r.instant("current_debt", Q3_2025)
    assert got is not None and got.value == Decimal(100)
    ytd = r._ytd("OperatingIncomeLoss", Q3_2025)  # 52/53-week dates within tolerance
    assert ytd is not None and ytd.value == Decimal(349)


# Finding 4: LTM must not mix a recast comparative with an unrecast prior FY.
def _ebit_book(recast_9m24: int | None, recast_fy24: bool) -> list:  # type: ignore[type-arg]
    e = "OperatingIncomeLoss"
    facts = [
        fact(e, "2024-01-01", "2024-09-30", 300, "2024-11-05T16:00:00"),
        fact(e, "2024-01-01", "2024-12-31", 400, "2025-02-20T16:00:00"),
        fact(e, "2025-01-01", "2025-09-30", 350, "2025-11-04T16:00:00"),
    ]
    if recast_9m24 is not None:  # comparative recast in the Q3 2025 10-Q
        facts.append(fact(e, "2024-01-01", "2024-09-30", recast_9m24, "2025-11-04T16:00:00"))
    if recast_fy24:  # FY2024 re-reported on the new basis in a later 10-K
        facts.append(fact(e, "2024-01-01", "2024-12-31", 340, "2026-02-19T16:00:00"))
    return facts


def test_ltm_refuses_mixed_basis() -> None:
    r = _resolver(_ebit_book(recast_9m24=240, recast_fy24=False), cutoff=ts("2025-12-01T00:00:00"))
    assert r.ltm("ebit", Q3_2025) is None
    assert "inconsistent_basis" in r.problems("ebit", Q3_2025)


def test_ltm_allowed_once_prior_fy_is_on_the_new_basis() -> None:
    r = _resolver(_ebit_book(recast_9m24=240, recast_fy24=True))
    ltm = r.ltm("ebit", Q3_2025)
    assert ltm is not None and ltm.value == Decimal(350 + 340 - 240)
    assert "restated" in ltm.warnings


def test_ltm_unaffected_when_comparative_unchanged() -> None:
    r = _resolver(_ebit_book(recast_9m24=300, recast_fy24=False))
    ltm = r.ltm("ebit", Q3_2025)
    assert ltm is not None and ltm.value == Decimal(450) and "restated" not in ltm.warnings


def test_inconsistent_basis_reaches_metric_warnings() -> None:
    facts = [f for f in full_quarterly_book() if f.concept != "OperatingIncomeLoss"]
    facts += _ebit_book(recast_9m24=240, recast_fy24=False)
    result = compute_issuer_metrics(
        QUARTERLY, facts, [], ts("2025-12-01T00:00:00"), load_mapping(QUARTERLY)
    )
    q3 = next(p for p in result.metrics.periods if p.period_end == date(2025, 9, 30))
    cov = q3.metrics["interest_coverage"]
    assert cov.value is None and "inconsistent_basis" in cov.warnings


# Finding 5: February year ends in leap and non-leap years.
@pytest.mark.parametrize("fye", ["02-28", "02-29"])
def test_february_year_end(fye: str) -> None:
    issuer = QUARTERLY.model_copy(update={"fiscal_year_end": fye})
    assert isinstance(issuer, IssuerConfig)
    assert fiscal_period(issuer, 2024, 4).end == date(2024, 2, 29)
    assert fiscal_period(issuer, 2025, 4).end == date(2025, 2, 28)
    assert fiscal_period(issuer, 2025, 1).start == date(2024, 3, 1)


# Finding 6: derivations are deterministic regardless of the caller's decimal context.
def test_derivations_ignore_caller_precision() -> None:
    facts = [
        fact("OperatingIncomeLoss", "2024-01-01", "2024-09-30", 300001, "2024-11-05T16:00:00"),
        fact("OperatingIncomeLoss", "2024-01-01", "2024-12-31", 400002, "2025-02-20T16:00:00"),
        fact("OperatingIncomeLoss", "2025-01-01", "2025-09-30", 363455, "2025-11-04T16:00:00"),
    ]
    with localcontext() as ctx:
        ctx.prec = 4
        ltm = _resolver(facts).ltm("ebit", Q3_2025)
    assert getcontext().prec == 28
    assert ltm is not None and ltm.value == Decimal(463456)


# Finding 7: a fallback concept is flagged.
def test_fallback_concept_flagged_as_mixed() -> None:
    facts = [fact("LongTermDebtCurrent", None, "2025-09-30", 50, "2025-11-04T16:00:00")]
    got = _resolver(facts).instant("current_debt", Q3_2025)
    assert got is not None and "mixed_concepts" in got.warnings
    primary = [fact("DebtCurrent", None, "2025-09-30", 50, "2025-11-04T16:00:00")]
    got2 = _resolver(primary).instant("current_debt", Q3_2025)
    assert got2 is not None and "mixed_concepts" not in got2.warnings


def test_capex_sign_misconfiguration_rejected() -> None:
    mapping = load_mapping(QUARTERLY)
    capex = mapping.items["capex"].model_copy(update={"sign": "as_reported"})
    bad = mapping.model_copy(update={"items": {**mapping.items, "capex": capex}})
    with pytest.raises(ValueError, match="outflow_positive"):
        compute_issuer_metrics(QUARTERLY, full_quarterly_book(), [], AFTER, bad)


def test_duplicate_fact_choice_is_order_independent() -> None:
    a = fact("DebtCurrent", None, "2025-09-30", 50, "2025-11-04T16:00:00", accession="B-2")
    b = fact("DebtCurrent", None, "2025-09-30", 50, "2025-11-04T16:00:00", accession="B-1")
    first = select_as_of([a, b], AFTER).selected
    second = select_as_of([b, a], AFTER).selected
    assert [s.fact.fact_id for s in first.values()] == [s.fact.fact_id for s in second.values()]
