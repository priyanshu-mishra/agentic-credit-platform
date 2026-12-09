"""Unit tests for dynamic public-data SEC EDGAR issuer discovery and opt-in ingest."""

from __future__ import annotations

import json
from dataclasses import dataclass

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient

from aegis.api.routes import discovery
from aegis.config import Settings
from aegis.contracts.discovery import DiscoverIngestRequest
from aegis.contracts.financial import IssuerConfig
from aegis.data.sources.sec_directory import (
    CURATED_PUBLIC_ISSUERS,
    clear_live_index_cache,
    ingest_discovered_issuer,
    search_sec_directory,
)


def _offline_settings(*, sec_user_agent: str | None = None) -> Settings:
    return Settings(mode="fixture", sec_user_agent=sec_user_agent)


def test_curated_index_has_25_distinct_issuers() -> None:
    tickers = [entry.ticker for entry in CURATED_PUBLIC_ISSUERS]
    ciks = [entry.cik for entry in CURATED_PUBLIC_ISSUERS]
    assert len(CURATED_PUBLIC_ISSUERS) == 25
    assert len(set(tickers)) == 25
    assert len(set(ciks)) == 25
    assert all(len(cik) == 10 and cik.isdigit() for cik in ciks)


def test_search_offline_by_ticker_name_and_cik() -> None:
    settings = _offline_settings()

    aapl = search_sec_directory("AAPL", (), settings)
    assert aapl.source == "curated_public_index"
    assert aapl.results[0].ticker == "AAPL"
    assert aapl.results[0].cik == "0000320193"
    assert aapl.results[0].already_tracked is False

    msft = search_sec_directory("msft", (), settings)
    assert msft.results[0].ticker == "MSFT"
    assert msft.results[0].name == "Microsoft Corporation"

    nvda = search_sec_directory("NVIDIA", (), settings)
    assert nvda.results[0].ticker == "NVDA"
    assert nvda.results[0].cik == "0001045810"

    by_cik_padded = search_sec_directory("0000320193", (), settings)
    assert by_cik_padded.results[0].ticker == "AAPL"

    by_cik_unpadded = search_sec_directory("320193", (), settings)
    assert by_cik_unpadded.results[0].ticker == "AAPL"

    empty = search_sec_directory("", (), settings)
    assert len(empty.results) == 15


def test_search_flags_already_tracked_by_ticker_and_cik() -> None:
    settings = _offline_settings()

    by_ticker = search_sec_directory("AAPL", {"AAPL"}, settings)
    assert by_ticker.results[0].ticker == "AAPL"
    assert by_ticker.results[0].already_tracked is True

    by_cik = search_sec_directory("MSFT", {"0000789019"}, settings)
    assert by_cik.results[0].ticker == "MSFT"
    assert by_cik.results[0].already_tracked is True

    untracked = search_sec_directory("NVDA", {"AAPL", "MSFT"}, settings)
    assert untracked.results[0].already_tracked is False


def test_search_live_sec_index_and_fallback() -> None:
    clear_live_index_cache()
    seen_ua: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_ua.append(request.headers.get("User-Agent", ""))
        payload = {
            "0": {"cik_str": 1318605, "ticker": "TSLA", "title": "Tesla, Inc."},
            "1": {"cik_str": 320193, "ticker": "AAPL", "title": "Apple Inc."},
        }
        return httpx.Response(200, content=json.dumps(payload).encode("utf-8"))

    settings = _offline_settings(sec_user_agent="AegisResearch ops@aegis.example")
    live_resp = search_sec_directory(
        "TSLA",
        (),
        settings,
        live=True,
        transport=httpx.MockTransport(handler),
    )
    assert live_resp.source == "sec_live_index"
    assert live_resp.results[0].ticker == "TSLA"
    assert live_resp.results[0].cik == "0001318605"
    assert live_resp.results[0].source == "sec_live_index"
    assert seen_ua == ["AegisResearch ops@aegis.example"]

    def failing_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, content=b"unavailable")

    fallback_resp = search_sec_directory(
        "AAPL",
        (),
        settings,
        live=True,
        transport=httpx.MockTransport(failing_handler),
    )
    assert fallback_resp.source == "curated_public_index"
    assert fallback_resp.results[0].ticker == "AAPL"


def test_ingest_requires_sec_user_agent_fails_closed() -> None:
    req = DiscoverIngestRequest(ticker="AAPL", cik="0000320193", name="Apple Inc.")

    unset = ingest_discovered_issuer(req, _offline_settings(sec_user_agent=None))
    assert unset.status == "requires_sec_user_agent"
    assert unset.filings_loaded == 0
    assert unset.facts_loaded == 0

    malformed = ingest_discovered_issuer(req, _offline_settings(sec_user_agent="not-valid-ua"))
    assert malformed.status == "requires_sec_user_agent"
    assert "not-valid-ua" not in malformed.message


def test_ingest_already_tracked_checks_config_and_db_ids() -> None:
    ups_req = DiscoverIngestRequest(
        ticker="UPS",
        cik="0001090727",
        name="United Parcel Service, Inc.",
    )
    ups_resp = ingest_discovered_issuer(ups_req, _offline_settings())
    assert ups_resp.status == "already_tracked"

    aapl_req = DiscoverIngestRequest(ticker="AAPL", cik="320193", name="Apple Inc.")
    db_tracked = ingest_discovered_issuer(
        aapl_req,
        _offline_settings(),
        tracked_ids={"AAPL"},
    )
    assert db_tracked.status == "already_tracked"
    assert db_tracked.cik == "0000320193"


