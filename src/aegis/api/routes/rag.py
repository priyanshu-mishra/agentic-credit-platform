"""Custom document RAG management and multi-agent query endpoints."""

from __future__ import annotations

from typing import Annotated, Any, cast

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse

from aegis.api.deps import not_found
from aegis.config import Settings
from aegis.contracts.errors import ErrorResponse
from aegis.contracts.rag import (
    RagDocumentCreate,
    RagDocumentSummary,
    RagQueryRequest,
    RagQueryResponse,
)
from aegis.retrieval.rag import RagStore, get_rag_store, run_rag_workflow

router = APIRouter(prefix="/v1")

_ERRORS: dict[int | str, dict[str, Any]] = {
    404: {"model": ErrorResponse},
    422: {"model": ErrorResponse},
}


def get_store(request: Request) -> RagStore:
    """Use an injected ``RagStore`` if attached to ``app.state``, else the singleton."""
    injected = getattr(request.app.state, "rag_store", None)
    if injected is not None:
        return cast(RagStore, injected)
    return get_rag_store()


Store = Annotated[RagStore, Depends(get_store)]


@router.get("/rag/documents", response_model=list[RagDocumentSummary])
def list_rag_documents(response: Response, store: Store) -> list[RagDocumentSummary]:
    response.headers["Cache-Control"] = "no-store"
    return store.list_documents()


@router.post(
    "/rag/documents",
    status_code=201,
    response_model=RagDocumentSummary,
    responses=_ERRORS,
)
def create_rag_document(
    body: RagDocumentCreate,
    response: Response,
    store: Store,
) -> RagDocumentSummary:
    response.headers["Cache-Control"] = "no-store"
    return store.add_document(body, preloaded=False)


@router.delete(
    "/rag/documents/{doc_id}",
    status_code=200,
    response_model=dict[str, str],
    responses=_ERRORS,
)
def delete_rag_document(
    doc_id: str,
    request: Request,
    response: Response,
    store: Store,
) -> dict[str, str] | JSONResponse:
    if not store.delete_document(doc_id):
        return not_found(request, "document")
    response.headers["Cache-Control"] = "no-store"
    return {"deleted": doc_id}


@router.post(
    "/rag/query",
    status_code=200,
    response_model=RagQueryResponse,
    responses=_ERRORS,
)
def query_rag(
    body: RagQueryRequest,
    request: Request,
    response: Response,
    store: Store,
) -> RagQueryResponse:
    settings = cast(Settings, request.app.state.settings)
    response.headers["Cache-Control"] = "no-store"
    return run_rag_workflow(store, body, settings)
