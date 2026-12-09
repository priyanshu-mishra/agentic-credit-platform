"""Unit tests for the deterministic portfolio risk & stress scenario engine."""

from __future__ import annotations

from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from aegis.analytics.portfolio import (
    SYNTHETIC_PORTFOLIO_ID,
    SYNTHETIC_POSITIONS,
    VALUATION_DATE,
    evaluate_portfolio,
)
from aegis.api.app import create_app
from aegis.config import Settings
from aegis.contracts.portfolio import PortfolioRiskResponse, ScenarioShock


def _client() -> TestClient:
    return TestClient(create_app(Settings(mode="fixture")))


def test_zero_shock_invariant() -> None:
    base = evaluate_portfolio()
    explicit_zero = evaluate_portfolio(ScenarioShock())

    assert base == explicit_zero
    assert base.portfolio_id == SYNTHETIC_PORTFOLIO_ID
    assert "[SYNTHETIC PORTFOLIO]" in base.name
    assert base.synthetic_data is True
    assert base.valuation_date == VALUATION_DATE
    assert base.total_pnl == Decimal("0.00")
    assert base.total_pnl_pct == Decimal("0.0000")
    assert base.total_stressed_market_value == base.total_market_value
    assert len(base.positions) == 12
    assert len(base.by_issuer) == 6
    assert {c.currency for c in base.by_currency} == {"USD", "EUR"}
    assert base.currency_note is not None and "FX" in base.currency_note
    assert sum((c.position_count for c in base.by_currency), 0) == len(base.positions)

    expected_issuers = {"UPS", "VOD", "CMCSA", "VZ", "FDX", "ATT"}
    assert {s.issuer_id for s in base.by_issuer} == expected_issuers
    assert all(s.position_count == 2 for s in base.by_issuer)

    for pos in base.positions:
        assert pos.pnl == Decimal("0.00")
        assert pos.pnl_pct == Decimal("0.0000")
        assert pos.stressed_market_value == pos.market_value
        assert pos.stressed_price_pct == pos.clean_price_pct
        assert pos.shocked_yield_pct == pos.base_yield_pct
        assert pos.modified_duration > Decimal("0")
        assert pos.dv01 > Decimal("0")


@pytest.mark.parametrize(
    "shock",
    [
        ScenarioShock(),
        ScenarioShock(rate_bps=100),
        ScenarioShock(rate_bps=-75, spread_bps=125),
        ScenarioShock(rate_bps=50, spread_bps=75, issuer_spread_overrides={"VOD": 200, "UPS": -25}),
        ScenarioShock(rate_bps=-500, spread_bps=-500),
        ScenarioShock(rate_bps=1000, spread_bps=1500),
    ],
)
def test_portfolio_additivity_invariants(shock: ScenarioShock) -> None:
    res = evaluate_portfolio(shock)

    assert sum((p.face_value for p in res.positions), Decimal("0.00")) == res.total_face_value
    assert sum((p.market_value for p in res.positions), Decimal("0.00")) == res.total_market_value
    assert (
        sum((p.stressed_market_value for p in res.positions), Decimal("0.00"))
        == res.total_stressed_market_value
    )
    assert sum((p.dv01 for p in res.positions), Decimal("0.00")) == res.total_dv01
    assert sum((p.pnl for p in res.positions), Decimal("0.00")) == res.total_pnl
    assert res.total_stressed_market_value - res.total_market_value == res.total_pnl

    assert sum((i.pnl for i in res.by_issuer), Decimal("0.00")) == res.total_pnl
    assert sum((i.dv01 for i in res.by_issuer), Decimal("0.00")) == res.total_dv01
    assert sum((i.market_value for i in res.by_issuer), Decimal("0.00")) == res.total_market_value


