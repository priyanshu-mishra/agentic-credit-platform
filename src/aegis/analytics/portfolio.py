"""Deterministic fixed-income portfolio risk & rate/spread stress scenario engine.

Pure ``Decimal`` arithmetic; no I/O or external calls. All positions belong to the
labelled ``[SYNTHETIC PORTFOLIO]`` institutional investment-grade credit book.

Valuation conventions:
- Semi-annual coupon payments (frequency = 2) with exact cash-flow discounting at ``y / 2``.
- Exact Macaulay duration and modified duration (``D_mac / (1 + y / 2)``).
- Exact central-difference DV01: ``-(P(y + 1bp) - P(y - 1bp)) / 2 * face_value / 100``.
- Full-revaluation stressed clean price at
  ``base_yield + (rate_bps + spread_bps + override) / 10000``.
- Zero-shock and portfolio additivity invariants hold identically in quantized ``Decimal``.
"""

from __future__ import annotations

from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal, localcontext

from aegis.contracts.portfolio import (
    BondPosition,
    CurrencyCode,
    CurrencyTotals,
    IssuerExposureSummary,
    PortfolioRiskResponse,
    PositionStressResult,
    ScenarioShock,
)

PRECISION = 34  # decimal128 working precision
_Q2 = Decimal("0.01")
_Q4 = Decimal("0.0001")
_ZERO = Decimal("0")
_ONE = Decimal("1")
_TWO = Decimal("2")
_HUNDRED = Decimal("100")
_TEN_THOUSAND = Decimal("10000")
_ONE_BP_YIELD = Decimal("0.0001")

SYNTHETIC_PORTFOLIO_ID = "port_aegis_ig_credit_01"
SYNTHETIC_PORTFOLIO_NAME = "[SYNTHETIC PORTFOLIO] Aegis IG Credit Book"
VALUATION_DATE = "2026-11-30"

