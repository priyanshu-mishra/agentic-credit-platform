"""Deterministic custom-document RAG and multi-agent credit workflow."""

from __future__ import annotations

import hashlib
import logging
import math
import re
import threading
import time
import uuid
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from aegis.config import Settings
from aegis.contracts.rag import (
    RagAgentStep,
    RagChunk,
    RagCitation,
    RagDocumentCreate,
    RagDocumentSummary,
    RagQueryRequest,
    RagQueryResponse,
)
from aegis.harness.gemini import GeminiProvider
from aegis.harness.providers import Message, ModelRequest

logger = logging.getLogger(__name__)

_TOKEN_RE = re.compile(r"[a-z0-9]+(?:[.\-][a-z0-9]+)*")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+|\n+")
_FIGURE_RE = re.compile(
    r"(?:[$€£]\s?\d+(?:\.\d+)?\s?(?:billion|million|bn|mn|b|m|k)?|\b\d+(?:\.\d+)?(?:x|%|bps)\b)",
    re.IGNORECASE,
)

_STOP_WORDS = frozenset(
    {
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "by",
        "can",
        "could",
        "did",
        "do",
        "does",
        "for",
        "from",
        "has",
        "have",
        "how",
        "in",
        "is",
        "it",
        "its",
        "of",
        "on",
        "or",
        "should",
        "that",
        "the",
        "their",
        "this",
        "to",
        "was",
        "were",
        "what",
        "when",
        "where",
        "which",
        "who",
        "why",
        "with",
        "would",
    }
)

_RISK_KEYWORDS = frozenset(
    {
        "breach",
        "churn",
        "compression",
        "covenant",
        "coverage",
        "debt",
        "default",
        "downgrade",
        "ebitda",
        "ebitdaal",
        "headroom",
        "hedge",
        "interest",
        "labor",
        "lease",
        "leverage",
        "liquidity",
        "margin",
        "maturity",
        "pressure",
        "refinancing",
        "risk",
        "spectrum",
        "threshold",
    }
)

_WORKFLOW_DESCRIPTIONS: dict[str, str] = {
    "covenant_risk": (
        "Focus on financial covenants, leverage thresholds, liquidity headroom, "
        "refinancing walls, and structural subordination risks."
    ),
    "credit_qa": (
        "Answer the institutional credit analyst question concisely using only "
        "the retrieved document passages and inline [chunk_id] citations."
    ),
    "earnings_diff": (
        "Compare key operational drivers, margin inflection points, cash flow "
        "dynamics, and capital allocation shifts evidenced in the passages."
    ),
}


class _SynthesisPayload(BaseModel):
    model_config = ConfigDict(frozen=True, extra="ignore")

    answer: str = Field(min_length=1)
    key_risks: list[str] = Field(default_factory=list)


@dataclass(frozen=True)
class _StoredDocument:
    summary: RagDocumentSummary
    chunks: tuple[RagChunk, ...]


def make_doc_id(title: str, source_type: str, issuer_id: str | None, content: str) -> str:
    """Content-addressed document identifier: ``doc_<sha16>``."""
    raw = f"{title.strip()}\n{source_type}\n{issuer_id or ''}\n{content.strip()}"
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]
    return f"doc_{digest}"


def make_chunk_id(doc_id: str, index: int, char_start: int, char_end: int, text: str) -> str:
    """Content-addressed chunk identifier: ``chk_<sha16>``."""
    raw = f"{doc_id}:{index}:{char_start}:{char_end}:{text}"
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]
    return f"chk_{digest}"


