"""Runs: create/list/detail, SSE event stream, approvals, cancel, report revisions."""

from __future__ import annotations

import asyncio
import re
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi.responses import JSONResponse
from sse_starlette import EventSourceResponse, ServerSentEvent

from aegis.api.deps import (
    KernelRepository,
    get_repository,
    get_run_repository,
    invalid_request,
    not_found,
)
from aegis.contracts.errors import ErrorResponse
from aegis.contracts.report import ReportRevision
from aegis.contracts.runs import (
    RUN_ID,
    ApprovalRecord,
    ApprovalRequest,
    RunCreate,
    RunDetail,
    RunRecord,
)
from aegis.runs.repository import IdempotencyConflict, RunRepository, StateConflict

router = APIRouter(prefix="/v1")

POLL_SECONDS = 0.5
PING_SECONDS = 15
TERMINAL_LINGER_SECONDS = 2.0

IdempotencyKey = Annotated[str, Header(min_length=8, max_length=128)]
Runs = Annotated[RunRepository, Depends(get_run_repository)]
_ERRORS: dict[int | str, dict[str, Any]] = {
    404: {"model": ErrorResponse},
    409: {"model": ErrorResponse},
    422: {"model": ErrorResponse},
}


def _conflict(request: Request, message: str) -> JSONResponse:
    from aegis.api.app import error_response  # lazy: app.py imports this router

    return error_response(request, 409, "conflict", message, retryable=False)


def _valid_run_id(run_id: str) -> bool:
    return re.fullmatch(RUN_ID, run_id) is not None


@router.post("/runs", status_code=202, response_model=RunRecord, responses=_ERRORS)
def create_run(
    body: RunCreate,
    request: Request,
    runs: Runs,
    kernel: Annotated[KernelRepository, Depends(get_repository)],
    idempotency_key: IdempotencyKey,
) -> RunRecord | JSONResponse:
    if body.as_of > datetime.now(UTC):
        return invalid_request(request, "as_of cannot be in the future")
    missing = [i for i in body.issuer_ids if kernel.get_issuer(i) is None]
    if missing:
        return invalid_request(request, f"unknown issuer(s): {', '.join(missing)}")
    settings = request.app.state.settings
    model = getattr(settings, "gemini_model", None) if settings.mode == "live" else None
    try:
        run, _ = runs.create(body, idempotency_key=idempotency_key, mode=settings.mode, model=model)
    except IdempotencyConflict as exc:
        return _conflict(request, str(exc))
    return run


@router.get("/runs", response_model=list[RunRecord])
def list_runs(runs: Runs, limit: Annotated[int, Query(ge=1, le=200)] = 50) -> list[RunRecord]:
    return list(runs.list_runs(limit))


@router.get("/runs/{run_id}", response_model=RunDetail, responses=_ERRORS)
def get_run(run_id: str, request: Request, runs: Runs) -> RunDetail | JSONResponse:
    if not _valid_run_id(run_id):
        return invalid_request(request, "run_id is malformed")
    detail = runs.detail(run_id)
    return detail if detail is not None else not_found(request, "run")


@router.get("/runs/{run_id}/events", responses=_ERRORS)
async def run_events(
    run_id: str,
    request: Request,
    runs: Runs,
    after: Annotated[int | None, Query(ge=0)] = None,
    last_event_id: Annotated[str | None, Header()] = None,
) -> Any:
    if not _valid_run_id(run_id):
        return invalid_request(request, "run_id is malformed")
    cursor = after if after is not None else 0
    if after is None and last_event_id is not None:
        if not last_event_id.isdigit():
            return invalid_request(request, "Last-Event-ID must be an integer")
        cursor = int(last_event_id)
    if await asyncio.to_thread(runs.get, run_id) is None:
        return not_found(request, "run")

    async def stream() -> AsyncIterator[ServerSentEvent]:
        seq = cursor
        while True:
            events = await asyncio.to_thread(runs.events_after, run_id, seq)
            for event in events:
                seq = event.seq
                yield ServerSentEvent(
                    data=event.model_dump_json(), event=event.type, id=str(event.seq)
                )
                if event.type == "run.terminal":
                    await asyncio.sleep(TERMINAL_LINGER_SECONDS)
                    return
            if not events:
                await asyncio.sleep(POLL_SECONDS)

    return EventSourceResponse(stream(), ping=PING_SECONDS)


@router.post(
    "/runs/{run_id}/approvals", status_code=202, response_model=ApprovalRecord, responses=_ERRORS
)
def approve_run(
    run_id: str,
    body: ApprovalRequest,
    request: Request,
    runs: Runs,
    idempotency_key: IdempotencyKey,
) -> ApprovalRecord | JSONResponse:
    if not _valid_run_id(run_id):
        return invalid_request(request, "run_id is malformed")
    if body.decision == "reject" and not body.reason.strip():
        return invalid_request(request, "a reason is required to reject")
    if runs.get(run_id) is None:
        return not_found(request, "run")
    try:
        record, _ = runs.record_approval(run_id, body, idempotency_key=idempotency_key)
    except (IdempotencyConflict, StateConflict) as exc:
        return _conflict(request, str(exc))
    return record


@router.post("/runs/{run_id}/cancel", status_code=202, response_model=RunRecord, responses=_ERRORS)
def cancel_run(run_id: str, request: Request, runs: Runs) -> RunRecord | JSONResponse:
    if not _valid_run_id(run_id):
        return invalid_request(request, "run_id is malformed")
    try:
        return runs.cancel(run_id)
    except KeyError:
        return not_found(request, "run")
    except StateConflict as exc:
        return _conflict(request, str(exc))


@router.get("/reports/{revision_hash}", response_model=ReportRevision, responses=_ERRORS)
def get_report(revision_hash: str, request: Request, runs: Runs) -> ReportRevision | JSONResponse:
    if not re.fullmatch(r"rev_[0-9a-f]{64}", revision_hash):
        return invalid_request(request, "revision_hash is malformed")
    revision = runs.get_revision(revision_hash)
    return revision if revision is not None else not_found(request, "report")