SYNTHETIC_POSITIONS: tuple[BondPosition, ...] = (
    BondPosition(
        position_id="pos_ups_2029",
        issuer_id="UPS",
        label="UPS 4.850% Nov 2029",
        currency="USD",
        coupon_pct=Decimal("4.8500"),
        maturity_years=Decimal("3.0"),
        face_value=Decimal("12000000.00"),
        base_yield_pct=Decimal("4.9200"),
        base_spread_bps=85,
        rating_bucket="A2 / A",
    ),
    BondPosition(
        position_id="pos_ups_2034",
        issuer_id="UPS",
        label="UPS 5.300% May 2034",
        currency="USD",
        coupon_pct=Decimal("5.3000"),
        maturity_years=Decimal("7.5"),
        face_value=Decimal("10000000.00"),
        base_yield_pct=Decimal("5.3800"),
        base_spread_bps=110,
        rating_bucket="A2 / A",
    ),
    BondPosition(
        position_id="pos_vod_2029",
        issuer_id="VOD",
        label="VOD 4.125% May 2029",
        currency="EUR",
        coupon_pct=Decimal("4.1250"),
        maturity_years=Decimal("2.5"),
        face_value=Decimal("11000000.00"),
        base_yield_pct=Decimal("4.3500"),
        base_spread_bps=125,
        rating_bucket="Baa2 / BBB",
    ),
    BondPosition(
        position_id="pos_vod_2034",
        issuer_id="VOD",
        label="VOD 4.875% Nov 2034",
        currency="EUR",
        coupon_pct=Decimal("4.8750"),
        maturity_years=Decimal("8.0"),
        face_value=Decimal("9000000.00"),
        base_yield_pct=Decimal("5.1500"),
        base_spread_bps=165,
        rating_bucket="Baa2 / BBB",
    ),
    BondPosition(
        position_id="pos_cmcsa_2030",
        issuer_id="CMCSA",
        label="CMCSA 5.100% Nov 2030",
        currency="USD",
        coupon_pct=Decimal("5.1000"),
        maturity_years=Decimal("4.0"),
        face_value=Decimal("14000000.00"),
        base_yield_pct=Decimal("5.0400"),
        base_spread_bps=95,
        rating_bucket="A3 / A-",
    ),
    BondPosition(
        position_id="pos_cmcsa_2036",
        issuer_id="CMCSA",
        label="CMCSA 5.650% May 2036",
        currency="USD",
        coupon_pct=Decimal("5.6500"),
        maturity_years=Decimal("9.5"),
        face_value=Decimal("10000000.00"),
        base_yield_pct=Decimal("5.6200"),
        base_spread_bps=128,
        rating_bucket="A3 / A-",
    ),
    BondPosition(
        position_id="pos_vz_2028",
        issuer_id="VZ",
        label="VZ 4.750% Nov 2028",
        currency="USD",
        coupon_pct=Decimal("4.7500"),
        maturity_years=Decimal("2.0"),
        face_value=Decimal("15000000.00"),
        base_yield_pct=Decimal("4.8800"),
        base_spread_bps=92,
        rating_bucket="Baa1 / BBB+",
    ),
    BondPosition(
        position_id="pos_vz_2036",
        issuer_id="VZ",
        label="VZ 5.850% Nov 2036",
        currency="USD",
        coupon_pct=Decimal("5.8500"),
        maturity_years=Decimal("10.0"),
        face_value=Decimal("11000000.00"),
        base_yield_pct=Decimal("5.9100"),
        base_spread_bps=155,
        rating_bucket="Baa1 / BBB+",
    ),
    BondPosition(
        position_id="pos_fdx_2030",
        issuer_id="FDX",
        label="FDX 5.200% May 2030",
        currency="USD",
        coupon_pct=Decimal("5.2000"),
        maturity_years=Decimal("3.5"),
        face_value=Decimal("10000000.00"),
        base_yield_pct=Decimal("5.3200"),
        base_spread_bps=132,
        rating_bucket="Baa2 / BBB",
    ),
    BondPosition(
        position_id="pos_fdx_2033",
        issuer_id="FDX",
        label="FDX 5.550% May 2033",
        currency="USD",
        coupon_pct=Decimal("5.5500"),
        maturity_years=Decimal("6.5"),
        face_value=Decimal("8000000.00"),
        base_yield_pct=Decimal("5.6800"),
        base_spread_bps=158,
        rating_bucket="Baa2 / BBB",
    ),
    BondPosition(
        position_id="pos_att_2031",
        issuer_id="ATT",
        label="ATT 5.400% Nov 2031",
        currency="USD",
        coupon_pct=Decimal("5.4000"),
        maturity_years=Decimal("5.0"),
        face_value=Decimal("13000000.00"),
        base_yield_pct=Decimal("5.4900"),
        base_spread_bps=142,
        rating_bucket="Baa2 / BBB",
    ),
    BondPosition(
        position_id="pos_att_2035",
        issuer_id="ATT",
        label="ATT 5.950% Nov 2035",
        currency="USD",
        coupon_pct=Decimal("5.9500"),
        maturity_years=Decimal("9.0"),
        face_value=Decimal("10000000.00"),
        base_yield_pct=Decimal("6.0200"),
        base_spread_bps=178,
        rating_bucket="Baa2 / BBB",
    ),
)


def _q2(value: Decimal) -> Decimal:
    return value.quantize(_Q2, rounding=ROUND_HALF_UP)


def _q4(value: Decimal) -> Decimal:
    return value.quantize(_Q4, rounding=ROUND_HALF_UP)


def _semi_annual_periods(maturity_years: Decimal) -> int:
    periods = maturity_years * _TWO
    if periods <= _ZERO or periods != periods.to_integral_value():
        raise ValueError(f"maturity_years must be a positive multiple of 0.5, got {maturity_years}")
    return int(periods)


