"""Dependency providers for the read-only kernel API (repository and metrics function)."""

from __future__ import annotations

import importlib
import re
from collections.abc import Callable, Sequence
from datetime import datetime
from typing import Protocol, cast

from fastapi import Request
from fastapi.responses import JSONResponse

from aegis.analytics.pipeline import MetricsComputation, compute_issuer_metrics
from aegis.contracts.evidence import EvidenceDetail
from aegis.contracts.financial import ArtifactRecord, FactRecord, IssuerConfig, SnapshotRecord
from aegis.contracts.metrics import CalculationRecord
from aegis.data.mapping import StandardMapping
from aegis.runs.repository import RunRepository

ComputeFn = Callable[
    [IssuerConfig, Sequence[FactRecord], Sequence[ArtifactRecord], datetime, StandardMapping],
    MetricsComputation,
]

ISSUER_ID_RE = re.compile(r"^[A-Z][A-Z0-9]{1,9}$")
CALCULATION_ID_RE = re.compile(r"^calc_[0-9a-f]{64}$")
EVIDENCE_ID_RE = re.compile(r"^evd_[0-9a-f]{64}$")


class KernelRepository(Protocol):
    def list_issuers(self) -> tuple[IssuerConfig, ...]: ...

    def get_issuer(self, issuer_id: str) -> IssuerConfig | None: ...

    def facts_for_issuer(self, issuer_id: str) -> tuple[FactRecord, ...]: ...

    def artifacts_for_issuer(self, issuer_id: str) -> tuple[ArtifactRecord, ...]: ...

    def insert_calculations(self, records: Sequence[CalculationRecord]) -> int: ...

    def insert_snapshot(self, record: SnapshotRecord) -> int: ...

    def get_calculation(self, calculation_id: str) -> CalculationRecord | None: ...

    def get_evidence(self, evidence_id: str) -> EvidenceDetail | None: ...


def get_repository(request: Request) -> KernelRepository:
    """Injected repository if set, else lazily create (and cache) the concrete one."""
    existing = getattr(request.app.state, "repository", None)
    if existing is not None:
        return cast(KernelRepository, existing)
    # Lazy import: avoid import-time DB coupling.
    module = importlib.import_module("aegis.data.repository")
    repo = module.create_repository(request.app.state.settings)
    request.app.state.repository = repo
    return cast(KernelRepository, repo)


def get_run_repository(request: Request) -> RunRepository:
    """Injected run repository if set, else lazily create (and cache) one."""
    existing: RunRepository | None = getattr(request.app.state, "run_repository", None)
    if existing is None:
        from aegis.runs.repository import create_run_repository  # lazy: no import-time DB

        existing = create_run_repository(request.app.state.settings)
        request.app.state.run_repository = existing
    return existing


def get_compute(request: Request) -> ComputeFn:
    injected = getattr(request.app.state, "compute_issuer_metrics", None)
    if injected is not None:
        return cast(ComputeFn, injected)
    return compute_issuer_metrics


def invalid_request(request: Request, message: str) -> JSONResponse:
    from aegis.api.app import error_response  # lazy: app.py imports the routers that import us

    return error_response(request, 422, "invalid_request", message, retryable=False)


def not_found(request: Request, what: str) -> JSONResponse:
    from aegis.api.app import error_response  # lazy: avoids an import cycle with app.py

    return error_response(request, 404, "not_found", f"{what} not found", retryable=False)