def test_ingest_fetches_submissions_and_companyfacts_via_sec_client() -> None:
    req = DiscoverIngestRequest(ticker="AAPL", cik="320193", name="Apple Inc.")

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/submissions/CIK0000320193.json"):
            doc = {
                "name": "Apple Inc.",
                "filings": {
                    "recent": {
                        "accessionNumber": ["0001-25-0001", "0001-25-0002", "0001-24-0003"],
                        "form": ["10-K", "10-Q", "10-Q"],
                    }
                },
            }
            return httpx.Response(200, content=json.dumps(doc).encode("utf-8"))
        if request.url.path.endswith("/companyfacts/CIK0000320193.json"):
            doc = {
                "facts": {
                    "us-gaap": {
                        "Revenues": {"units": {"USD": [{"val": 100}, {"val": 110}]}},
                        "Assets": {"units": {"USD": [{"val": 500}]}},
                    }
                }
            }
            return httpx.Response(200, content=json.dumps(doc).encode("utf-8"))
        return httpx.Response(404)

    settings = _offline_settings(sec_user_agent="AegisResearch ops@aegis.example")
    resp = ingest_discovered_issuer(req, settings, transport=httpx.MockTransport(handler))
    assert resp.status == "previewed"
    assert resp.issuer_id == "AAPL"
    assert resp.cik == "0000320193"
    assert resp.filings_loaded == 3
    assert resp.facts_loaded == 3


def test_ingest_handles_sec_http_error_without_crashing() -> None:
    req = DiscoverIngestRequest(ticker="AAPL", cik="0000320193", name="Apple Inc.")

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404, content=b"not found")

    settings = _offline_settings(sec_user_agent="AegisResearch ops@aegis.example")
    resp = ingest_discovered_issuer(req, settings, transport=httpx.MockTransport(handler))
    assert resp.status == "error"
    assert "404" in resp.message
    assert "ops@aegis.example" not in resp.message


@dataclass
class _FakeRepo:
    issuers: tuple[IssuerConfig, ...]
    fail_with: Exception | None = None

    def list_issuers(self) -> tuple[IssuerConfig, ...]:
        if self.fail_with is not None:
            raise self.fail_with
        return self.issuers


def test_discovery_fastapi_routes() -> None:
    app = FastAPI()
    app.state.settings = _offline_settings(sec_user_agent=None)
    app.state.repository = _FakeRepo(
        issuers=(
            IssuerConfig(
                issuer_id="AAPL",
                name="Apple Inc.",
                cik="0000320193",
                lei=None,
                country="US",
                accounting_standard="us-gaap",
                reporting_currency="USD",
                fiscal_year_end="09-30",
                frequency="quarterly",
                entity_scope="consolidated",
                allowed_forms=("10-K", "10-Q"),
            ),
        )
    )
    app.include_router(discovery.router)
    client = TestClient(app)

    search_aapl = client.get("/v1/discovery/search", params={"q": "AAPL"})
    assert search_aapl.status_code == 200
    assert search_aapl.headers["Cache-Control"] == "no-store"
    body = search_aapl.json()
    assert body["source"] == "curated_public_index"
    assert body["results"][0]["ticker"] == "AAPL"
    assert body["results"][0]["already_tracked"] is True

    search_nvda = client.get("/v1/discovery/search", params={"q": "NVIDIA"})
    assert search_nvda.status_code == 200
    nvda_body = search_nvda.json()
    assert nvda_body["results"][0]["ticker"] == "NVDA"
    assert nvda_body["results"][0]["already_tracked"] is False

    ingest_nvda = client.post(
        "/v1/discovery/ingest",
        json={"ticker": "NVDA", "cik": "0001045810", "name": "NVIDIA Corporation"},
    )
    assert ingest_nvda.status_code == 200
    assert ingest_nvda.json()["status"] == "requires_sec_user_agent"

    ingest_aapl = client.post(
        "/v1/discovery/ingest",
        json={"ticker": "AAPL", "cik": "0000320193", "name": "Apple Inc."},
    )
    assert ingest_aapl.status_code == 200
    assert ingest_aapl.json()["status"] == "already_tracked"

    invalid = client.post(
        "/v1/discovery/ingest",
        json={"ticker": "bad ticker!", "cik": "abc", "name": "X"},
    )
    assert invalid.status_code == 422


def test_discovery_search_survives_unavailable_database() -> None:
    app = FastAPI()
    app.state.settings = _offline_settings(sec_user_agent=None)
    app.state.repository = _FakeRepo(
        issuers=(),
        fail_with=RuntimeError("connection refused"),
    )
    app.include_router(discovery.router)
    client = TestClient(app)

    search_aapl = client.get("/v1/discovery/search", params={"q": "AAPL"})
    assert search_aapl.status_code == 200
    assert search_aapl.headers["Cache-Control"] == "no-store"
    body = search_aapl.json()
    assert body["source"] == "curated_public_index"
    assert len(body["results"]) >= 1
    assert body["results"][0]["ticker"] == "AAPL"
    assert body["results"][0]["already_tracked"] is False

    ingest_ups = client.post(
        "/v1/discovery/ingest",
        json={"ticker": "UPS", "cik": "0001090727", "name": "United Parcel Service, Inc."},
    )
    assert ingest_ups.status_code == 200
    assert ingest_ups.json()["status"] == "already_tracked"
