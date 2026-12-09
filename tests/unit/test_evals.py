"""Unit tests for paired single-agent vs multi-agent architecture benchmarks (M7)."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError

from aegis.api.routes import evals as evals_route
from aegis.config import Settings
from aegis.contracts.evals import BenchmarkRunRequest, PairedBenchmarkResult
from aegis.harness.providers import ProviderError
from aegis.runs.benchmarks import BenchmarkStore, run_paired_benchmark


def test_benchmark_run_request_validation() -> None:
    default_req = BenchmarkRunRequest()
    assert default_req.issuer_ids == ("UPS", "VOD", "CMCSA")
    assert default_req.as_of == "2026-11-30T00:00:00Z"

    normalized = BenchmarkRunRequest(issuer_ids=(" ups ", "vod", "UPS"))
    assert normalized.issuer_ids == ("UPS", "VOD")

    with pytest.raises(ValidationError):
        BenchmarkRunRequest(issuer_ids=())

    with pytest.raises(ValidationError):
        BenchmarkRunRequest(issuer_ids=("UPS", "VOD", "CMCSA", "VZ", "ATT", "FDX"))

    with pytest.raises(ValidationError):
        BenchmarkRunRequest(as_of="not-a-timestamp")

    with pytest.raises(ValidationError):
        BenchmarkRunRequest.model_validate({"unknown_field": 123})


def test_benchmark_store_preseeded_and_thread_safe() -> None:
    store = BenchmarkStore(preseed=True)
    initial = store.list_results()
    assert len(initial) == 2

    for item in initial:
        assert item.issuer_ids == ("UPS", "VOD", "CMCSA")
        assert item.simulated is True
        assert item.disclaimer is not None and "PLACEHOLDER SIMULATION" in item.disclaimer
        assert item.multi_agent.mode == "fixture"
        assert item.single_agent.mode == "fixture"
        assert item.multi_agent.variant == "multi_agent_parallel"
        assert item.single_agent.variant == "single_agent_baseline"
        assert item.latency_delta_ms == item.multi_agent.wall_ms - item.single_agent.wall_ms
        assert item.token_delta == item.multi_agent.total_tokens - item.single_agent.total_tokens
        assert item.verdict

    assert store.get_result("bench_placeholder_001") is not None
    assert store.get_result("bench_missing") is None

    # Concurrent inserts do not drop records.
    settings = Settings(mode="fixture")

    def _run_one(idx: int) -> PairedBenchmarkResult:
        req = BenchmarkRunRequest(
            issuer_ids=("UPS", "VOD"),
            question=f"Concurrent benchmark trial #{idx} leverage and liquidity comparison.",
        )
        return run_paired_benchmark(store, req, settings)

    with ThreadPoolExecutor(max_workers=4) as pool:
        created = list(pool.map(_run_one, range(4)))

    assert len(created) == 4
    assert len(store.list_results()) == 6


def test_run_paired_benchmark_fixture_mode() -> None:
    store = BenchmarkStore(preseed=False)
    settings = Settings(mode="fixture")
    req = BenchmarkRunRequest()

    result = run_paired_benchmark(store, req, settings)

    assert result.benchmark_id.startswith("bench_")
    assert result.issuer_ids == ("UPS", "VOD", "CMCSA")
    assert result.multi_agent.mode == "fixture"
    assert result.multi_agent.model is None
    assert result.multi_agent.model_calls == 0
    assert result.multi_agent.total_tokens == 0
    assert result.multi_agent.claims_count == 10
    assert result.multi_agent.checks_passed == 9
    assert result.multi_agent.checks_failed == 0
    assert result.multi_agent.hard_failures == 0
    assert result.multi_agent.repair_cycles == 1
    assert result.multi_agent.passed is True

    assert result.single_agent.mode == "fixture"
    assert result.single_agent.model is None
    assert result.single_agent.claims_count == 10
    assert result.single_agent.checks_passed + result.single_agent.checks_failed == 9
    assert result.single_agent.hard_failures >= 1
    assert result.single_agent.repair_cycles == 0
    assert result.single_agent.passed is False

    assert result.latency_delta_ms == result.multi_agent.wall_ms - result.single_agent.wall_ms
    assert result.token_delta == result.multi_agent.total_tokens - result.single_agent.total_tokens
    assert "reducing hard failures" in result.verdict
    assert store.list_results()[0] == result

    # Single-issuer fixture run also executes cleanly and compares both variants.
    single_req = BenchmarkRunRequest(issuer_ids=("UPS",))
    single_res = run_paired_benchmark(store, single_req, settings)
    assert single_res.multi_agent.claims_count == 3
    assert single_res.multi_agent.passed is True
    assert single_res.single_agent.hard_failures >= 1
    assert single_res.single_agent.passed is False


def test_run_paired_benchmark_live_mode_graceful_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import aegis.harness.gemini as gemini_mod

    class _FailingGemini:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        def complete(self, request: Any) -> Any:
            raise ProviderError("upstream quota exceeded for secret-token")

    monkeypatch.setattr(gemini_mod, "GeminiProvider", _FailingGemini)

    store = BenchmarkStore(preseed=False)
    settings = Settings(mode="live", gemini_api_key=SecretStr("super-secret-test-key"))
    result = run_paired_benchmark(store, BenchmarkRunRequest(issuer_ids=("UPS", "VOD")), settings)

    assert result.multi_agent.passed is True
    assert result.multi_agent.mode == "fixture"
    assert result.multi_agent.model is None
    assert "super-secret-test-key" not in result.verdict
    assert "upstream quota" not in result.verdict


def _make_evals_client() -> TestClient:
    app = FastAPI()
    app.state.settings = Settings(mode="fixture")
    app.state.benchmark_store = BenchmarkStore(preseed=True)
    app.include_router(evals_route.router)
    return TestClient(app)


def test_evals_router_endpoints() -> None:
    client = _make_evals_client()

    res_list = client.get("/v1/evals/benchmarks")
    assert res_list.status_code == 200
    assert res_list.headers.get("cache-control") == "no-store"
    initial = res_list.json()
    assert len(initial) == 2
    assert initial[0]["benchmark_id"] == "bench_placeholder_001"
    assert initial[0]["simulated"] is True
    assert initial[0]["multi_agent"]["mode"] == "fixture"

    payload = {
        "issuer_ids": ["UPS", "VOD", "DHL"],
        "as_of": "2026-11-30T00:00:00Z",
        "question": "Compare net leverage and free cash flow across UPS, VOD, and DHL.",
    }
    res_create = client.post("/v1/evals/benchmarks", json=payload)
    assert res_create.status_code == 201
    assert res_create.headers.get("cache-control") == "no-store"
    created = res_create.json()
    assert created["benchmark_id"].startswith("bench_")
    assert created["issuer_ids"] == ["UPS", "VOD", "DHL"]
    assert created["multi_agent"]["passed"] is True
    assert created["single_agent"]["passed"] is False
    assert created["latency_delta_ms"] == (
        created["multi_agent"]["wall_ms"] - created["single_agent"]["wall_ms"]
    )
    assert created["token_delta"] == (
        created["multi_agent"]["total_tokens"] - created["single_agent"]["total_tokens"]
    )

    res_list_after = client.get("/v1/evals/benchmarks")
    assert res_list_after.status_code == 200
    after = res_list_after.json()
    assert len(after) == 3
    assert after[0]["benchmark_id"] == created["benchmark_id"]

    # Invalid payload or unknown issuer returns 422.
    res_bad = client.post("/v1/evals/benchmarks", json={"issuer_ids": []})
    assert res_bad.status_code == 422

    res_unknown = client.post("/v1/evals/benchmarks", json={"issuer_ids": ["UNKNOWN_CO"]})
    assert res_unknown.status_code == 422
