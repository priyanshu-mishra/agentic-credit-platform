"""Contracts for deterministic portfolio risk and interactive stress scenarios."""

from __future__ import annotations

from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

_Frozen = ConfigDict(frozen=True, extra="forbid")

CurrencyCode = Literal["USD", "EUR"]


class BondPosition(BaseModel):
    model_config = _Frozen

    position_id: str
    issuer_id: str
    label: str
    currency: CurrencyCode
    coupon_pct: Decimal
    maturity_years: Decimal
    face_value: Decimal
    base_yield_pct: Decimal
    base_spread_bps: int
    rating_bucket: str
    synthetic: Literal[True] = True


class ScenarioShock(BaseModel):
    model_config = _Frozen

    rate_bps: int = Field(default=0, ge=-500, le=1000)
    spread_bps: int = Field(default=0, ge=-500, le=1500)
    issuer_spread_overrides: dict[str, int] = Field(default_factory=dict)

    @field_validator("issuer_spread_overrides")
    @classmethod
    def _validate_issuer_spread_overrides(cls, value: dict[str, int]) -> dict[str, int]:
        for issuer_id, bps in value.items():
            if not -500 <= bps <= 1500:
                raise ValueError(
                    f"issuer_spread_overrides[{issuer_id!r}] must be between -500 and 1500 bps"
                )
        return value


class PositionStressResult(BaseModel):
    model_config = _Frozen

    position_id: str
    issuer_id: str
    label: str
    currency: str
    rating_bucket: str
    face_value: Decimal
    coupon_pct: Decimal
    maturity_years: Decimal
    base_yield_pct: Decimal
    shocked_yield_pct: Decimal
    clean_price_pct: Decimal
    stressed_price_pct: Decimal
    market_value: Decimal
    stressed_market_value: Decimal
    modified_duration: Decimal
    dv01: Decimal
    pnl: Decimal
    pnl_pct: Decimal


class IssuerExposureSummary(BaseModel):
    model_config = _Frozen

    issuer_id: str
    position_count: int
    market_value: Decimal
    dv01: Decimal
    pnl: Decimal
    weight_pct: Decimal


class CurrencyTotals(BaseModel):
    model_config = _Frozen

    currency: CurrencyCode
    position_count: int
    face_value: Decimal
    market_value: Decimal
    stressed_market_value: Decimal
    dv01: Decimal
    pnl: Decimal
    pnl_pct: Decimal


class PortfolioRiskResponse(BaseModel):
    model_config = _Frozen

    portfolio_id: str
    name: str
    synthetic_data: Literal[True] = True
    valuation_date: str
    shock: ScenarioShock
    total_face_value: Decimal
    total_market_value: Decimal
    total_stressed_market_value: Decimal
    total_dv01: Decimal
    weighted_modified_duration: Decimal
    total_pnl: Decimal
    total_pnl_pct: Decimal
    currency_note: str = (
        "Mixed USD and EUR nominal totals without FX conversion. "
        "Use by_currency for exact single-currency totals."
    )
    by_currency: tuple[CurrencyTotals, ...] = ()
    positions: tuple[PositionStressResult, ...]
    by_issuer: tuple[IssuerExposureSummary, ...]