def chunk_text(
    content: str,
    chunk_size: int = 600,
    chunk_overlap: int = 80,
    *,
    doc_id: str = "doc_0000000000000000",
    doc_title: str = "",
) -> tuple[RagChunk, ...]:
    """Deterministically split text into overlapping, boundary-aware chunks."""
    if chunk_size <= 0:
        raise ValueError("chunk_size must be positive")
    if chunk_overlap < 0 or chunk_overlap >= chunk_size:
        raise ValueError("chunk_overlap must be >= 0 and < chunk_size")

    normalized = content.replace("\r\n", "\n").strip()
    if not normalized:
        return ()

    length = len(normalized)
    chunks: list[RagChunk] = []
    start = 0
    index = 0
    min_break_offset = max(1, int(chunk_size * 0.7))

    while start < length:
        raw_end = min(start + chunk_size, length)
        end = raw_end
        if raw_end < length:
            window = normalized[start:raw_end]
            for sep in ("\n\n", "\n", ". ", "; ", " "):
                pos = window.rfind(sep)
                if pos >= min_break_offset:
                    end = start + pos + len(sep)
                    break

        piece = normalized[start:end].strip()
        if piece:
            # Compute tight offsets within normalized text
            leading_ws = len(normalized[start:end]) - len(normalized[start:end].lstrip())
            char_start = start + leading_ws
            char_end = char_start + len(piece)
            chunk_id = make_chunk_id(doc_id, index, char_start, char_end, piece)
            chunks.append(
                RagChunk(
                    chunk_id=chunk_id,
                    doc_id=doc_id,
                    doc_title=doc_title,
                    index=index,
                    text=piece,
                    char_start=char_start,
                    char_end=char_end,
                    score=0.0,
                )
            )
            index += 1

        if raw_end >= length:
            break
        next_start = max(start + 1, end - chunk_overlap)
        start = next_start

    return tuple(chunks)


def _tokenize(text: str) -> list[str]:
    tokens = _TOKEN_RE.findall(text.lower())
    filtered = [tok for tok in tokens if tok not in _STOP_WORDS and len(tok) > 1]
    return filtered if filtered else tokens


def score_chunks(
    question: str,
    chunks: Sequence[RagChunk],
    top_k: int = 5,
) -> tuple[RagChunk, ...]:
    """Deterministic Okapi BM25 lexical ranking with title boost and stable tie-breaking."""
    if not chunks or top_k <= 0:
        return ()

    query_terms = _tokenize(question)
    if not query_terms:
        return tuple(chunks[:top_k])

    doc_tokens: list[list[str]] = [_tokenize(c.text) for c in chunks]
    title_tokens: list[set[str]] = [set(_tokenize(c.doc_title)) for c in chunks]
    n_docs = len(chunks)
    avgdl = sum(len(toks) for toks in doc_tokens) / max(1, n_docs)

    doc_freq: Counter[str] = Counter()
    for toks, t_toks in zip(doc_tokens, title_tokens, strict=True):
        for term in set(toks) | t_toks:
            doc_freq[term] += 1

    k1 = 1.5
    b = 0.75
    scored: list[tuple[float, RagChunk]] = []

    for chunk, toks, t_toks in zip(chunks, doc_tokens, title_tokens, strict=True):
        tf = Counter(toks)
        dl = len(toks)
        score = 0.0
        for term in query_terms:
            df = doc_freq.get(term, 0)
            if df == 0:
                continue
            idf = math.log(1.0 + (n_docs - df + 0.5) / (df + 0.5))
            freq = tf.get(term, 0)
            if freq > 0:
                denom = freq + k1 * (1.0 - b + b * (dl / max(1.0, avgdl)))
                score += idf * ((freq * (k1 + 1.0)) / denom)
            if term in t_toks:
                score += 0.25 * idf
        rounded = round(score, 4)
        scored.append((rounded, chunk.model_copy(update={"score": rounded})))

    scored.sort(key=lambda item: (-item[0], item[1].doc_id, item[1].index))
    positive = [c for s, c in scored if s > 0.0]
    return tuple(positive[:top_k])


