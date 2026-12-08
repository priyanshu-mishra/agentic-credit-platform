"""Credit metrics through the as-of pipeline on synthetic data (hand-computed expectations)."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal, localcontext

from aegis.analytics.credit import evidence_id_for
from aegis.analytics.pipeline import MetricsComputation, compute_issuer_metrics
from aegis.contracts.financial import FactRecord, IssuerConfig
from aegis.contracts.metrics import PeriodMetrics
from aegis.data.mapping import load_mapping
from tests.unit.kernel_factory import (
    QUARTERLY,
    SEMIANNUAL,
    fact,
    full_quarterly_book,
    ts,
)

AS_OF = ts("2026-06-30T00:00:00")


def div(a: int, b: int) -> Decimal:
    """Reference division at the engine's documented precision (34 significant digits)."""
    with localcontext() as ctx:
        ctx.prec = 34
        return Decimal(a) / Decimal(b)


def _run(
    facts: list[FactRecord], as_of: datetime = AS_OF, issuer: IssuerConfig = QUARTERLY
) -> MetricsComputation:
    return compute_issuer_metrics(issuer, facts, [], as_of, load_mapping(issuer))


def _period(result: MetricsComputation, end: date) -> PeriodMetrics:
    return next(p for p in result.metrics.periods if p.period_end == end)


def test_q3_metrics_match_hand_calculation() -> None:
    q3 = _period(_run(full_quarterly_book()), date(2025, 9, 30))
    m = q3.metrics
    # LTM EBIT 350+400-300 = 450; LTM D&A 75+100-75 = 100; EBITDA 550
    assert m["gross_leverage"].value == div(1150, 550)
    assert m["net_leverage"].value == div(1150 - 250, 550)
    assert m["fcf_ltm"].value == Decimal((400 + 500 - 350) - (170 + 200 - 150))
    assert m["fcf_ltm"].unit == "USD"
    assert m["interest_coverage"].value == div(450, 40)
    assert m["liquidity_ratio"].value == div(250, 125)
    assert m["liquidity_surplus"].value == Decimal(125)
    assert "lease_basis_unverified" not in m["gross_leverage"].warnings  # us-gaap verified


def test_periods_newest_first_and_capped() -> None:
    result = _run(full_quarterly_book())
    ends = [p.period_end for p in result.metrics.periods]
    assert ends == sorted(ends, reverse=True) and len(ends) <= 8
    assert result.metrics.periods[0].period_label == "FY2025"


def test_quarter_absent_before_its_filing_is_accepted() -> None:
    result = _run(full_quarterly_book(), as_of=ts("2025-10-01T00:00:00"))
    ends = {p.period_end for p in result.metrics.periods}
    assert date(2025, 9, 30) not in ends and date(2025, 6, 30) in ends
    # Coverage must not reveal that later filings exist (no post-cutoff counts).
    assert "not_yet_available" not in result.metrics.coverage.rejection_reasons
    available = sum(1 for f in full_quarterly_book() if f.available_at <= ts("2025-10-01T00:00:00"))
    assert result.metrics.coverage.facts_considered == available


def test_missing_input_is_null_not_zero() -> None:
    facts = [f for f in full_quarterly_book() if "Depreciation" not in f.concept]
    m = _period(_run(facts), date(2025, 9, 30)).metrics
    assert m["gross_leverage"].value is None
    assert "missing_input" in m["gross_leverage"].warnings
    assert m["interest_coverage"].value is not None  # unaffected metric still computed


def test_nonpositive_ebitda_gives_null() -> None:
    facts = [f for f in full_quarterly_book() if f.concept != "OperatingIncomeLoss"]
    facts.append(
        fact("OperatingIncomeLoss", "2025-01-01", "2025-12-31", -100, "2026-02-19T16:00:00")
    )
    m = _period(_run(facts), date(2025, 12, 31)).metrics
    assert m["gross_leverage"].value is None  # -100 + 100 = 0
    assert "nonpositive_denominator" in m["gross_leverage"].warnings
    assert m["interest_coverage"].value == div(-100, 40)  # negative EBIT is real


