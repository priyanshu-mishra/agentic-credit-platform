"""Calculation drilldown (read-only)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from aegis.api.deps import (
    CALCULATION_ID_RE,
    KernelRepository,
    get_repository,
    invalid_request,
    not_found,
)
from aegis.contracts.errors import ErrorResponse
from aegis.contracts.metrics import CalculationRecord

router = APIRouter(prefix="/v1")


@router.get(
    "/calculations/{calculation_id}",
    response_model=CalculationRecord,
    responses={404: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
)
def get_calculation(
    calculation_id: str,
    request: Request,
    repo: Annotated[KernelRepository, Depends(get_repository)],
) -> CalculationRecord | JSONResponse:
    if not CALCULATION_ID_RE.fullmatch(calculation_id):
        return invalid_request(request, "calculation_id is malformed")
    record = repo.get_calculation(calculation_id)
    if record is None:
        return not_found(request, "calculation")
    return record
