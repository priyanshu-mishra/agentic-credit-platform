"""Runs API: idempotent create, SSE resume, approvals, cancel, reports."""

from __future__ import annotations

import json
import threading
import time
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from aegis.api.app import create_app
from aegis.api.routes import runs as runs_routes
from aegis.config import Settings
from aegis.data.repository import Repository
from aegis.runs.repository import RunRepository
from tests.integration.conftest import make_issuer
from tests.integration.test_runs_support import make_run, new_runs, waiting_run

pytestmark = pytest.mark.db

BODY: dict[str, Any] = {
    "question": "Compare the credit profiles of TST.",
    "issuer_ids": ["TST"],
    "as_of": "2026-11-30T00:00:00Z",
}


@pytest.fixture
def runs(migrated_db: str) -> Iterator[RunRepository]:
    yield from new_runs(migrated_db)


@pytest.fixture
def client(repo: Repository, runs: RunRepository, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    repo.upsert_issuers([make_issuer("TST")])
    monkeypatch.setattr(runs_routes, "POLL_SECONDS", 0.05)
    monkeypatch.setattr(runs_routes, "TERMINAL_LINGER_SECONDS", 0.0)
    app = create_app(Settings())
    app.state.repository = repo
    app.state.run_repository = runs
    return TestClient(app, raise_server_exceptions=False)


def _post(client: TestClient, key: str, body: dict[str, Any] | None = None) -> Any:
    return client.post("/v1/runs", json=body or BODY, headers={"Idempotency-Key": key})


def test_create_run_is_idempotent(client: TestClient) -> None:
    first = _post(client, "key-api-create-1")
    assert first.status_code == 202, first.text
    assert first.json()["status"] == "queued" and first.json()["mode"] == "fixture"
    again = _post(client, "key-api-create-1")
    assert again.status_code == 202 and again.json()["run_id"] == first.json()["run_id"]
    other = _post(client, "key-api-create-1", {**BODY, "question": "A different question."})
    assert other.status_code == 409 and other.json()["code"] == "conflict"
    assert len(client.get("/v1/runs").json()) == 1


def test_create_run_validation(client: TestClient) -> None:
    assert client.post("/v1/runs", json=BODY).status_code == 422  # key required
    assert _post(client, "short").status_code == 422
    unknown = _post(client, "key-api-unknown", {**BODY, "issuer_ids": ["NOPE"]})
    assert unknown.status_code == 422 and "NOPE" in unknown.json()["message"]
    future = _post(client, "key-api-future1", {**BODY, "as_of": "2999-01-01T00:00:00Z"})
    assert future.status_code == 422
    naive = _post(client, "key-api-naive-1", {**BODY, "as_of": "2026-11-30T00:00:00"})
    assert naive.status_code == 422


def test_get_run_detail_and_report(client: TestClient, runs: RunRepository) -> None:
    run, _, revision = waiting_run(runs)
    detail = client.get(f"/v1/runs/{run.run_id}")
    assert detail.status_code == 200
    body = detail.json()
    assert body["run"]["status"] == "waiting_approval"
    assert body["revision"]["revision_hash"] == revision.revision_hash
    assert body["approvals"] == [] and body["last_seq"] == 0
    report = client.get(f"/v1/reports/{revision.revision_hash}")
    assert report.status_code == 200 and report.json()["revision"] == 1
    assert client.get("/v1/runs/run_" + "0" * 32).status_code == 404
    assert client.get("/v1/runs/bad").status_code == 422
    assert client.get("/v1/reports/rev_" + "0" * 64).status_code == 404


def _read_sse(client: TestClient, url: str, headers: dict[str, str] | None = None) -> list[Any]:
    events: list[Any] = []
    with client.stream("GET", url, headers=headers or {}) as response:
        assert response.status_code == 200
        event_id = ""
        for line in response.iter_lines():
            if line.startswith("id:"):
                event_id = line[3:].strip()
            elif line.startswith("data:"):
                events.append((int(event_id), json.loads(line[5:])))
    return events


def test_sse_resumes_without_duplicates_and_closes_on_terminal(
    client: TestClient, runs: RunRepository
) -> None:
    run = make_run(runs, "key-sse-00001")
    leased = runs.lease_next("w1")
    assert leased is not None
    epoch = leased[1]
    runs.append_event(run.run_id, "run.started", {}, epoch=epoch)
    runs.append_event(run.run_id, "node.started", {"node": "plan"}, epoch=epoch)

    def finish() -> None:
        time.sleep(0.3)
        runs.append_event(run.run_id, "node.completed", {"node": "plan"}, epoch=epoch)
        runs.set_status(run.run_id, epoch, "failed", error="boom")

    thread = threading.Thread(target=finish)
    thread.start()
    full = _read_sse(client, f"/v1/runs/{run.run_id}/events")
    thread.join()
    assert [seq for seq, _ in full] == [1, 2, 3, 4]
    assert full[-1][1]["type"] == "run.terminal" and full[-1][1]["payload"]["status"] == "failed"
    assert full[0][1]["run_id"] == run.run_id and full[0][1]["schema_version"] == 1

    resumed = _read_sse(client, f"/v1/runs/{run.run_id}/events", {"Last-Event-ID": "2"})
    assert [seq for seq, _ in resumed] == [3, 4]
    via_query = _read_sse(client, f"/v1/runs/{run.run_id}/events?after=3")
    assert [seq for seq, _ in via_query] == [4]
    assert client.get("/v1/runs/run_" + "0" * 32 + "/events").status_code == 404
    assert (
        client.get(f"/v1/runs/{run.run_id}/events", headers={"Last-Event-ID": "x"}).status_code
        == 422
    )


def _approve(client: TestClient, run_id: str, key: str, **body: Any) -> Any:
    return client.post(f"/v1/runs/{run_id}/approvals", json=body, headers={"Idempotency-Key": key})


def test_approval_flow(client: TestClient, runs: RunRepository) -> None:
    run, _, revision = waiting_run(runs)
    h = revision.revision_hash
    stale = _approve(
        client, run.run_id, "key-appr-api-0", revision_hash="rev_" + "0" * 64, decision="approve"
    )
    assert stale.status_code == 409 and "stale" in stale.json()["message"]
    no_reason = _approve(client, run.run_id, "key-appr-api-1", revision_hash=h, decision="reject")
    assert no_reason.status_code == 422
    blank = _approve(
        client, run.run_id, "key-appr-api-1", revision_hash=h, decision="reject", reason="  "
    )
    assert blank.status_code == 422
    assert (
        _approve(
            client, "run_" + "0" * 32, "key-appr-api-2", revision_hash=h, decision="approve"
        ).status_code
        == 404
    )

    ok = _approve(client, run.run_id, "key-appr-api-3", revision_hash=h, decision="approve")
    assert ok.status_code == 202, ok.text
    assert ok.json()["decision"] == "approve" and ok.json()["reviewer"] == "owner"
    replay = _approve(client, run.run_id, "key-appr-api-3", revision_hash=h, decision="approve")
    assert replay.status_code == 202 and replay.json() == ok.json()
    detail = client.get(f"/v1/runs/{run.run_id}").json()
    assert detail["run"]["status"] == "queued" and len(detail["approvals"]) == 1
    again = _approve(client, run.run_id, "key-appr-api-4", revision_hash=h, decision="approve")
    assert again.status_code == 409  # no longer waiting for approval


def test_cancel_endpoint(client: TestClient, runs: RunRepository) -> None:
    run = make_run(runs, "key-cancel-api")
    res = client.post(f"/v1/runs/{run.run_id}/cancel")
    assert res.status_code == 202 and res.json()["status"] == "cancelled"
    assert client.post(f"/v1/runs/{run.run_id}/cancel").status_code == 409
    assert client.post("/v1/runs/run_" + "0" * 32 + "/cancel").status_code == 404

    running = make_run(runs, "key-cancel-run")
    assert runs.lease_next("w1") is not None
    cancelled = client.post(f"/v1/runs/{running.run_id}/cancel")
    assert cancelled.json()["status"] == "cancel_requested"
