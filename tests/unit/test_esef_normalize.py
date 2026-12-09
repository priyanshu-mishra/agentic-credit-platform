"""Annual (ESEF) and May-year-end calendars, the ESEF facts parser, and ESEF as-of behaviour.

All inputs are synthetic (tests/fixtures/esef/synthetic, issuer SYNA). No Arelle, no network.
"""

from __future__ import annotations

import json
from datetime import UTC, date, datetime
from decimal import Decimal, localcontext
from pathlib import Path

import pytest

from aegis.analytics.pipeline import compute_issuer_metrics
from aegis.contracts.financial import ArtifactRecord, FactRecord, IssuerConfig
from aegis.contracts.ids import sha256_hex
from aegis.data.mapping import load_mapping
from aegis.data.normalize import EsefParseError, parse_esef_facts
from aegis.data.periods import fiscal_period, periods_ending_on_or_before, previous_period

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "esef" / "synthetic"
SYN_LEI = "SYNTHETICESEF0000000"


def div(a: int, b: int) -> str:
    """Hand-written ratio at the engine's precision (34 significant digits)."""
    with localcontext() as ctx:
        ctx.prec = 34
        return str(Decimal(a) / Decimal(b))


ANNUAL = IssuerConfig(
    issuer_id="SYNA",
    name="Synthetic Annual AG (synthetic test data)",
    lei=SYN_LEI,
    country="DE",
    accounting_standard="ifrs-full",
    reporting_currency="EUR",
    fiscal_year_end="12-31",
    frequency="annual",
    allowed_forms=("ESEF-AFR",),
)

MAY_YEAR_END = IssuerConfig(
    issuer_id="SYNM",
    name="Synthetic May Year End Corp (synthetic test data)",
    cik="0000000003",
    country="US",
    accounting_standard="us-gaap",
    reporting_currency="USD",
    fiscal_year_end="05-31",
    frequency="quarterly",
    allowed_forms=("10-K", "10-Q"),
)