def _preloaded_documents() -> tuple[RagDocumentCreate, ...]:
    return (
        RagDocumentCreate(
            title="[SYNTHETIC SAMPLE] UPS Logistics Covenant & Liquidity Note",
            source_type="covenant",
            issuer_id="UPS",
            content=(
                "[SYNTHETIC SAMPLE - NOT LIVE FILINGS] Credit Committee Covenant & Liquidity "
                "Review for United Parcel Service (UPS).\n\n"
                "1. Revolving Credit Facilities & Liquidity Backstop: UPS maintains $3.0 billion "
                "in committed senior unsecured revolving credit facilities ($2.0 billion 5-year "
                "tranche maturing in 2029 and $1.0 billion 364-day tranche). The facilities serve "
                "as a liquidity backstop for the $10.0 billion commercial paper program. As of "
                "quarter-end, unrestricted cash and marketable securities totaled $4.6 billion "
                "with zero drawn under the revolvers, providing ample near-term liquidity.\n\n"
                "2. Financial Covenants & Headroom: The credit agreement contains a single "
                "maintenance covenant requiring Consolidated Debt to Adjusted EBITDA not to "
                "exceed 3.75x, with a temporary step-up to 4.25x for four quarters following a "
                "material acquisition. Pro forma Adjusted Debt / EBITDA stands at 2.15x, leaving "
                "1.60x of covenant headroom. Negative pledge covenants cap secured priority debt "
                "at 10% of Consolidated Net Tangible Assets.\n\n"
                "3. Key Credit Risks & Maturity Tower: Front-loaded wage inflation from the "
                "Teamsters collective bargaining agreement compressed US Domestic Package "
                "operating margins by 140 bps YoY. Near-term debt maturities total $2.8 billion "
                "over the next 24 months, creating modest refinancing risk if parcel volumes "
                "soften further. Free cash flow conversion remains a primary watch item relative "
                "to the $5.4 billion annual dividend commitment."
            ),
        ),
        RagDocumentCreate(
            title="[SYNTHETIC SAMPLE] Vodafone IFRS-16 Lease & Leverage Memo",
            source_type="memo",
            issuer_id="VOD",
            content=(
                "[SYNTHETIC SAMPLE - NOT LIVE FILINGS] European Telecom Credit Desk Memo for "
                "Vodafone Group plc (VOD).\n\n"
                "1. IFRS-16 Lease Liabilities & Tower Commitments: Following the Vantage Towers "
                "co-control transaction and master services agreements across Germany, UK, and "
                "Italy, Vodafone carries €9.8 billion in IFRS-16 lease liabilities on balance "
                "sheet. Rating agencies treat tower lease obligations as debt-like, adding "
                "roughly 0.75x to headline leverage metrics.\n\n"
                "2. Leverage Target & Coverage Profile: Management targets Net Debt to Adjusted "
                "EBITDAaL in the 2.25x-2.75x corridor after the Spanish and Italian divestiture "
                "proceeds. Pro forma Net Debt / EBITDAaL sits at 2.45x with EBITDAaL / Net "
                "Interest coverage at 5.8x. Approximately 88% of gross debt is fixed-rate or "
                "hedged via interest rate swaps, insulating near-term cash interest from ECB "
                "rate volatility.\n\n"
                "3. Structural Risks & Spectrum Outflows: German cable broadband churn following "
                "the MDU TV bulk-contract regulatory change represents the primary organic "
                "EBITDAaL headwind (-3.2% YoY in Germany). Upcoming European 5G spectrum renewal "
                "auctions (€0.9 billion estimated over 18 months) and hybrid bond call-date "
                "refinancing remain key rating downgrade triggers if leverage drifts above 2.90x."
            ),
        ),
        RagDocumentCreate(
            title="[SYNTHETIC SAMPLE] Comcast Capital Allocation & Coverage Summary",
            source_type="filing",
            issuer_id="CMCSA",
            content=(
                "[SYNTHETIC SAMPLE - NOT LIVE FILINGS] Senior Credit Summary for Comcast "
                "Corporation (CMCSA).\n\n"
                "1. Connectivity & Broadband Cash Generation: Residential broadband ARPU grew "
                "3.6% YoY, offsetting modest net subscriber attrition (-65k quarterly) driven "
                "by fixed wireless access (FWA) competition. Connectivity & Platforms EBITDA "
                "margins expanded 60 bps to 41.2%, anchoring consolidated free cash flow of "
                "$13.4 billion on an LTM basis.\n\n"
                "2. Leverage & Interest Coverage: Consolidated Net Debt stands at $89.2 billion "
                "against LTM Adjusted EBITDA of $37.8 billion, yielding 2.36x Net Leverage "
                "(aligned with management's ~2.4x target). Interest coverage (EBITDA / Interest) "
                "is robust at 9.4x with a weighted-average debt maturity of 15.2 years and "
                "minimal floating-rate exposure (<6%).\n\n"
                "3. Capital Allocation & Media Transition Risks: Management returned $11.8 "
                "billion to shareholders via buybacks and dividends, leaving limited organic "
                "deleveraging pace. Peacock streaming EBITDA losses narrowed to -$1.8 billion "
                "LTM but remain a drag alongside linear cable network cord-cutting (-7.5% YoY "
                "video revenue). Escalating sports media rights renewals pose a medium-term "
                "margin risk if streaming ARPU fails to scale."
            ),
        ),
    )


