"""Liveness (/healthz) and readiness (/readyz) endpoints."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from aegis import __version__
from aegis.config import Settings
from aegis.contracts.errors import ErrorResponse
from aegis.contracts.health import HealthResponse, ReadinessChecks, ReadinessResponse
from aegis.data.db import Readiness, check_readiness

logger = logging.getLogger(__name__)
router = APIRouter()


def _settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


@router.get("/healthz", response_model=HealthResponse)
def healthz(request: Request) -> HealthResponse:
    """Liveness only: never touches the database."""
    settings = _settings(request)
    return HealthResponse(
        status="ok",
        service="aegis-api",
        version=__version__,
        mode=settings.mode,
        # M0 has no real holdings; any portfolio data shown is synthetic.
        synthetic_data=True,
    )


@router.get(
    "/readyz",
    response_model=ReadinessResponse,
    responses={503: {"model": ErrorResponse}},
)
def readyz(request: Request) -> ReadinessResponse | JSONResponse:
    """Ready only if the database answers and migrations are at head. Fails closed."""
    try:
        state = check_readiness(_settings(request))
    except Exception as exc:  # defensive: check_readiness should never raise
        logger.warning("readiness check failed (%s)", type(exc).__name__)
        state = Readiness.DATABASE_UNREACHABLE
    if state is not Readiness.READY:
        return _not_ready(request, state.value)
    return ReadinessResponse(
        status="ready", checks=ReadinessChecks(database="ok", migrations="at_head")
    )


def _not_ready(request: Request, reason: str) -> JSONResponse:
    body = ErrorResponse(
        code="not_ready",
        message=f"Service not ready: {reason}",
        retryable=True,
        request_id=getattr(request.state, "request_id", "unknown"),
    )
    return JSONResponse(status_code=503, content=body.model_dump())
