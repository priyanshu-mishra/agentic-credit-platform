"""FastAPI application factory."""

from __future__ import annotations

import logging
import re
import uuid
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from aegis import __version__
from aegis.api.routes import (
    calculations,
    coverage,
    discovery,
    evals,
    evidence,
    health,
    issuers,
    portfolio,
    rag,
    runs,
)
from aegis.config import Settings, get_settings
from aegis.contracts.errors import ErrorResponse

logger = logging.getLogger(__name__)

REQUEST_ID_HEADER = "X-Request-ID"
_VALID_REQUEST_ID = re.compile(r"[A-Za-z0-9_-]{1,128}")
_HTTP_CODES = {404: "not_found", 405: "method_not_allowed"}


def request_id_of(request: Request) -> str:
    rid = getattr(request.state, "request_id", None)
    return rid if isinstance(rid, str) else "unknown"


def error_response(
    request: Request, status: int, code: str, message: str, *, retryable: bool
) -> JSONResponse:
    body = ErrorResponse(
        code=code, message=message, retryable=retryable, request_id=request_id_of(request)
    )
    return JSONResponse(status_code=status, content=body.model_dump())


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the API. Invalid settings (e.g. live mode in M0) raise here: fail closed."""
    settings = settings if settings is not None else get_settings()
    app = FastAPI(title="Aegis API", version=__version__)
    app.state.settings = settings

    @app.middleware("http")
    async def request_id_middleware(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        incoming = request.headers.get(REQUEST_ID_HEADER)
        valid = incoming is not None and _VALID_REQUEST_ID.fullmatch(incoming)
        request.state.request_id = incoming if valid else uuid.uuid4().hex
        try:
            response = await call_next(request)
        except Exception as exc:
            # Never leak exception text or stack traces to clients.
            logger.error("unhandled error (%s)", type(exc).__name__)
            response = error_response(
                request, 500, "internal_error", "Internal server error", retryable=False
            )
        response.headers[REQUEST_ID_HEADER] = request_id_of(request)
        return response

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = _HTTP_CODES.get(exc.status_code, "http_error")
        return error_response(
            request, exc.status_code, code, code.replace("_", " "), retryable=False
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        return error_response(
            request, 422, "invalid_request", "Request validation failed", retryable=False
        )

    app.include_router(health.router)
    app.include_router(issuers.router)
    app.include_router(calculations.router)
    app.include_router(evidence.router)
    app.include_router(coverage.router)
    app.include_router(portfolio.router)
    app.include_router(rag.router)
    app.include_router(runs.router)
    app.include_router(evals.router)
    app.include_router(discovery.router)
    return app