class RagStore:
    """Thread-safe in-memory store for custom RAG documents and chunks."""

    def __init__(self, *, preload: bool = True) -> None:
        self._lock = threading.RLock()
        self._docs: dict[str, _StoredDocument] = {}
        if preload:
            for sample in _preloaded_documents():
                self.add_document(sample, preloaded=True)

    def list_documents(self) -> list[RagDocumentSummary]:
        with self._lock:
            return [entry.summary for entry in self._docs.values()]

    def get_document(self, doc_id: str) -> RagDocumentSummary | None:
        with self._lock:
            entry = self._docs.get(doc_id)
            return entry.summary if entry is not None else None

    def add_document(
        self, payload: RagDocumentCreate, *, preloaded: bool = False
    ) -> RagDocumentSummary:
        doc_id = make_doc_id(payload.title, payload.source_type, payload.issuer_id, payload.content)
        chunks = chunk_text(
            payload.content,
            payload.chunk_size,
            payload.chunk_overlap,
            doc_id=doc_id,
            doc_title=payload.title.strip(),
        )
        summary = RagDocumentSummary(
            doc_id=doc_id,
            title=payload.title.strip(),
            source_type=payload.source_type,
            issuer_id=payload.issuer_id.strip() if payload.issuer_id else None,
            chunk_count=len(chunks),
            char_count=len(payload.content.strip()),
            created_at=datetime.now(UTC),
            preloaded=preloaded,
        )
        with self._lock:
            existing = self._docs.get(doc_id)
            if existing is not None:
                return existing.summary
            self._docs[doc_id] = _StoredDocument(summary=summary, chunks=chunks)
            return summary

    def delete_document(self, doc_id: str) -> bool:
        with self._lock:
            return self._docs.pop(doc_id, None) is not None

    def chunks_for(self, doc_ids: Sequence[str] = ()) -> tuple[RagChunk, ...]:
        with self._lock:
            if not doc_ids:
                all_chunks: list[RagChunk] = []
                for entry in self._docs.values():
                    all_chunks.extend(entry.chunks)
                return tuple(all_chunks)
            selected: list[RagChunk] = []
            for doc_id in doc_ids:
                found = self._docs.get(doc_id)
                if found is not None:
                    selected.extend(found.chunks)
            return tuple(selected)


_STORE_LOCK = threading.Lock()
_SINGLETON_STORE: RagStore | None = None


def get_rag_store() -> RagStore:
    """Return the process-wide pre-seeded thread-safe ``RagStore`` singleton."""
    global _SINGLETON_STORE
    if _SINGLETON_STORE is None:
        with _STORE_LOCK:
            if _SINGLETON_STORE is None:
                _SINGLETON_STORE = RagStore(preload=True)
    return _SINGLETON_STORE


def _extract_risks_and_figures(chunks: Sequence[RagChunk]) -> tuple[list[str], int]:
    """Deterministically extract risk/covenant statements and quantitative figures."""
    risks: list[str] = []
    seen_sentences: set[str] = set()
    figure_count = 0

    for chunk in chunks:
        figure_count += len(_FIGURE_RE.findall(chunk.text))
        for raw_sentence in _SENTENCE_SPLIT_RE.split(chunk.text):
            sentence = " ".join(raw_sentence.split()).strip()
            if len(sentence) < 25:
                continue
            lower_tokens = set(_TOKEN_RE.findall(sentence.lower()))
            if lower_tokens & _RISK_KEYWORDS:
                key = sentence.lower()
                if key not in seen_sentences:
                    seen_sentences.add(key)
                    trimmed = sentence if len(sentence) <= 220 else sentence[:217].rstrip() + "..."
                    risks.append(f"{trimmed} [{chunk.chunk_id}]")
            if len(risks) >= 5:
                break
        if len(risks) >= 5:
            break

    return risks, figure_count