def test_monotonicity_and_issuer_override_isolation() -> None:
    down_100 = evaluate_portfolio(ScenarioShock(rate_bps=-100))
    up_100 = evaluate_portfolio(ScenarioShock(rate_bps=100))
    up_200 = evaluate_portfolio(ScenarioShock(rate_bps=200))
    spread_up = evaluate_portfolio(ScenarioShock(spread_bps=150))

    assert down_100.total_pnl > Decimal("0.00")
    assert all(p.pnl > Decimal("0.00") for p in down_100.positions)

    assert up_100.total_pnl < Decimal("0.00")
    assert all(p.pnl < Decimal("0.00") for p in up_100.positions)

    assert up_200.total_pnl < up_100.total_pnl
    assert spread_up.total_pnl < Decimal("0.00")

    # Issuer-specific override only affects that issuer's positions
    vod_only = evaluate_portfolio(ScenarioShock(issuer_spread_overrides={"VOD": 200}))
    for pos in vod_only.positions:
        if pos.issuer_id == "VOD":
            assert pos.pnl < Decimal("0.00")
            assert pos.shocked_yield_pct == pos.base_yield_pct + Decimal("2.0000")
        else:
            assert pos.pnl == Decimal("0.00")
            assert pos.shocked_yield_pct == pos.base_yield_pct

    by_issuer = {s.issuer_id: s for s in vod_only.by_issuer}
    assert by_issuer["VOD"].pnl == vod_only.total_pnl
    for issuer_id, summary in by_issuer.items():
        if issuer_id != "VOD":
            assert summary.pnl == Decimal("0.00")


def test_dv01_matches_one_bp_shock() -> None:
    up_1bp = evaluate_portfolio(ScenarioShock(rate_bps=1))
    down_1bp = evaluate_portfolio(ScenarioShock(rate_bps=-1))
    central_diff_pnl = (down_1bp.total_pnl - up_1bp.total_pnl) / Decimal("2")
    # Central difference of quantized position P&Ls should match total_dv01 closely
    assert abs(central_diff_pnl - up_1bp.total_dv01) < Decimal("1.00")


def test_synthetic_positions_metadata() -> None:
    assert len(SYNTHETIC_POSITIONS) == 12
    assert all(pos.synthetic is True for pos in SYNTHETIC_POSITIONS)
    assert all(
        Decimal("2.0") <= pos.maturity_years <= Decimal("10.0") for pos in SYNTHETIC_POSITIONS
    )


def test_scenario_shock_validation() -> None:
    with pytest.raises(ValidationError):
        ScenarioShock(rate_bps=1001)
    with pytest.raises(ValidationError):
        ScenarioShock(rate_bps=-501)
    with pytest.raises(ValidationError):
        ScenarioShock(spread_bps=1501)
    with pytest.raises(ValidationError):
        ScenarioShock(issuer_spread_overrides={"UPS": 1501})
    with pytest.raises(ValidationError):
        ScenarioShock(issuer_spread_overrides={"UPS": -501})


def test_portfolio_api_endpoints() -> None:
    client = _client()

    get_resp = client.get("/v1/portfolio")
    assert get_resp.status_code == 200
    assert get_resp.headers["cache-control"] == "no-store"
    base = PortfolioRiskResponse.model_validate(get_resp.json())
    assert base.synthetic_data is True
    assert base.total_pnl == Decimal("0.00")
    assert len(base.positions) == 12

    stress_resp = client.post(
        "/v1/portfolio/stress",
        json={
            "rate_bps": 100,
            "spread_bps": 50,
            "issuer_spread_overrides": {"UPS": 75},
        },
    )
    assert stress_resp.status_code == 200
    assert stress_resp.headers["cache-control"] == "no-store"
    stressed = PortfolioRiskResponse.model_validate(stress_resp.json())
    assert stressed.total_pnl < Decimal("0.00")
    assert sum((p.pnl for p in stressed.positions), Decimal("0.00")) == stressed.total_pnl
    assert sum((i.pnl for i in stressed.by_issuer), Decimal("0.00")) == stressed.total_pnl

    invalid_resp = client.post(
        "/v1/portfolio/stress",
        json={"issuer_spread_overrides": {"UPS": 2000}},
    )
    assert invalid_resp.status_code == 422
    assert invalid_resp.json()["code"] == "invalid_request"
