"""Paired architecture benchmark and evaluation endpoints (M7)."""

from __future__ import annotations

from typing import Annotated, Any, cast

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse

from aegis.api.deps import invalid_request
from aegis.config import Settings, get_settings
from aegis.contracts.errors import ErrorResponse
from aegis.contracts.evals import BenchmarkRunRequest, PairedBenchmarkResult
from aegis.runs.benchmarks import BenchmarkStore, get_benchmark_store, run_paired_benchmark

router = APIRouter(prefix="/v1")

_ERRORS: dict[int | str, dict[str, Any]] = {
    422: {"model": ErrorResponse},
}


def get_store(request: Request) -> BenchmarkStore:
    """Use an injected ``BenchmarkStore`` if attached to ``app.state``, else the singleton."""
    injected = getattr(request.app.state, "benchmark_store", None)
    if injected is not None:
        return cast(BenchmarkStore, injected)
    return get_benchmark_store()


def get_runtime_settings(request: Request) -> Settings:
    """Use ``app.state.settings`` if attached, else load process settings."""
    injected = getattr(request.app.state, "settings", None)
    if injected is not None:
        return cast(Settings, injected)
    return get_settings()


Store = Annotated[BenchmarkStore, Depends(get_store)]
AppSettings = Annotated[Settings, Depends(get_runtime_settings)]


@router.get("/evals/benchmarks", response_model=list[PairedBenchmarkResult])
def list_benchmarks(response: Response, store: Store) -> list[PairedBenchmarkResult]:
    """Return recorded paired single-agent vs multi-agent benchmark trials."""
    response.headers["Cache-Control"] = "no-store"
    return store.list_results()


@router.post(
    "/evals/benchmarks",
    status_code=201,
    response_model=PairedBenchmarkResult,
    responses=_ERRORS,
)
def create_benchmark(
    request: Request,
    body: BenchmarkRunRequest,
    response: Response,
    store: Store,
    settings: AppSettings,
) -> PairedBenchmarkResult | JSONResponse:
    """Execute a new paired benchmark trial and persist it in the benchmark store."""
    response.headers["Cache-Control"] = "no-store"
    try:
        return run_paired_benchmark(store, body, settings)
    except ValueError as exc:
        return invalid_request(request, str(exc))