def _price_and_durations(
    coupon_pct: Decimal,
    maturity_years: Decimal,
    annual_yield: Decimal,
) -> tuple[Decimal, Decimal, Decimal]:
    """Compute (clean_price_pct, macaulay_duration, modified_duration) for a semi-annual bond."""
    n = _semi_annual_periods(maturity_years)
    semi_yield = annual_yield / _TWO
    one_plus_r = _ONE + semi_yield
    if one_plus_r <= _ZERO:
        raise ValueError(f"semi-annual discount factor non-positive for yield {annual_yield}")

    semi_coupon = coupon_pct / _TWO
    price = _ZERO
    weighted_pv = _ZERO
    discount_denom = _ONE

    for period in range(1, n + 1):
        discount_denom *= one_plus_r
        cash_flow = semi_coupon + _HUNDRED if period == n else semi_coupon
        pv = cash_flow / discount_denom
        price += pv
        weighted_pv += (Decimal(period) / _TWO) * pv

    macaulay_duration = weighted_pv / price
    modified_duration = macaulay_duration / one_plus_r
    return price, macaulay_duration, modified_duration


def _clean_price_pct(
    coupon_pct: Decimal,
    maturity_years: Decimal,
    annual_yield: Decimal,
) -> Decimal:
    price, _, _ = _price_and_durations(coupon_pct, maturity_years, annual_yield)
    return price


def _evaluate_position(position: BondPosition, shock: ScenarioShock) -> PositionStressResult:
    base_yield = position.base_yield_pct / _HUNDRED
    override_bps = shock.issuer_spread_overrides.get(position.issuer_id, 0)
    total_shock_bps = shock.rate_bps + shock.spread_bps + override_bps
    shocked_yield = base_yield + Decimal(total_shock_bps) / _TEN_THOUSAND

    clean_price_raw, _, mod_duration_raw = _price_and_durations(
        position.coupon_pct, position.maturity_years, base_yield
    )

    price_up = _clean_price_pct(
        position.coupon_pct, position.maturity_years, base_yield + _ONE_BP_YIELD
    )
    price_down = _clean_price_pct(
        position.coupon_pct, position.maturity_years, base_yield - _ONE_BP_YIELD
    )
    dv01_raw = -(price_up - price_down) / _TWO * position.face_value / _HUNDRED

    market_value = _q2(clean_price_raw * position.face_value / _HUNDRED)

    if total_shock_bps == 0:
        stressed_price_raw = clean_price_raw
        stressed_market_value = market_value
    else:
        stressed_price_raw = _clean_price_pct(
            position.coupon_pct, position.maturity_years, shocked_yield
        )
        stressed_market_value = _q2(stressed_price_raw * position.face_value / _HUNDRED)

    pnl = stressed_market_value - market_value
    pnl_pct = _Q4 * _ZERO if pnl == _ZERO else _q4((pnl / market_value) * _HUNDRED)

    return PositionStressResult(
        position_id=position.position_id,
        issuer_id=position.issuer_id,
        label=position.label,
        currency=position.currency,
        rating_bucket=position.rating_bucket,
        face_value=_q2(position.face_value),
        coupon_pct=_q4(position.coupon_pct),
        maturity_years=position.maturity_years,
        base_yield_pct=_q4(position.base_yield_pct),
        shocked_yield_pct=_q4(shocked_yield * _HUNDRED),
        clean_price_pct=_q4(clean_price_raw),
        stressed_price_pct=_q4(stressed_price_raw),
        market_value=market_value,
        stressed_market_value=stressed_market_value,
        modified_duration=_q4(mod_duration_raw),
        dv01=_q2(dv01_raw),
        pnl=pnl,
        pnl_pct=pnl_pct,
    )


