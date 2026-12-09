"""Coverage endpoint on Postgres with a loaded synthetic issuer."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from aegis.api.app import create_app
from aegis.config import Settings
from aegis.data.loader import load_issuer
from aegis.data.repository import Repository
from tests.integration.conftest import FakeStore
from tests.integration.test_metrics_drilldown import _raw_payloads
from tests.unit.kernel_factory import QUARTERLY, full_quarterly_book

pytestmark = pytest.mark.db


@pytest.fixture
def client(repo: Repository) -> TestClient:
    subs, cf = _raw_payloads(full_quarterly_book())
    store = FakeStore(
        QUARTERLY.issuer_id,
        [
            ("sec_submissions", "https://data.sec.gov/submissions/CIK0000000001.json", subs),
            (
                "sec_companyfacts",
                "https://data.sec.gov/api/xbrl/companyfacts/CIK0000000001.json",
                cf,
            ),
        ],
    )
    load_issuer(repo, store, QUARTERLY)
    app = create_app(Settings())
    app.state.repository = repo
    return TestClient(app, raise_server_exceptions=False)


def test_coverage_report_for_loaded_issuer(client: TestClient) -> None:
    res = client.get("/v1/coverage", params={"as_of": "2026-06-30T00:00:00Z"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert [i["issuer_id"] for i in body["issuers"]] == ["SYNQ"]
    issuer = body["issuers"][0]
    assert issuer["source"] == "sec"
    assert issuer["periods_returned"] >= 1
    assert body["snapshot_ids"]["SYNQ"] == issuer["snapshot_id"]
    assert body["mixed_frequency"] is False

    one = client.get("/v1/coverage", params={"as_of": "2026-06-30T00:00:00Z", "issuer": "SYNQ"})
    assert one.status_code == 200
    assert one.json() == body


def test_coverage_requires_timezone(client: TestClient) -> None:
    res = client.get("/v1/coverage", params={"as_of": "2026-06-30T00:00:00"})
    assert res.status_code == 422
    assert res.json()["code"] == "invalid_request"
    assert client.get("/v1/coverage").status_code == 422


def test_coverage_unknown_issuer_404(client: TestClient) -> None:
    res = client.get("/v1/coverage", params={"as_of": "2026-06-30T00:00:00Z", "issuer": "NOPE"})
    assert res.status_code == 404