def _raw(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()


def _parse(name: str, issuer: IssuerConfig = ANNUAL) -> tuple[list[FactRecord], ArtifactRecord]:
    raw = _raw(name)
    sha = sha256_hex(raw)
    _filing, result = parse_esef_facts(raw, issuer, sha)
    artifact = ArtifactRecord(
        sha256=sha,
        uri="https://example.invalid/synthetic-esef-report",
        issuer_id=issuer.issuer_id,
        kind="esef_facts",
        fetched_at=datetime(2026, 12, 1, tzinfo=UTC),
        media_type="application/json",
        byte_size=len(raw),
        storage_key=f"esef/{sha}.json.gz",
        license_note="synthetic test data",
    )
    return list(result.facts), artifact


# ----------------------------------------------------------------------- calendars


def test_annual_calendar_is_one_fiscal_year() -> None:
    fy = fiscal_period(ANNUAL, 2025, 1)
    assert (fy.start, fy.end) == (date(2025, 1, 1), date(2025, 12, 31))
    assert fy.is_fy_end and fy.label == "FY2025" and fy.ytd_label == "FY2025"
    assert previous_period(ANNUAL, fy).label == "FY2024"
    with pytest.raises(ValueError, match="out of range"):
        fiscal_period(ANNUAL, 2025, 2)


def test_annual_periods_newest_first() -> None:
    labels = [p.label for p in periods_ending_on_or_before(ANNUAL, date(2026, 6, 30), 3)]
    assert labels == ["FY2025", "FY2024", "FY2023"]


def test_may_year_end_quarters_include_leap_february() -> None:
    # FedEx-style calendar: FY2024 = Jun 2023 - May 2024; Q3 ends on the last day of February.
    ends = [fiscal_period(MAY_YEAR_END, 2024, i).end for i in (1, 2, 3, 4)]
    assert ends == [date(2023, 8, 31), date(2023, 11, 30), date(2024, 2, 29), date(2024, 5, 31)]
    assert fiscal_period(MAY_YEAR_END, 2025, 3).end == date(2025, 2, 28)
    q3 = fiscal_period(MAY_YEAR_END, 2024, 3)
    assert q3.start == date(2023, 12, 1) and q3.ytd_label == "9M FY2024"
    assert fiscal_period(MAY_YEAR_END, 2024, 4).label == "FY2024"


def test_unknown_frequency_fails_closed() -> None:
    weird = ANNUAL.model_copy(update={"frequency": "monthly"})
    with pytest.raises(ValueError, match="unsupported reporting frequency"):
        fiscal_period(weird, 2025, 1)


# -------------------------------------------------------------------------- parser


def test_parse_builds_esef_filing_from_declared_publication() -> None:
    raw = _raw("SYNA_FY2025.json")
    sha = sha256_hex(raw)
    filing, result = parse_esef_facts(raw, ANNUAL, sha)
    assert filing.accession == f"esef:{SYN_LEI}:2025:{sha[:12]}"
    assert filing.form == "ESEF-AFR"
    assert filing.accepted_at == datetime(2026, 3, 5, 6, 30, tzinfo=UTC)
    assert all(f.available_at == filing.accepted_at for f in result.facts)
    assert all(f.taxonomy == "ifrs-full" and f.unit == "EUR" for f in result.facts)
    # 20 ifrs-full facts (10 per year x 2 years); the extension concept and the duplicate drop.
    assert len(result.facts) == 20
    assert result.rejected == {"extension_concept": 1, "exact_duplicate": 1}
    assert not any(f.concept == "AdjustedEbit" for f in result.facts)


def test_parse_locator_points_into_artifact() -> None:
    raw = _raw("SYNA_FY2025.json")
    doc = json.loads(raw)
    _filing, result = parse_esef_facts(raw, ANNUAL, sha256_hex(raw))
    for fact in result.facts:
        index = int(fact.locator.removeprefix("/facts/"))
        entry = doc["facts"][index]
        assert entry["concept"] == fact.concept
        assert Decimal(entry["value"]) == fact.value


def test_parse_refuses_lei_mismatch() -> None:
    other = ANNUAL.model_copy(update={"lei": "529900HP2OVEEQFJ9602"})
    with pytest.raises(EsefParseError, match="LEI"):
        parse_esef_facts(_raw("SYNA_FY2025.json"), other, "0" * 64)


def test_parse_refuses_issuer_without_esef_form() -> None:
    no_form = ANNUAL.model_copy(update={"allowed_forms": ("20-F",)})
    with pytest.raises(EsefParseError, match="allowed form"):
        parse_esef_facts(_raw("SYNA_FY2025.json"), no_form, "0" * 64)


@pytest.mark.parametrize(
    ("field", "value", "message"),
    [
        ("published_at", "2026-03-05T06:30:00", "timezone-aware"),
        ("published_at", "2025-12-30T00:00:00+00:00", "precedes"),
        ("schema", "aegis-esef-facts/0", "schema"),
        ("issuer_id", "DHL", "issuer"),
    ],
)
def test_parse_fails_closed_on_untrustworthy_header(field: str, value: str, message: str) -> None:
    doc = json.loads(_raw("SYNA_FY2025.json"))
    doc[field] = value
    with pytest.raises(EsefParseError, match=message):
        parse_esef_facts(json.dumps(doc).encode(), ANNUAL, "0" * 64)


def test_parse_rejects_periods_after_publication() -> None:
    doc = json.loads(_raw("SYNA_FY2025.json"))
    doc["facts"][0]["period_end"] = "2027-12-31"
    _filing, result = parse_esef_facts(json.dumps(doc).encode(), ANNUAL, "0" * 64)
    assert result.rejected["period_after_publication"] == 1


# ------------------------------------------------------------------ as-of + metrics


def _metrics_at(as_of: datetime) -> dict[str, dict[str, str | None]]:
    facts: list[FactRecord] = []
    artifacts: list[ArtifactRecord] = []
    for name in ("SYNA_FY2024.json", "SYNA_FY2025.json"):
        f, a = _parse(name)
        facts += f
        artifacts.append(a)
    result = compute_issuer_metrics(ANNUAL, facts, artifacts, as_of, load_mapping(ANNUAL))
    assert result.metrics.frequency == "annual"
    return {
        p.period_label: {
            name: (None if m.value is None else str(m.value)) for name, m in p.metrics.items()
        }
        for p in result.metrics.periods
    }


def test_day_before_publication_sees_only_prior_report() -> None:
    before = _metrics_at(datetime(2026, 3, 4, tzinfo=UTC))
    assert "FY2025" not in before
    assert before["FY2024"]["gross_leverage"] == div(20000, 8800)
    assert before["FY2024"]["interest_coverage"] == div(5000, 900)


def test_after_publication_uses_new_report_and_restated_comparative() -> None:
    after = _metrics_at(datetime(2026, 3, 6, tzinfo=UTC))
    fy25 = after["FY2025"]
    assert Decimal(fy25["gross_leverage"] or "nan") == Decimal("2.2")
    assert Decimal(fy25["net_leverage"] or "nan") == Decimal("1.9")
    assert Decimal(fy25["interest_coverage"] or "nan") == Decimal(6)
    assert Decimal(fy25["liquidity_ratio"] or "nan") == Decimal("0.75")
    assert Decimal(fy25["fcf_ltm"] or "nan") == Decimal(5000_000_000)
    assert Decimal(fy25["liquidity_surplus"] or "nan") == Decimal(-1000_000_000)
    # FY2024 now reflects the restated operating profit (5,100m) from the FY2025 report.
    assert after["FY2024"]["interest_coverage"] == div(5100, 900)