def test_zero_interest_gives_null() -> None:
    facts = [f for f in full_quarterly_book() if f.concept != "InterestExpenseNonoperating"]
    facts.append(
        fact("InterestExpenseNonoperating", "2025-01-01", "2025-12-31", 0, "2026-02-19T16:00:00")
    )
    m = _period(_run(facts), date(2025, 12, 31)).metrics
    assert m["interest_coverage"].value is None
    assert m["interest_coverage"].warnings == ("nonpositive_denominator",)


def test_negative_capex_flagged_not_computed() -> None:
    facts = [f for f in full_quarterly_book() if "PropertyPlant" not in f.concept]
    facts.append(
        fact(
            "PaymentsToAcquirePropertyPlantAndEquipment",
            "2025-01-01",
            "2025-12-31",
            -5,
            "2026-02-19T16:00:00",
        )
    )
    m = _period(_run(facts), date(2025, 12, 31)).metrics
    assert m["fcf_ltm"].value is None and "unexpected_sign" in m["fcf_ltm"].warnings


def test_proxy_concept_warning() -> None:
    facts = [f for f in full_quarterly_book() if f.concept != "InterestExpenseNonoperating"]
    facts.append(fact("InterestExpenseDebt", "2025-01-01", "2025-12-31", 40, "2026-02-19T16:00:00"))
    m = _period(_run(facts), date(2025, 12, 31)).metrics
    assert "proxy_concept" in m["interest_coverage"].warnings


def test_ids_are_deterministic_and_evidence_covers_inputs() -> None:
    a, b = _run(full_quarterly_book()), _run(full_quarterly_book())
    assert [c.calculation_id for c in a.calculations] == [c.calculation_id for c in b.calculations]
    assert a.snapshot.snapshot_id == b.snapshot.snapshot_id
    for calc in a.calculations:
        fact_ids = {fid for i in calc.inputs for fid in i.fact_ids}
        assert set(calc.evidence_ids) == {evidence_id_for(f) for f in fact_ids}


def test_restated_input_changes_calculation_id_and_warns() -> None:
    base = full_quarterly_book()
    restated = fact(
        "DebtAndCapitalLeaseObligations", None, "2025-09-30", 1200, "2026-02-19T16:00:00"
    )
    before = _period(_run(base, as_of=ts("2026-01-01T00:00:00")), date(2025, 9, 30))
    after = _period(_run([*base, restated]), date(2025, 9, 30))
    assert (
        before.metrics["gross_leverage"].calculation_id
        != after.metrics["gross_leverage"].calculation_id
    )
    assert "restated" in after.metrics["gross_leverage"].warnings
    assert "restated" not in before.metrics["gross_leverage"].warnings


def test_ifrs_debt_metrics_flag_unverified_lease_basis() -> None:
    i = SEMIANNUAL
    facts = [
        fact("Borrowings", None, "2025-03-31", 500, "2025-05-20T07:00:00", issuer=i),
        fact("CashAndCashEquivalents", None, "2025-03-31", 50, "2025-05-20T07:00:00", issuer=i),
    ]
    result = _run(facts, issuer=i)
    m = result.metrics.periods[0].metrics
    assert "lease_basis_unverified" in m["gross_leverage"].warnings
    assert "lease_basis_unverified" not in m["fcf_ltm"].warnings
    assert result.metrics.lease_basis == "unverified"
    assert any("Lease basis" in n for n in result.metrics.coverage.notes)


def test_reported_ebitda_is_labelled_everywhere() -> None:
    result = _run(full_quarterly_book())
    gross = next(c for c in result.calculations if c.metric == "gross_leverage")
    assert "reported_ebitda_ltm" in gross.formula and "no impairment" in gross.formula
    assert any("reported EBITDA" in n for n in result.metrics.coverage.notes)