def _build_extractive_answer(
    request: RagQueryRequest,
    chunks: Sequence[RagChunk],
    extracted_risks: Sequence[str],
) -> str:
    if not chunks:
        return (
            "No matching document chunks were found for the selected scope. "
            "Upload a document or broaden the document filter to run grounded RAG analysis."
        )

    workflow_label = request.workflow.replace("_", " ")
    header = f'Grounded {workflow_label} summary for: "{request.question}"\n\n'
    bullets: list[str] = []
    for chunk in chunks[:3]:
        sentences = [
            " ".join(s.split()).strip() for s in _SENTENCE_SPLIT_RE.split(chunk.text) if s.strip()
        ]
        snippet = " ".join(sentences[:2]) if sentences else chunk.text
        if len(snippet) > 260:
            snippet = snippet[:257].rstrip() + "..."
        bullets.append(f"- {chunk.doc_title}: {snippet} [{chunk.chunk_id}]")

    body = "\n".join(bullets)
    if extracted_risks:
        body += f"\n\nKey risk signals identified across {len(chunks)} retrieved passage(s)."
    return header + body


def _synthesize_with_gemini(
    request: RagQueryRequest,
    chunks: Sequence[RagChunk],
    extracted_risks: Sequence[str],
    settings: Settings,
) -> tuple[str, tuple[str, ...], str | None]:
    if settings.gemini_api_key is None:
        raise ValueError("gemini_api_key is required for live synthesis")
    provider = GeminiProvider(
        api_key=settings.gemini_api_key,
        model=settings.gemini_model,
        fallback_models=settings.gemini_fallback_models,
    )
    workflow_guidance = _WORKFLOW_DESCRIPTIONS.get(
        request.workflow, _WORKFLOW_DESCRIPTIONS["credit_qa"]
    )
    system_prompt = (
        "You are an institutional credit analyst synthesizing a strictly grounded answer "
        "from retrieved document chunks. Every factual claim MUST cite the exact [chunk_id] "
        "in square brackets. Do not invent figures not present in the chunks. "
        f"{workflow_guidance}"
    )
    context_blocks = [
        f"[{c.chunk_id}] ({c.doc_title}, score={c.score:.2f})\n{c.text}" for c in chunks
    ]
    risk_hint = "\n".join(f"- {r}" for r in extracted_risks) or "- None pre-extracted"
    user_prompt = (
        f"Workflow: {request.workflow}\n"
        f"Question: {request.question}\n\n"
        f"Pre-extracted risk signals:\n{risk_hint}\n\n"
        f"Retrieved Chunks:\n" + "\n\n".join(context_blocks)
    )
    model_request = ModelRequest(
        task=f"rag_{request.workflow}",
        system=system_prompt,
        messages=(Message(role="user", text=user_prompt),),
        response_schema=_SynthesisPayload.model_json_schema(),
        temperature=0.0,
    )
    response = provider.complete(model_request)
    if not response.text:
        raise ValueError("empty synthesis response")
    payload = _SynthesisPayload.model_validate_json(response.text)
    cleaned_risks = tuple(r.strip() for r in payload.key_risks if r.strip())
    return payload.answer.strip(), cleaned_risks or tuple(extracted_risks), response.model


def _make_excerpt(text: str, max_len: int = 260) -> str:
    compact = " ".join(text.split())
    if len(compact) <= max_len:
        return compact
    return compact[: max_len - 3].rstrip() + "..."


