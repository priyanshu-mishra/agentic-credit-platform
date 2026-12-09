"""Dynamic public-data SEC EDGAR issuer discovery and opt-in ingest endpoints."""

from __future__ import annotations

import logging
from typing import Annotated, Any, cast

from fastapi import APIRouter, Query, Request, Response

from aegis.api.deps import KernelRepository
from aegis.config import Settings, get_settings
from aegis.contracts.discovery import (
    DiscoverIngestRequest,
    DiscoverIngestResponse,
    IssuerSearchResponse,
)
from aegis.contracts.errors import ErrorResponse
from aegis.data.mapping import load_issuers
from aegis.data.sources.sec_directory import ingest_discovered_issuer, search_sec_directory

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/v1")

_ERRORS: dict[int | str, dict[str, Any]] = {
    422: {"model": ErrorResponse},
}


def _get_settings(request: Request) -> Settings:
    existing = getattr(request.app.state, "settings", None)
    if isinstance(existing, Settings):
        return existing
    return get_settings()


def _get_tracked_ids(request: Request) -> set[str]:
    tracked: set[str] = set()
    try:
        for issuer in load_issuers():
            tracked.add(issuer.issuer_id.upper())
            if issuer.cik is not None:
                tracked.add(issuer.cik)
    except Exception as exc:
        logger.warning("discovery tracked issuer config load failed (%s)", type(exc).__name__)
    repo = getattr(request.app.state, "repository", None)
    if repo is not None:
        typed_repo = cast(KernelRepository, repo)
        try:
            db_issuers = typed_repo.list_issuers()
        except Exception as exc:
            logger.warning(
                "discovery repository lookup failed (%s); falling back to configured issuers",
                type(exc).__name__,
            )
        else:
            for issuer in db_issuers:
                tracked.add(issuer.issuer_id.upper())
                if issuer.cik is not None:
                    tracked.add(issuer.cik)
    return tracked


@router.get(
    "/discovery/search",
    response_model=IssuerSearchResponse,
    responses=_ERRORS,
)
def search_discovery(
    request: Request,
    response: Response,
    q: Annotated[str, Query(max_length=120)] = "",
    live: Annotated[bool | None, Query()] = None,
) -> IssuerSearchResponse:
    """Search public SEC EDGAR issuers by ticker, company name, or CIK."""
    settings = _get_settings(request)
    tracked_ids = _get_tracked_ids(request)
    response.headers["Cache-Control"] = "no-store"
    return search_sec_directory(q, tracked_ids, settings, live=live)


@router.post(
    "/discovery/ingest",
    status_code=200,
    response_model=DiscoverIngestResponse,
    responses=_ERRORS,
)
def ingest_discovery(
    body: DiscoverIngestRequest,
    request: Request,
    response: Response,
) -> DiscoverIngestResponse:
    """Opt-in SEC EDGAR ingestion for a discovered public issuer."""
    settings = _get_settings(request)
    tracked_ids = _get_tracked_ids(request)
    response.headers["Cache-Control"] = "no-store"
    return ingest_discovered_issuer(body, settings, tracked_ids=tracked_ids)
