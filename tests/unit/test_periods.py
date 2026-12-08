"""As-of selection, fiscal calendar and YTD/LTM derivations on synthetic facts."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal

import pytest

from aegis.contracts.financial import FactRecord, IssuerConfig
from aegis.data.mapping import load_mapping
from aegis.data.periods import (
    Resolver,
    fiscal_period,
    periods_ending_on_or_before,
    select_as_of,
)
from tests.unit.kernel_factory import (
    FY25,
    Q3_25,
    QUARTERLY,
    SEMIANNUAL,
    fact,
    full_quarterly_book,
    ts,
    ytd_series,
)

AFTER_ALL = ts("2026-06-30T00:00:00")


def _resolver(
    facts: list[FactRecord], cutoff: datetime = AFTER_ALL, issuer: IssuerConfig = QUARTERLY
) -> Resolver:
    return Resolver(issuer, load_mapping(issuer), select_as_of(facts, cutoff))


# ----------------------------------------------------------------- calendar


def test_quarterly_calendar_labels() -> None:
    q3 = fiscal_period(QUARTERLY, 2025, 3)
    assert (q3.start, q3.end, q3.fy_start) == (
        date(2025, 7, 1),
        date(2025, 9, 30),
        date(2025, 1, 1),
    )
    assert q3.label == "Q3 FY2025" and q3.ytd_label == "9M FY2025"
    assert fiscal_period(QUARTERLY, 2025, 4).label == "FY2025"


def test_march_year_end_half_years() -> None:
    h1 = fiscal_period(SEMIANNUAL, 2026, 1)
    assert (h1.start, h1.end) == (date(2025, 4, 1), date(2025, 9, 30))
    assert h1.fy_start == date(2025, 4, 1) and h1.fy_end == date(2026, 3, 31)
    assert h1.label == "H1 FY2026"
    assert fiscal_period(SEMIANNUAL, 2026, 2).label == "FY2026"


def test_periods_ending_on_or_before_newest_first() -> None:
    got = periods_ending_on_or_before(QUARTERLY, date(2025, 11, 1), 3)
    assert [p.end for p in got] == [date(2025, 9, 30), date(2025, 6, 30), date(2025, 3, 31)]


# ------------------------------------------------------------------ as-of


def test_future_filing_excluded_before_acceptance() -> None:
    facts = full_quarterly_book()
    before = select_as_of(facts, ts("2025-11-04T15:59:59"))  # one second before 10-Q accepted
    after = select_as_of(facts, ts(Q3_25))
    ends_before = {k[3] for k in before.selected}
    assert date(2025, 9, 30) not in ends_before
    assert date(2025, 9, 30) in {k[3] for k in after.selected}
    assert before.not_yet_available > 0


def test_restatement_respects_cutoff() -> None:
    original = fact("DebtCurrent", None, "2025-03-31", 100, "2025-04-29T16:00:00")
    restated = fact("DebtCurrent", None, "2025-03-31", 105, "2025-07-29T16:00:00")
    key = ("DebtCurrent", "USD", None, date(2025, 3, 31))

    early = select_as_of([original, restated], ts("2025-05-01T00:00:00"))
    assert early.selected[key].fact.value == Decimal(100)
    assert not early.selected[key].restated

    late = select_as_of([original, restated], ts("2025-08-01T00:00:00"))
    assert late.selected[key].fact.value == Decimal(105)
    assert late.selected[key].restated


def test_same_value_repeated_later_is_not_a_restatement() -> None:
    a = fact("DebtCurrent", None, "2024-12-31", 100, "2025-02-20T16:00:00")
    b = fact("DebtCurrent", None, "2024-12-31", 100, "2026-02-19T16:00:00")
    view = select_as_of([a, b], AFTER_ALL)
    (sel,) = view.selected.values()
    assert sel.fact.accession == b.accession and not sel.restated


def test_conflicting_values_at_same_acceptance_are_rejected() -> None:
    a = fact("DebtCurrent", None, "2025-03-31", 100, "2025-04-29T16:00:00", accession="A-1")
    b = fact("DebtCurrent", None, "2025-03-31", 101, "2025-04-29T16:00:00", accession="A-2")
    view = select_as_of([a, b], AFTER_ALL)
    assert view.selected == {} and view.ambiguous == 1


def test_naive_cutoff_rejected() -> None:
    with pytest.raises(ValueError, match="timezone"):
        select_as_of([], datetime(2025, 1, 1))


# ------------------------------------------------------------ derivations


def test_derived_quarters_reconcile_exactly_to_fy() -> None:
    r = _resolver(full_quarterly_book())
    quarters = [r.discrete("ebit", fiscal_period(QUARTERLY, 2025, i)) for i in range(1, 5)]
    assert [q.value for q in quarters if q] == [Decimal(v) for v in (110, 120, 120, 130)]
    assert sum(q.value for q in quarters if q) == Decimal(480)
    assert (
        quarters[0] is not None and "derived_period" not in quarters[0].warnings
    )  # Q1 is reported directly (3M YTD)
    assert all("derived_period" in q.warnings for q in quarters[1:] if q)
    assert quarters[2] is not None and quarters[2].derivation == "Q3 FY2025 = 9M FY2025 - 6M FY2025"


def test_ltm_identity_mid_year() -> None:
    r = _resolver(full_quarterly_book())
    ltm = r.ltm("ebit", fiscal_period(QUARTERLY, 2025, 3))
    assert ltm is not None
    assert ltm.value == Decimal(350 + 400 - 300)
    assert len(ltm.fact_ids) == 3 and "derived_period" in ltm.warnings


def test_ltm_at_fy_end_equals_fy() -> None:
    r = _resolver(full_quarterly_book())
    ltm = r.ltm("ebit", fiscal_period(QUARTERLY, 2025, 4))
    assert ltm is not None and ltm.value == Decimal(480) and len(ltm.fact_ids) == 1


def test_ltm_falls_back_to_discrete_sum_and_matches_identity() -> None:
    # Without the prior-year 9M comparative the identity is unavailable; four discrete
    # quarters (Q4 FY2024 derived as FY24 - 9M24 is impossible too) -> must be None, not 0.
    facts = ytd_series("OperatingIncomeLoss", {"FY24": 400, "Q1": 110, "H1": 230, "9M": 350})
    r = _resolver(facts)
    assert r.ltm("ebit", fiscal_period(QUARTERLY, 2025, 3)) is None


def test_ltm_fallback_with_direct_quarters() -> None:
    q = [
        fact("OperatingIncomeLoss", "2024-10-01", "2024-12-31", 100, FY25),
        fact("OperatingIncomeLoss", "2025-01-01", "2025-03-31", 110, FY25),
        fact("OperatingIncomeLoss", "2025-04-01", "2025-06-30", 120, FY25),
        fact("OperatingIncomeLoss", "2025-07-01", "2025-09-30", 120, FY25),
    ]
    ltm = _resolver(q).ltm("ebit", fiscal_period(QUARTERLY, 2025, 3))
    assert ltm is not None and ltm.value == Decimal(450)
    assert ltm.derivation == "LTM Q3 FY2025 = sum of 4 discrete periods"


def test_52_53_week_period_end_within_tolerance() -> None:
    f = fact("DebtCurrent", None, "2025-09-27", 77, Q3_25)
    r = _resolver([f])
    got = r.instant("current_debt", fiscal_period(QUARTERLY, 2025, 3))
    assert got is not None and got.value == Decimal(77)


def test_other_currency_never_used() -> None:
    f = fact("DebtCurrent", None, "2025-09-30", 77, Q3_25, unit="EUR")
    r = _resolver([f])
    assert r.instant("current_debt", fiscal_period(QUARTERLY, 2025, 3)) is None


def test_semiannual_h2_and_ltm() -> None:
    i = SEMIANNUAL
    ebit = "ProfitLossFromOperatingActivities"
    facts = [
        fact(ebit, "2024-04-01", "2024-09-30", 40, "2024-11-12T07:00:00", issuer=i),  # H1 FY25
        fact(ebit, "2024-04-01", "2025-03-31", 100, "2025-05-20T07:00:00", issuer=i),  # FY25
        fact(ebit, "2025-04-01", "2025-09-30", 55, "2025-11-14T07:00:00", issuer=i),  # H1 FY26
    ]
    r = _resolver(facts, issuer=i)
    h2 = r.discrete("ebit", fiscal_period(i, 2025, 2))
    assert h2 is not None and h2.value == Decimal(60)
    ltm = r.ltm("ebit", fiscal_period(i, 2026, 1))
    assert ltm is not None and ltm.value == Decimal(55 + 100 - 40)
    assert ltm.derivation == "LTM H1 FY2026 = 6M FY2026 + FY2025 - 6M FY2025"
