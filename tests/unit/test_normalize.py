"""Normalizer on synthetic SEC-shaped payloads (no real filing data)."""

from __future__ import annotations

from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path

from aegis.contracts.financial import FilingRecord
from aegis.data.mapping import load_issuers, load_mapping
from aegis.data.normalize import ParseResult, parse_companyfacts, parse_submissions
from tests.unit.kernel_factory import QUARTERLY

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "sec" / "synthetic"
SUB_SHA, CF_SHA = "1" * 64, "2" * 64


def _parse() -> tuple[tuple[FilingRecord, ...], ParseResult]:
    filings = parse_submissions((FIXTURES / "submissions.json").read_bytes(), QUARTERLY, SUB_SHA)
    by_accn = {f.accession: f for f in filings}
    result = parse_companyfacts(
        (FIXTURES / "companyfacts.json").read_bytes(), QUARTERLY, CF_SHA, by_accn
    )
    return filings, result


def test_submissions_keep_allowed_forms_with_utc_acceptance() -> None:
    filings, _ = _parse()
    assert {f.form for f in filings} == {"10-Q", "10-K"}  # DEF 14A dropped
    q1 = next(f for f in filings if f.form == "10-Q")
    assert q1.accepted_at == datetime(2025, 4, 29, 16, 1, 2, tzinfo=UTC)
    assert q1.filed_date == date(2025, 4, 29)


def test_companyfacts_rejections_are_counted_by_reason() -> None:
    _, result = _parse()
    assert result.rejected == {
        "form_not_allowed": 1,  # proxy statement repeats a value
        "acceptance_unknown": 1,  # accession absent from submissions: fail closed
        "exact_duplicate": 1,
    }
    assert {f.concept for f in result.facts} == {"DebtCurrent", "OperatingIncomeLoss"}  # no dei


def test_values_are_exact_decimals_with_availability_and_locator() -> None:
    _, result = _parse()
    debt = next(f for f in result.facts if f.period_end == date(2024, 12, 31))
    assert debt.value == Decimal("100.5") and isinstance(debt.value, Decimal)
    assert debt.available_at == datetime(2025, 2, 20, 16, 30, tzinfo=UTC)
    assert debt.period_start is None and debt.is_instant
    assert debt.locator.startswith("/facts/us-gaap/DebtCurrent/units/USD/")
    ebit = next(f for f in result.facts if f.concept == "OperatingIncomeLoss")
    assert ebit.value == Decimal("0.1")  # not 0.1000000000000000055...
    assert ebit.duration_days == 90


def test_fact_ids_are_content_addressed() -> None:
    _, a = _parse()
    _, b = _parse()
    assert sorted(f.fact_id for f in a.facts) == sorted(f.fact_id for f in b.facts)
    assert all(f.fact_id.startswith("fct_") for f in a.facts)


def test_configured_issuers_and_mappings_load() -> None:
    issuers = {i.issuer_id: i for i in load_issuers()}
    assert {"UPS", "VOD"} <= set(issuers)
    assert issuers["VOD"].accounting_standard == "ifrs-full"
    assert issuers["VOD"].reporting_currency == "EUR"
    for issuer in issuers.values():
        mapping = load_mapping(issuer)
        assert mapping.standard == issuer.accounting_standard
        assert mapping.items["capex"].sign == "outflow_positive"
        assert {"total_debt", "cash", "ebit", "cfo"} <= set(mapping.items)
