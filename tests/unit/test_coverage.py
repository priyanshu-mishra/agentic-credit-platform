"""Coverage report: pure functions over compute_issuer_metrics output, plus the CLI guards."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta

import pytest

from aegis.analytics.coverage import (
    build_coverage,
    coverage_main,
    format_text,
    issuer_coverage,
    source_of,
)
from aegis.analytics.pipeline import MetricsComputation, compute_issuer_metrics
from aegis.contracts.coverage import IssuerCoverage
from aegis.contracts.financial import IssuerConfig
from aegis.data.mapping import load_mapping
from tests.unit.kernel_factory import QUARTERLY, SEMIANNUAL, full_quarterly_book

AS_OF = datetime(2026, 6, 30, tzinfo=UTC)


def _compute(
    issuer: IssuerConfig = QUARTERLY, as_of: datetime = AS_OF, *, drop: str | None = None
) -> MetricsComputation:
    facts = [f for f in full_quarterly_book() if drop is None or f.concept != drop]
    return compute_issuer_metrics(issuer, facts, [], as_of, load_mapping(issuer))


def _cov(**over: object) -> IssuerCoverage:
    base = issuer_coverage(QUARTERLY, _compute(), "sec")
    return base.model_copy(update=over)


def test_complete_periods_have_no_nulls() -> None:
    cov = issuer_coverage(QUARTERLY, _compute(), "sec")
    assert cov.source == "sec"
    assert cov.periods_returned >= 1
    assert cov.periods_complete >= 1
    assert cov.periods_complete <= cov.periods_returned
    assert set(cov.null_counts) == {
        "gross_leverage",
        "net_leverage",
        "fcf_ltm",
        "interest_coverage",
        "liquidity_ratio",
        "liquidity_surplus",
    }
    assert cov.snapshot_id.startswith("snp_")


def test_missing_input_counts_nulls_and_warnings() -> None:
    full = issuer_coverage(QUARTERLY, _compute(), "sec")
    partial = issuer_coverage(
        QUARTERLY, _compute(drop="NetCashProvidedByUsedInOperatingActivities"), "sec"
    )
    assert partial.null_counts["fcf_ltm"] > full.null_counts["fcf_ltm"]
    assert partial.periods_complete < full.periods_complete
    assert partial.warning_counts.get("missing_input", 0) > 0


def test_counts_match_pipeline_output() -> None:
    result = _compute(drop="DebtCurrent")
    cov = issuer_coverage(QUARTERLY, result, "sec")
    nulls = sum(1 for p in result.metrics.periods for v in p.metrics.values() if v.value is None)
    assert sum(cov.null_counts.values()) == nulls
    assert cov.facts_considered == result.metrics.coverage.facts_considered


def test_no_periods_gap() -> None:
    result = _compute(as_of=datetime(2020, 1, 1, tzinfo=UTC))
    cov = issuer_coverage(QUARTERLY, result, "sec")
    assert cov.periods_returned == 0
    assert any("no periods available" in g for g in cov.known_gaps)


def test_stale_filing_gap_fires_only_past_200_days() -> None:
    fresh = issuer_coverage(QUARTERLY, _compute(as_of=datetime(2026, 3, 30, tzinfo=UTC)), "sec")
    stale = issuer_coverage(QUARTERLY, _compute(as_of=AS_OF + timedelta(days=300)), "sec")
    assert not any("older than 200 days" in g for g in fresh.known_gaps)
    assert any("older than 200 days" in g for g in stale.known_gaps)


def test_annual_reporter_not_stale_within_a_year() -> None:
    # An ESEF issuer that published in March is not stale in November (~270 days later).
    annual = QUARTERLY.model_copy(update={"frequency": "annual"})
    cov = issuer_coverage(annual, _compute(annual, as_of=AS_OF + timedelta(days=150)), "esef")
    assert not any("days before as_of" in g for g in cov.known_gaps)
    late = issuer_coverage(annual, _compute(annual, as_of=AS_OF + timedelta(days=500)), "esef")
    assert any("older than 400 days" in g for g in late.known_gaps)


def test_annual_and_esef_gaps() -> None:
    cov = issuer_coverage(QUARTERLY, _compute(), "esef")
    assert any("publication time is owner-declared" in g for g in cov.known_gaps)
    annual = _cov(frequency="annual")
    assert annual.frequency == "annual"
    annual_issuer = QUARTERLY.model_copy(update={"frequency": "annual"})
    result = _compute(annual_issuer)
    assert any(
        "annual only" in g for g in issuer_coverage(annual_issuer, result, "esef").known_gaps
    )


def test_vod_static_gaps() -> None:
    vod = SEMIANNUAL.model_copy(update={"issuer_id": "VOD"})
    cov = issuer_coverage(vod, _compute(vod), "sec")
    assert any("coverage ends with filings dated 2025-11-14" in g for g in cov.known_gaps)
    assert any("601 facts from 2018 20-F rejected" in g for g in cov.known_gaps)
    assert not any(
        "601 facts" in g for g in issuer_coverage(QUARTERLY, _compute(), "sec").known_gaps
    )


def test_source_detection() -> None:
    assert source_of(QUARTERLY) == "sec"
    esef_only = QUARTERLY.model_copy(update={"allowed_forms": ("ESEF-AFR",)})
    assert source_of(esef_only) == "esef"  # even before any artifact is loaded


def test_mixed_flags_fire() -> None:
    items = [
        _cov(issuer_id="A"),
        _cov(issuer_id="B", lease_basis="all_leases", currency="EUR", frequency="semiannual"),
    ]
    report = build_coverage(items, AS_OF)
    assert report.mixed_lease_basis and report.mixed_currency and report.mixed_frequency
    assert any("compare peers on FY/LTM only" in n for n in report.comparability_notes)
    assert len(report.comparability_notes) == 3
    assert set(report.snapshot_ids) == {"A", "B"}


def test_mixed_flags_do_not_fire_when_uniform() -> None:
    report = build_coverage([_cov(issuer_id="A"), _cov(issuer_id="B")], AS_OF)
    assert not (report.mixed_lease_basis or report.mixed_currency or report.mixed_frequency)
    assert report.comparability_notes == ()


def test_text_output_lists_issuers() -> None:
    text = format_text(build_coverage([_cov(issuer_id="A")], AS_OF))
    assert "A " in text and "comparability:" in text


@pytest.mark.parametrize(
    "as_of",
    ["2026-06-30T00:00:00", "2999-01-01T00:00:00Z"],
)
def test_cli_rejects_naive_and_future_as_of(as_of: str, capsys: pytest.CaptureFixture[str]) -> None:
    assert coverage_main(["--as-of", as_of]) == 2
    assert "--as-of" in capsys.readouterr().err


def test_json_output_parses(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    import aegis.analytics.coverage as mod
    import aegis.data.repository as repo_mod

    class FakeRepo:
        def list_issuers(self) -> tuple[IssuerConfig, ...]:
            return (QUARTERLY,)

        def get_issuer(self, issuer_id: str) -> IssuerConfig | None:
            return QUARTERLY if issuer_id == "SYNQ" else None

        def facts_for_issuer(self, issuer_id: str) -> tuple[object, ...]:
            return tuple(full_quarterly_book())

        def artifacts_for_issuer(self, issuer_id: str) -> tuple[object, ...]:
            return ()

        def dispose(self) -> None:
            pass

    monkeypatch.setattr(repo_mod, "create_repository", lambda _settings: FakeRepo())
    assert mod.coverage_main(["--as-of", "2026-06-30T00:00:00Z", "--issuer", "SYNQ", "--json"]) == 0
    doc = json.loads(capsys.readouterr().out)
    assert doc["issuers"][0]["issuer_id"] == "SYNQ"
    assert doc["mixed_frequency"] is False
    assert coverage_main(["--as-of", "2026-06-30T00:00:00Z", "--issuer", "NOPE"]) == 2
