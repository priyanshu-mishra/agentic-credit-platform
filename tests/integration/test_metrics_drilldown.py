"""End to end on Postgres: raw synthetic artifacts -> loader -> API metrics -> calculation ->
evidence -> artifact hash. Synthetic data only; the real compute function is used."""

from __future__ import annotations

import json
from collections import defaultdict
from typing import Any

import pytest
from fastapi.testclient import TestClient

from aegis.api.app import create_app
from aegis.config import Settings
from aegis.contracts.financial import FactRecord
from aegis.data.loader import load_issuer
from aegis.data.repository import Repository
from tests.integration.conftest import FakeStore
from tests.unit.kernel_factory import QUARTERLY, full_quarterly_book

pytestmark = pytest.mark.db


def _raw_payloads(facts: list[FactRecord]) -> tuple[bytes, bytes]:
    accepted: dict[str, str] = {}
    units: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for f in facts:
        accepted[f.accession] = f.available_at.strftime("%Y-%m-%dT%H:%M:%S.000Z")
        entry: dict[str, Any] = {
            "end": f.period_end.isoformat(),
            "val": str(f.value),
            "accn": f.accession,
            "form": "10-Q",
        }
        if f.period_start:
            entry["start"] = f.period_start.isoformat()
        units[f.concept].append(entry)
    submissions = {
        "filings": {
            "recent": {
                "accessionNumber": list(accepted),
                "form": ["10-Q"] * len(accepted),
                "acceptanceDateTime": list(accepted.values()),
                "filingDate": [v[:10] for v in accepted.values()],
            }
        }
    }
    companyfacts = {"facts": {"us-gaap": {c: {"units": {"USD": e}} for c, e in units.items()}}}
    # Values as JSON numbers, exactly as written (strings would also be accepted by Decimal).
    cf = json.dumps(companyfacts)
    for f in facts:
        cf = cf.replace(f'"val": "{f.value}"', f'"val": {f.value}')
    return json.dumps(submissions).encode(), cf.encode()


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
    report = load_issuer(repo, store, QUARTERLY)
    assert report.facts_inserted == len(full_quarterly_book())
    app = create_app(Settings())
    app.state.repository = repo
    return TestClient(app, raise_server_exceptions=False)


def test_metric_to_evidence_drilldown(client: TestClient, repo: Repository) -> None:
    res = client.get("/v1/issuers/SYNQ/metrics", params={"as_of": "2026-06-30T00:00:00Z"})
    assert res.status_code == 200, res.text
    body = res.json()
    q3 = next(p for p in body["periods"] if p["period_end"] == "2025-09-30")
    gross = q3["metrics"]["gross_leverage"]
    assert (
        gross["value"] == "2.090909090909090909090909090909091"
    )  # 1150/550 at 34 digits, exact through Postgres + JSON

    calc = client.get(f"/v1/calculations/{gross['calculation_id']}")
    assert calc.status_code == 200, calc.text
    calc_body = calc.json()
    assert calc_body["formula"].startswith("total_debt / reported_ebitda_ltm")
    assert len(calc_body["evidence_ids"]) == 1 + 3 + 3  # debt instant + two LTM identities

    artifact_shas = {a.sha256 for a in repo.artifacts_for_issuer("SYNQ")}
    for evidence_id in calc_body["evidence_ids"]:
        ev = client.get(f"/v1/evidence/{evidence_id}")
        assert ev.status_code == 200, ev.text
        detail = ev.json()
        assert detail["artifact"]["sha256"] in artifact_shas
        assert detail["fact"]["locator"].startswith("/facts/us-gaap/")
        assert detail["filing_index_url"].startswith("https://www.sec.gov/Archives/edgar/data/1/")


def test_as_of_before_q3_filing_hides_q3(client: TestClient) -> None:
    res = client.get("/v1/issuers/SYNQ/metrics", params={"as_of": "2025-10-01T00:00:00Z"})
    assert res.status_code == 200, res.text
    ends = {p["period_end"] for p in res.json()["periods"]}
    assert "2025-09-30" not in ends and "2025-06-30" in ends


def test_repeated_requests_are_idempotent(client: TestClient) -> None:
    params = {"as_of": "2026-06-30T00:00:00Z"}
    first = client.get("/v1/issuers/SYNQ/metrics", params=params).json()
    second = client.get("/v1/issuers/SYNQ/metrics", params=params).json()
    assert first == second  # immutable tables + content ids: re-insert is a no-op