def evaluate_portfolio(shock: ScenarioShock | None = None) -> PortfolioRiskResponse:
    """Evaluate the synthetic credit book under the given rate/spread scenario shock."""
    active_shock = shock if shock is not None else ScenarioShock()

    with localcontext() as ctx:
        ctx.prec = PRECISION

        position_results = tuple(
            _evaluate_position(pos, active_shock) for pos in SYNTHETIC_POSITIONS
        )

        total_face_value = sum((p.face_value for p in position_results), _Q2 * _ZERO)
        total_market_value = sum((p.market_value for p in position_results), _Q2 * _ZERO)
        total_stressed_market_value = sum(
            (p.stressed_market_value for p in position_results), _Q2 * _ZERO
        )
        total_dv01 = sum((p.dv01 for p in position_results), _Q2 * _ZERO)
        total_pnl = sum((p.pnl for p in position_results), _Q2 * _ZERO)

        total_pnl_pct = (
            _Q4 * _ZERO if total_pnl == _ZERO else _q4((total_pnl / total_market_value) * _HUNDRED)
        )
        weighted_modified_duration = _q4(
            sum((p.modified_duration * p.market_value for p in position_results), _ZERO)
            / total_market_value
        )

        grouped: dict[str, list[PositionStressResult]] = defaultdict(list)
        for result in position_results:
            grouped[result.issuer_id].append(result)

        issuer_summaries: list[IssuerExposureSummary] = []
        for issuer_id, items in grouped.items():
            issuer_mv = sum((p.market_value for p in items), _Q2 * _ZERO)
            issuer_dv01 = sum((p.dv01 for p in items), _Q2 * _ZERO)
            issuer_pnl = sum((p.pnl for p in items), _Q2 * _ZERO)
            issuer_weight = _q2((issuer_mv / total_market_value) * _HUNDRED)
            issuer_summaries.append(
                IssuerExposureSummary(
                    issuer_id=issuer_id,
                    position_count=len(items),
                    market_value=issuer_mv,
                    dv01=issuer_dv01,
                    pnl=issuer_pnl,
                    weight_pct=issuer_weight,
                )
            )
        issuer_summaries.sort(key=lambda s: (-s.market_value, s.issuer_id))

        by_ccy_map: dict[CurrencyCode, list[PositionStressResult]] = defaultdict(list)
        for result in position_results:
            ccy: CurrencyCode = "EUR" if result.currency == "EUR" else "USD"
            by_ccy_map[ccy].append(result)

        currency_totals: list[CurrencyTotals] = []
        for ccy_code in sorted(by_ccy_map):
            c_items = by_ccy_map[ccy_code]
            c_face = sum((p.face_value for p in c_items), _Q2 * _ZERO)
            c_mv = sum((p.market_value for p in c_items), _Q2 * _ZERO)
            c_smv = sum((p.stressed_market_value for p in c_items), _Q2 * _ZERO)
            c_dv01 = sum((p.dv01 for p in c_items), _Q2 * _ZERO)
            c_pnl = sum((p.pnl for p in c_items), _Q2 * _ZERO)
            c_pnl_pct = _Q4 * _ZERO if c_pnl == _ZERO else _q4((c_pnl / c_mv) * _HUNDRED)
            currency_totals.append(
                CurrencyTotals(
                    currency=ccy_code,
                    position_count=len(c_items),
                    face_value=c_face,
                    market_value=c_mv,
                    stressed_market_value=c_smv,
                    dv01=c_dv01,
                    pnl=c_pnl,
                    pnl_pct=c_pnl_pct,
                )
            )

    return PortfolioRiskResponse(
        portfolio_id=SYNTHETIC_PORTFOLIO_ID,
        name=SYNTHETIC_PORTFOLIO_NAME,
        synthetic_data=True,
        valuation_date=VALUATION_DATE,
        shock=active_shock,
        total_face_value=total_face_value,
        total_market_value=total_market_value,
        total_stressed_market_value=total_stressed_market_value,
        total_dv01=total_dv01,
        weighted_modified_duration=weighted_modified_duration,
        total_pnl=total_pnl,
        total_pnl_pct=total_pnl_pct,
        by_currency=tuple(currency_totals),
        positions=position_results,
        by_issuer=tuple(issuer_summaries),
    )