def run_rag_workflow(
    store: RagStore,
    request: RagQueryRequest,
    settings: Settings,
) -> RagQueryResponse:
    """Execute the 3-step multi-agent RAG workflow with real step timings."""
    total_start = time.perf_counter()
    steps: list[RagAgentStep] = []

    # Step 1: Retriever Agent
    t0 = time.perf_counter()
    candidates = store.chunks_for(request.doc_ids)
    retrieved = score_chunks(request.question, candidates, request.top_k)
    t1 = time.perf_counter()
    doc_count = len({c.doc_id for c in retrieved})
    top_score = retrieved[0].score if retrieved else 0.0
    retriever_status: Literal["ok", "fallback"] = "ok" if retrieved else "fallback"
    steps.append(
        RagAgentStep(
            agent="Retriever Agent",
            status=retriever_status,
            duration_ms=max(0, int((t1 - t0) * 1000)),
            summary=(
                f"Retrieved {len(retrieved)} chunk(s) across {doc_count} document(s) "
                f"(top BM25 score {top_score:.2f})."
            ),
        )
    )

    # Step 2: Risk & Covenant Extractor Agent
    t0 = time.perf_counter()
    extracted_risks, figure_count = _extract_risks_and_figures(retrieved)
    t1 = time.perf_counter()
    steps.append(
        RagAgentStep(
            agent="Risk & Covenant Extractor Agent",
            status="ok",
            duration_ms=max(0, int((t1 - t0) * 1000)),
            summary=(
                f"Extracted {len(extracted_risks)} risk/covenant signal(s) and "
                f"{figure_count} quantitative figure(s) from {len(retrieved)} chunk(s)."
            ),
        )
    )

    # Step 3: Grounded Synthesizer Agent
    t0 = time.perf_counter()
    has_live_key = (
        settings.mode == "live"
        and settings.gemini_api_key is not None
        and bool(settings.gemini_api_key.get_secret_value())
    )
    used_mode: Literal["live", "fixture", "extractive_fallback"] = "fixture"
    used_model: str | None = None
    synth_status: Literal["ok", "fallback"] = "fallback"
    synth_summary = ""
    answer = ""
    final_risks: tuple[str, ...] = tuple(extracted_risks)
    verified = False
    verification_note = (
        "Deterministic extractive summary from positive-scoring chunks; no model arithmetic."
    )

    if has_live_key and retrieved:
        try:
            answer, final_risks, used_model = _synthesize_with_gemini(
                request, retrieved, extracted_risks, settings
            )
            used_mode = "live"
            synth_status = "ok"
            verified = False
            verification_note = (
                "Unverified live model synthesis: verify figures and claims against cited chunks."
            )
            synth_summary = (
                f"Synthesized {request.workflow} draft via {used_model or 'gemini'} "
                f"citing {len(retrieved)} chunk(s)."
            )
        except Exception as exc:
            # Never leak credentials or raw stack traces; gracefully degrade to extractive output.
            logger.warning("rag synthesizer fallback (%s)", type(exc).__name__)
            answer = _build_extractive_answer(request, retrieved, extracted_risks)
            final_risks = tuple(extracted_risks)
            used_mode = "extractive_fallback"
            used_model = None
            synth_status = "fallback"
            verified = True
            verification_note = (
                "Live model unavailable; returned deterministic extractive summary "
                "from positive-scoring chunks."
            )
            synth_summary = (
                "Live model synthesis unavailable; returned deterministic extractive summary "
                f"citing {len(retrieved)} chunk(s)."
            )
    else:
        answer = _build_extractive_answer(request, retrieved, extracted_risks)
        final_risks = tuple(extracted_risks)
        used_mode = "fixture"
        used_model = None
        synth_status = "fallback"
        verified = True
        synth_summary = (
            "Fixture mode active; returned deterministic extractive summary "
            f"citing {len(retrieved)} chunk(s)."
        )

    t1 = time.perf_counter()
    steps.append(
        RagAgentStep(
            agent="Grounded Synthesizer Agent",
            status=synth_status,
            duration_ms=max(0, int((t1 - t0) * 1000)),
            summary=synth_summary,
        )
    )

    citations = tuple(
        RagCitation(
            chunk_id=c.chunk_id,
            doc_id=c.doc_id,
            doc_title=c.doc_title,
            score=c.score,
            excerpt=_make_excerpt(c.text),
        )
        for c in retrieved
    )
    total_duration_ms = max(0, int((time.perf_counter() - total_start) * 1000))

    return RagQueryResponse(
        query_id=f"qry_{uuid.uuid4().hex[:16]}",
        workflow=request.workflow,
        mode=used_mode,
        model=used_model,
        answer=answer,
        key_risks=final_risks,
        citations=citations,
        steps=tuple(steps),
        total_duration_ms=total_duration_ms,
        verified=verified,
        verification_note=verification_note,
    )
