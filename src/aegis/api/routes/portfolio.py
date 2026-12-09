"""Portfolio risk and interactive rate/spread stress scenario endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Response

from aegis.analytics.portfolio import evaluate_portfolio
from aegis.contracts.errors import ErrorResponse
from aegis.contracts.portfolio import PortfolioRiskResponse, ScenarioShock

router = APIRouter(prefix="/v1")

_ERRORS: dict[int | str, dict[str, Any]] = {
    422: {"model": ErrorResponse},
}


@router.get("/portfolio", response_model=PortfolioRiskResponse)
def get_portfolio(response: Response) -> PortfolioRiskResponse:
    """Return baseline (0 bps shock) portfolio risk metrics for the synthetic credit book."""
    response.headers["Cache-Control"] = "no-store"
    return evaluate_portfolio()


@router.post(
    "/portfolio/stress",
    status_code=200,
    response_model=PortfolioRiskResponse,
    responses=_ERRORS,
)
def stress_portfolio(body: ScenarioShock, response: Response) -> PortfolioRiskResponse:
    """Revalue the synthetic credit book under a custom rate/spread stress scenario."""
    response.headers["Cache-Control"] = "no-store"
    return evaluate_portfolio(body)
