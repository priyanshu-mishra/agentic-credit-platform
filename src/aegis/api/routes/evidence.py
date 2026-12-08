"""Evidence drilldown (read-only)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from aegis.api.deps import (
    EVIDENCE_ID_RE,
    KernelRepository,
    get_repository,
    invalid_request,
    not_found,
)
from aegis.contracts.errors import ErrorResponse
from aegis.contracts.evidence import EvidenceDetail

router = APIRouter(prefix="/v1")


@router.get(
    "/evidence/{evidence_id}",
    response_model=EvidenceDetail,
    responses={404: {"model": ErrorResponse}, 422: {"model": ErrorResponse}},
)
def get_evidence(
    evidence_id: str,
    request: Request,
    repo: Annotated[KernelRepository, Depends(get_repository)],
) -> EvidenceDetail | JSONResponse:
    if not EVIDENCE_ID_RE.fullmatch(evidence_id):
        return invalid_request(request, "evidence_id is malformed")
    detail = repo.get_evidence(evidence_id)
    if detail is None:
        return not_found(request, "evidence")
    return detail
