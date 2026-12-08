"""Issuer listing and as-of credit metrics (read-only)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import JSONResponse

from aegis.api.deps import (
    ISSUER_ID_RE,
    ComputeFn,
    KernelRepository,
    get_compute,
    get_repository,
    invalid_request,
    not_found,
)
from aegis.contracts.errors import ErrorResponse
from aegis.contracts.financial import IssuerConfig
from aegis.contracts.metrics import IssuerMetrics
from aegis.data.mapping import load_mapping

router = APIRouter(prefix="/v1")

_ERRORS: dict[int | str, dict[str, Any]] = {
    404: {"model": ErrorResponse},
    422: {"model": ErrorResponse},
}


@router.get("/issuers", response_model=list[IssuerConfig])
def list_issuers(
    repo: Annotated[KernelRepository, Depends(get_repository)],
) -> list[IssuerConfig]:
    return list(repo.list_issuers())


def _parse_as_of(raw: str) -> datetime | str:
    """Return the aware datetime, or an error message (never echoing the raw input)."""
    try:
        parsed = datetime.fromisoformat(raw)
    except ValueError:
        return "as_of must be an ISO-8601 timestamp"
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        return "as_of must include a timezone offset"
    if parsed > datetime.now(UTC):
        return "as_of must not be in the future"
    return parsed


@router.get(
    "/issuers/{issuer_id}/metrics",
    response_model=IssuerMetrics,
    responses=_ERRORS,
)
def issuer_metrics(
    issuer_id: str,
    request: Request,
    response: Response,
    repo: Annotated[KernelRepository, Depends(get_repository)],
    compute: Annotated[ComputeFn, Depends(get_compute)],
    as_of: Annotated[str, Query()],
) -> IssuerMetrics | JSONResponse:
    if not ISSUER_ID_RE.fullmatch(issuer_id):
        return invalid_request(request, "issuer_id is malformed")
    parsed = _parse_as_of(as_of)
    if isinstance(parsed, str):
        return invalid_request(request, parsed)
    issuer = repo.get_issuer(issuer_id)
    if issuer is None:
        return not_found(request, "issuer")
    facts = repo.facts_for_issuer(issuer_id)
    artifacts = repo.artifacts_for_issuer(issuer_id)
    result = compute(issuer, facts, artifacts, parsed, load_mapping(issuer))
    repo.insert_calculations(result.calculations)
    repo.insert_snapshot(result.snapshot)
    response.headers["Cache-Control"] = "no-store"
    return result.metrics
