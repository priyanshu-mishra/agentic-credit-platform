"""Data coverage report (read-only)."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import JSONResponse

from aegis.analytics.coverage import coverage_for_universe
from aegis.api.deps import (
    ISSUER_ID_RE,
    KernelRepository,
    get_repository,
    invalid_request,
    not_found,
)
from aegis.api.routes.issuers import _parse_as_of
from aegis.contracts.coverage import CoverageReport
from aegis.contracts.errors import ErrorResponse
from aegis.contracts.financial import IssuerConfig
from aegis.data.mapping import load_mapping

router = APIRouter(prefix="/v1")

_ERRORS: dict[int | str, dict[str, Any]] = {
    404: {"model": ErrorResponse},
    422: {"model": ErrorResponse},
}


@router.get("/coverage", response_model=CoverageReport, responses=_ERRORS)
def coverage(
    request: Request,
    response: Response,
    repo: Annotated[KernelRepository, Depends(get_repository)],
    as_of: Annotated[str, Query()],
    issuer: Annotated[list[str] | None, Query()] = None,
) -> CoverageReport | JSONResponse:
    parsed = _parse_as_of(as_of)
    if isinstance(parsed, str):
        return invalid_request(request, parsed)
    selected: list[IssuerConfig] = []
    if issuer:
        for issuer_id in issuer:
            if not ISSUER_ID_RE.fullmatch(issuer_id):
                return invalid_request(request, "issuer is malformed")
            found = repo.get_issuer(issuer_id)
            if found is None:
                return not_found(request, "issuer")
            selected.append(found)
    else:
        selected = list(repo.list_issuers())
    report = coverage_for_universe(repo, selected, parsed, load_mapping)
    response.headers["Cache-Control"] = "no-store"
    return report
