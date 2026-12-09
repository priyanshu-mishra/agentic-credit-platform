"""Contracts for custom document RAG and multi-agent document workflows."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

_Frozen = ConfigDict(frozen=True, extra="forbid")

RagSourceType = Literal["filing", "memo", "covenant", "transcript", "note"]
RagWorkflowType = Literal["covenant_risk", "credit_qa", "earnings_diff"]


class RagDocumentCreate(BaseModel):
    model_config = _Frozen

    title: str = Field(min_length=1, max_length=160)
    source_type: RagSourceType = "memo"
    issuer_id: str | None = Field(default=None, max_length=32)
    content: str = Field(min_length=10, max_length=200_000)
    chunk_size: int = Field(default=600, ge=150, le=2000)
    chunk_overlap: int = Field(default=80, ge=0, le=400)

    @model_validator(mode="after")
    def _validate_chunking(self) -> RagDocumentCreate:
        if self.chunk_overlap >= self.chunk_size:
            raise ValueError("chunk_overlap must be smaller than chunk_size")
        if not self.title.strip():
            raise ValueError("title must not be blank")
        if len(self.content.strip()) < 10:
            raise ValueError("content must contain at least 10 non-whitespace characters")
        return self


class RagChunk(BaseModel):
    model_config = _Frozen

    chunk_id: str
    doc_id: str
    doc_title: str
    index: int = Field(ge=0)
    text: str
    char_start: int = Field(ge=0)
    char_end: int = Field(ge=0)
    score: float = 0.0


class RagDocumentSummary(BaseModel):
    model_config = _Frozen

    doc_id: str
    title: str
    source_type: str
    issuer_id: str | None
    chunk_count: int = Field(ge=0)
    char_count: int = Field(ge=0)
    created_at: datetime
    preloaded: bool = False


class RagQueryRequest(BaseModel):
    model_config = _Frozen

    question: str = Field(min_length=3, max_length=2000)
    doc_ids: tuple[str, ...] = ()
    top_k: int = Field(default=5, ge=1, le=12)
    workflow: RagWorkflowType = "credit_qa"

    @model_validator(mode="after")
    def _validate_question(self) -> RagQueryRequest:
        if len(self.question.strip()) < 3:
            raise ValueError("question must contain at least 3 non-whitespace characters")
        return self


class RagAgentStep(BaseModel):
    model_config = _Frozen

    agent: str
    status: Literal["ok", "fallback"]
    duration_ms: int = Field(ge=0)
    summary: str


class RagCitation(BaseModel):
    model_config = _Frozen

    chunk_id: str
    doc_id: str
    doc_title: str
    score: float
    excerpt: str


class RagQueryResponse(BaseModel):
    model_config = _Frozen

    query_id: str
    workflow: str
    mode: Literal["live", "fixture", "extractive_fallback"]
    model: str | None
    answer: str
    key_risks: tuple[str, ...]
    citations: tuple[RagCitation, ...]
    steps: tuple[RagAgentStep, ...]
    total_duration_ms: int = Field(ge=0)
    verified: bool = False
    verification_note: str = ""
