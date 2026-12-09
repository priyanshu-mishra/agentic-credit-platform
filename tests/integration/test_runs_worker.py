"""Worker end to end with a fake graph: queued -> waiting_approval -> (approval) -> published."""

from __future__ import annotations

import sys
from collections.abc import Iterator
from types import ModuleType, SimpleNamespace
from typing import Any, cast

import pytest

from aegis.contracts.runs import ApprovalRequest
from aegis.runs import services as services_module
from aegis.runs import worker
from aegis.runs.repository import LeaseLost, RunRepository
from aegis.runs.services import DbRunServices
from tests.integration.test_runs_support import make_revision, make_run, new_runs

pytestmark = pytest.mark.db


@pytest.fixture
def runs(migrated_db: str) -> Iterator[RunRepository]:
    yield from new_runs(migrated_db)


def fake_execute(services: Any) -> tuple[str, str | None]:
    decision = services.latest_decision()
    run_id = services.run.run_id
    if decision is None:
        services.emit("run.started", {"mode": services.run.mode})
        revision = make_revision(run_id)
        services.save_revision(revision)
        services.emit("approval.required", {"revision_hash": revision.revision_hash})
        return "waiting_approval", None
    if decision.decision == "approve":
        services.publish(decision.revision_hash)
        return "published", None
    return "rejected", None


@pytest.fixture
def wired(migrated_db: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AEGIS_DATABASE_URL", migrated_db)
    graph = ModuleType("aegis.orchestration.graph")
    graph.execute = fake_execute  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "aegis.orchestration.graph", graph)
    monkeypatch.setattr(worker, "_build_provider", lambda settings: object())
    monkeypatch.setattr(worker, "_build_tools", lambda repo: object())
    monkeypatch.setattr(services_module, "rebuild_budget", lambda runs, run: object())


@pytest.mark.usefixtures("wired")
def test_worker_once_drives_run_to_published(runs: RunRepository) -> None:
    run = make_run(runs, "key-worker-001")
    assert worker.worker_main(["--once"]) == 0
    parked = runs.get(run.run_id)
    assert parked is not None and parked.status == "waiting_approval"
    assert parked.current_revision_hash is not None

    assert worker.worker_main(["--once"]) == 0  # nothing queued: no-op
    again = runs.get(run.run_id)
    assert again is not None and again.status == "waiting_approval"

    runs.record_approval(
        run.run_id,
        ApprovalRequest(revision_hash=parked.current_revision_hash, decision="approve"),
        idempotency_key="key-worker-appr",
    )
    assert worker.worker_main(["--once"]) == 0
    done = runs.get(run.run_id)
    assert done is not None and done.status == "published"
    assert runs.publications(run.run_id) == [parked.current_revision_hash]
    types = [e.type for e in runs.events_after(run.run_id)]
    assert types == ["run.started", "approval.required", "approval.recorded", "run.terminal"]
    assert runs.events_after(run.run_id)[-1].payload["status"] == "published"


@pytest.mark.usefixtures("wired")
def test_worker_marks_failed_when_graph_crashes(
    runs: RunRepository, monkeypatch: pytest.MonkeyPatch
) -> None:
    def boom(services: Any) -> tuple[str, str | None]:
        raise RuntimeError("secret detail")

    graph = ModuleType("aegis.orchestration.graph")
    graph.execute = boom  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "aegis.orchestration.graph", graph)
    run = make_run(runs, "key-worker-002")
    worker.worker_main(["--once"])
    failed = runs.get(run.run_id)
    assert failed is not None and failed.status == "failed"
    assert failed.error is not None and "secret detail" not in failed.error


@pytest.mark.usefixtures("wired")
def test_stale_worker_services_raise_lease_lost(runs: RunRepository) -> None:
    run = make_run(runs, "key-worker-003")
    leased = runs.lease_next("w1")
    assert leased is not None
    services = DbRunServices(
        runs=runs,
        run=leased[0],
        epoch=leased[1],
        provider=cast(Any, SimpleNamespace()),
        tools=cast(Any, SimpleNamespace()),
        repo=cast(Any, SimpleNamespace()),
    )
    assert services.emit("run.started", {}) == 1
    assert services.cancelled() is False
    runs.cancel(run.run_id)
    assert services.cancelled() is True
    runs.set_status(run.run_id, leased[1], "cancelled")
    with pytest.raises(LeaseLost):
        services.emit("node.started", {})


def test_rebuild_budget_from_model_events(runs: RunRepository) -> None:
    pytest.importorskip("aegis.harness.budget")
    run = make_run(runs, "key-budget-001")
    leased = runs.lease_next("w1")
    assert leased is not None
    for tokens in (100, None):
        runs.append_event(
            run.run_id,
            "model.completed",
            {"input_tokens": tokens, "output_tokens": 5 if tokens else None},
            epoch=leased[1],
        )
    ledger = services_module.rebuild_budget(runs, leased[0])
    snap = ledger.snapshot()
    assert snap["calls"] == 2 and snap["tokens"] == 105
