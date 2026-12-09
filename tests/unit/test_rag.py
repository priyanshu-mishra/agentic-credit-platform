"""Unit tests for custom document RAG and multi-agent document workflow."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from aegis.api.app import create_app
from aegis.config import Settings
from aegis.contracts.rag import RagDocumentCreate, RagQueryRequest
from aegis.harness.providers import ProviderError
from aegis.retrieval.rag import RagStore, chunk_text, run_rag_workflow, score_chunks


def test_chunk_text_is_deterministic_and_preserves_offsets() -> None:
    content = (
        "Paragraph one discusses revolving credit facilities and maintenance covenants. "
        "Consolidated Debt to EBITDA must remain below 3.75x at all quarter ends.\n\n"
        "Paragraph two outlines liquidity headroom, unrestricted cash balances of $4.6B, "
        "and upcoming debt maturities totaling $2.8B over the next twenty-four months.\n\n"
        "Paragraph three examines Teamsters labor inflation and parcel volume trends."
    )
    first = chunk_text(content, 180, 40, doc_id="doc_0123456789abcdef", doc_title="UPS Note")
    second = chunk_text(content, 180, 40, doc_id="doc_0123456789abcdef", doc_title="UPS Note")

    assert first == second
    assert len(first) >= 2
    for idx, chunk in enumerate(first):
        assert chunk.index == idx
        assert chunk.chunk_id.startswith("chk_")
        assert len(chunk.chunk_id) == 20
        assert chunk.char_end > chunk.char_start
        assert content[chunk.char_start : chunk.char_end] == chunk.text


def test_score_chunks_ranks_relevant_preloaded_document_first() -> None:
    store = RagStore(preload=True)
    all_chunks = store.chunks_for()
    assert len(all_chunks) >= 3

    ups_hits = score_chunks("UPS revolving credit maintenance covenant headroom", all_chunks, 3)
    assert ups_hits
    assert "UPS" in ups_hits[0].doc_title
    assert ups_hits[0].score > 0

    vod_hits = score_chunks("Vodafone IFRS-16 Vantage Towers lease liabilities", all_chunks, 3)
    assert vod_hits
    assert "Vodafone" in vod_hits[0].doc_title

    cmcsa_hits = score_chunks("Comcast Peacock streaming EBITDA broadband ARPU", all_chunks, 3)
    assert cmcsa_hits
    assert "Comcast" in cmcsa_hits[0].doc_title

    # Deterministic repeat ranking
    assert ups_hits == score_chunks(
        "UPS revolving credit maintenance covenant headroom", all_chunks, 3
    )


def _client_with_isolated_store() -> TestClient:
    app = create_app(Settings(mode="fixture"))
    app.state.rag_store = RagStore(preload=True)
    return TestClient(app)


def test_rag_document_crud_via_api() -> None:
    client = _client_with_isolated_store()

    # Pre-seeded with 3 synthetic sample documents
    res_list = client.get("/v1/rag/documents")
    assert res_list.status_code == 200
    docs = res_list.json()
    assert len(docs) == 3
    assert all(d["preloaded"] is True for d in docs)
    assert all("[SYNTHETIC SAMPLE]" in d["title"] for d in docs)

    # Create a new document
    payload = {
        "title": "Acme Corp 2026 Senior Notes Indenture Excerpt",
        "source_type": "covenant",
        "issuer_id": "ACME",
        "content": (
            "Section 4.09 Incurrence of Indebtedness: Acme Corp shall not incur additional "
            "Priority Debt if the Consolidated Leverage Ratio exceeds 4.00x on a pro forma "
            "basis. Liquidity covenant requires minimum unrestricted cash of $250 million."
        ),
        "chunk_size": 200,
        "chunk_overlap": 30,
    }
    res_create = client.post("/v1/rag/documents", json=payload)
    assert res_create.status_code == 201
    created = res_create.json()
    assert created["doc_id"].startswith("doc_")
    assert len(created["doc_id"]) == 20
    assert created["preloaded"] is False
    assert created["chunk_count"] >= 1
    assert created["issuer_id"] == "ACME"

    # List now shows 4 docs
    assert len(client.get("/v1/rag/documents").json()) == 4

    # Delete created document
    doc_id = created["doc_id"]
    res_del = client.delete(f"/v1/rag/documents/{doc_id}")
    assert res_del.status_code == 200
    assert res_del.json() == {"deleted": doc_id}

    # Deleting again returns 404 ErrorResponse
    res_missing = client.delete(f"/v1/rag/documents/{doc_id}")
    assert res_missing.status_code == 404
    assert res_missing.json()["code"] == "not_found"


def test_rag_multi_agent_query_fixture_mode_and_doc_filtering() -> None:
    client = _client_with_isolated_store()
    docs = client.get("/v1/rag/documents").json()
    vod_doc = next(d for d in docs if d["issuer_id"] == "VOD")

    res = client.post(
        "/v1/rag/query",
        json={
            "question": "What are the main IFRS-16 lease and leverage risks for Vodafone?",
            "doc_ids": [vod_doc["doc_id"]],
            "top_k": 4,
            "workflow": "covenant_risk",
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["query_id"].startswith("qry_")
    assert body["workflow"] == "covenant_risk"
    assert body["mode"] == "fixture"
    assert body["model"] is None
    assert body["total_duration_ms"] >= 0
    assert len(body["steps"]) == 3
    assert [s["agent"] for s in body["steps"]] == [
        "Retriever Agent",
        "Risk & Covenant Extractor Agent",
        "Grounded Synthesizer Agent",
    ]
    assert body["steps"][0]["status"] == "ok"
    assert body["steps"][1]["status"] == "ok"
    assert body["steps"][2]["status"] == "fallback"
    assert len(body["citations"]) >= 1
    assert all(c["doc_id"] == vod_doc["doc_id"] for c in body["citations"])
    assert len(body["key_risks"]) >= 1
    assert any(c["chunk_id"] in body["answer"] for c in body["citations"])


def test_rag_workflow_live_mode_falls_back_gracefully_on_provider_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    store = RagStore(preload=True)
    settings = Settings(mode="live", gemini_api_key=SecretStr("dummy-key-for-test"))

    def _boom(self: Any, request: Any) -> Any:
        raise ProviderError("gemini call failed (429)")

    monkeypatch.setattr("aegis.retrieval.rag.GeminiProvider.complete", _boom)

    response = run_rag_workflow(
        store,
        RagQueryRequest(
            question="Summarize UPS covenant headroom and maturity risks.",
            top_k=3,
            workflow="covenant_risk",
        ),
        settings,
    )
    assert response.mode == "extractive_fallback"
    assert response.model is None
    assert response.verified is True
    assert "Live model unavailable" in response.verification_note
    assert response.steps[-1].agent == "Grounded Synthesizer Agent"
    assert response.steps[-1].status == "fallback"
    assert response.citations
    assert all(c.score > 0 for c in response.citations)
    assert "dummy-key-for-test" not in response.answer


def test_rag_document_create_rejects_invalid_overlap() -> None:
    with pytest.raises(ValueError, match="chunk_overlap"):
        RagDocumentCreate(
            title="Invalid Chunking",
            content="Valid length content for testing chunk overlap validation.",
            chunk_size=200,
            chunk_overlap=200,
        )
