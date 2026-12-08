from __future__ import annotations

import json
import random
from datetime import UTC, datetime
from pathlib import Path

import httpx
import pytest

from aegis.contracts.financial import IssuerConfig
from aegis.data import ingest
from aegis.data.ingest import ingest_issuer, ingest_main
from aegis.data.raw_store import RawStore
from aegis.data.sources.sec import SecClient

UA = "Test Person test.person@example.com"
ISSUER = IssuerConfig(
    issuer_id="UPS",
    name="UPS",
    cik="0001090727",
    country="US",
    accounting_standard="us-gaap",
    reporting_currency="USD",
    fiscal_year_end="12-31",
    frequency="quarterly",
    allowed_forms=("10-K",),
)
NOW = datetime(2026, 12, 8, 9, 0, tzinfo=UTC)

BODIES = {
    "/submissions/CIK0001090727.json": json.dumps(
        {"filings": {"files": [{"name": "CIK0001090727-submissions-001.json"}]}}
    ).encode(),
    "/submissions/CIK0001090727-submissions-001.json": b'{"older": true}',
    "/api/xbrl/companyfacts/CIK0001090727.json": b'{"facts": {}}',
}


def handler(request: httpx.Request) -> httpx.Response:
    body = BODIES.get(request.url.path)
    return httpx.Response(200, content=body) if body is not None else httpx.Response(404)


def client() -> SecClient:
    return SecClient(
        UA,
        transport=httpx.MockTransport(handler),
        sleep=lambda _s: None,
        rng=random.Random(0),  # noqa: S311
    )


def test_ingest_issuer_three_artifacts_then_idempotent(tmp_path: Path) -> None:
    store = RawStore(tmp_path)
    first = ingest_issuer(client(), store, ISSUER, lambda: NOW)
    assert len(first) == 3
    assert all(created for _, created in first)
    assert [r.kind for r, _ in first] == ["sec_submissions", "sec_submissions", "sec_companyfacts"]
    second = ingest_issuer(client(), store, ISSUER, lambda: NOW)
    assert len(second) == 3
    assert not any(created for _, created in second)
    assert len(store.records()) == 3
    store.verify_all()


def test_naive_now_rejected(tmp_path: Path) -> None:
    with pytest.raises(ValueError):
        ingest_issuer(client(), RawStore(tmp_path), ISSUER, lambda: datetime(2026, 1, 1))


def test_ingest_main_requires_user_agent(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.chdir(tmp_path)  # no .env here
    calls: list[int] = []

    def fail(*args: object, **kwargs: object) -> None:
        calls.append(1)
        raise AssertionError("SecClient must not be constructed")

    monkeypatch.setattr(ingest, "SecClient", fail)
    assert ingest_main(["sec", "--issuer", "UPS", "VOD"]) == 2
    assert "AEGIS_SEC_USER_AGENT" in capsys.readouterr().err
    assert calls == []


def test_ingest_main_unknown_issuer(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("AEGIS_SEC_USER_AGENT", UA)
    assert ingest_main(["sec", "--issuer", "NOPE"]) == 2
    assert UA not in capsys.readouterr().err
