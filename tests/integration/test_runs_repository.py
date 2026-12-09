"""Run repository against PostgreSQL: idempotency, leases, fencing, events, approvals, publish."""

from __future__ import annotations

import threading
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from aegis.contracts.runs import ApprovalRequest
from aegis.runs.repository import (
    IdempotencyConflict,
    LeaseLost,
    PublicationRefused,
    RunRepository,
    StateConflict,
)
from tests.integration.test_runs_support import (
    make_revision,
    make_run,
    new_runs,
    run_body,
    waiting_run,
)

pytestmark = pytest.mark.db


@pytest.fixture
def runs(migrated_db: str) -> Iterator[RunRepository]:
    yield from new_runs(migrated_db)


def test_create_is_idempotent_by_key_and_body(runs: RunRepository) -> None:
    first, created = runs.create(
        run_body(), idempotency_key="key-create-1", mode="fixture", model=None
    )
    again, created_again = runs.create(
        run_body(), idempotency_key="key-create-1", mode="fixture", model=None
    )
    assert created and not created_again
    assert again.run_id == first.run_id and first.status == "queued"
    with pytest.raises(IdempotencyConflict):
        runs.create(
            run_body("Something else."), idempotency_key="key-create-1", mode="fixture", model=None
        )
    assert len(runs.list_runs()) == 1


def test_lease_skip_locked_gives_different_runs(runs: RunRepository) -> None:
    a, b = make_run(runs, "key-lease-aa"), make_run(runs, "key-lease-bb")
    barrier = threading.Barrier(2)

    def lease(owner: str) -> str:
        barrier.wait()
        leased = runs.lease_next(owner)
        assert leased is not None
        return leased[0].run_id

    with ThreadPoolExecutor(2) as pool:
        got = list(pool.map(lease, ["w1", "w2"]))
    assert sorted(got) == sorted([a.run_id, b.run_id])
    assert runs.lease_next("w3") is None
    run = runs.get(a.run_id)
    assert run is not None and run.status == "running"


def test_expired_lease_requeued_and_stale_epoch_fenced(runs: RunRepository) -> None:
    run = make_run(runs, "key-expire-1")
    leased = runs.lease_next("w1", lease_seconds=30)
    assert leased is not None
    epoch1 = leased[1]
    assert runs.append_event(run.run_id, "run.started", {}, epoch=epoch1) == 1
    assert runs.requeue_expired() == []  # lease still valid
    assert runs.requeue_expired(now=datetime.now(UTC) + timedelta(seconds=60)) == [run.run_id]
    assert runs.heartbeat(run.run_id, "w1", epoch1) is False
    with pytest.raises(LeaseLost):
        runs.append_event(run.run_id, "node.started", {}, epoch=epoch1)
    leased2 = runs.lease_next("w2")
    assert leased2 is not None and leased2[1] == epoch1 + 1
    with pytest.raises(LeaseLost):
        runs.append_event(run.run_id, "node.started", {}, epoch=epoch1)
    with pytest.raises(LeaseLost):
        runs.set_status(run.run_id, epoch1, "failed", error="stale")
    assert runs.append_event(run.run_id, "node.started", {}, epoch=leased2[1]) == 2


def test_seq_is_monotonic_under_concurrent_appends(runs: RunRepository) -> None:
    run = make_run(runs, "key-seq-1111")
    leased = runs.lease_next("w1")
    assert leased is not None

    def append(i: int) -> int:
        return runs.append_event(run.run_id, "node.started", {"i": i}, epoch=leased[1])

    with ThreadPoolExecutor(8) as pool:
        seqs = list(pool.map(append, range(40)))
    assert sorted(seqs) == list(range(1, 41))
    stored = [e.seq for e in runs.events_after(run.run_id, 0)]
    assert stored == list(range(1, 41))
    assert [e.seq for e in runs.events_after(run.run_id, 37)] == [38, 39, 40]


def test_event_tables_are_append_only(runs: RunRepository) -> None:
    run, _, revision = waiting_run(runs)
    runs.append_event(run.run_id, "approval.required", {})
    request = ApprovalRequest(revision_hash=revision.revision_hash, decision="approve")
    runs.record_approval(run.run_id, request, idempotency_key="key-immutable-1")
    runs.lease_next("w2")
    runs.publish(run.run_id, revision.revision_hash)
    for statement in (
        "UPDATE approval SET reason = 'x'",
        "DELETE FROM approval",
        "UPDATE publication SET revision_hash = revision_hash",
        "DELETE FROM publication",
        "UPDATE run_event SET type = 'x'",
        "DELETE FROM run_event",
        "UPDATE report_revision SET state = 'draft'",
        "DELETE FROM report_revision",
    ):
        with pytest.raises(DBAPIError, match="immutable"), runs.engine.begin() as conn:
            conn.execute(text(statement))


def test_approval_rules_and_requeue(runs: RunRepository) -> None:
    run, _, revision = waiting_run(runs)
    stale = ApprovalRequest(revision_hash="rev_" + "0" * 64, decision="approve")
    with pytest.raises(StateConflict, match="stale"):
        runs.record_approval(run.run_id, stale, idempotency_key="key-appr-stale")

    good = ApprovalRequest(revision_hash=revision.revision_hash, decision="approve")
    record, created = runs.record_approval(run.run_id, good, idempotency_key="key-appr-ok-1")
    again, created_again = runs.record_approval(run.run_id, good, idempotency_key="key-appr-ok-1")
    assert created and not created_again and again == record
    assert len(runs.approvals(run.run_id)) == 1
    types = [e.type for e in runs.events_after(run.run_id)]
    assert types.count("approval.recorded") == 1
    current = runs.get(run.run_id)
    assert current is not None and current.status == "queued"
    # Now queued, so a different key is a state conflict; same key different body conflicts.
    with pytest.raises(StateConflict):
        runs.record_approval(run.run_id, good, idempotency_key="key-appr-new-1")
    with pytest.raises(IdempotencyConflict):
        runs.record_approval(
            run.run_id,
            ApprovalRequest(revision_hash=revision.revision_hash, decision="reject", reason="no"),
            idempotency_key="key-appr-ok-1",
        )
    latest = runs.latest_decision(run.run_id)
    assert latest is not None and latest.decision == "approve"


def _approve_and_relelease(
    runs: RunRepository, run_id: str, revision_hash: str, key: str = "key-appr-pub1"
) -> int:
    runs.record_approval(
        run_id,
        ApprovalRequest(revision_hash=revision_hash, decision="approve"),
        idempotency_key=key,
    )
    leased = runs.lease_next("w2")
    assert leased is not None
    return leased[1]


def test_publish_refuses_without_approval(runs: RunRepository) -> None:
    run, _, revision = waiting_run(runs)
    with pytest.raises(PublicationRefused, match="no approval"):
        runs.publish(run.run_id, revision.revision_hash)
    assert runs.publications(run.run_id) == []


def test_publish_refuses_rejected_unverified_unknown_and_stale(runs: RunRepository) -> None:
    run, _, revision = waiting_run(runs)
    runs.record_approval(
        run.run_id,
        ApprovalRequest(revision_hash=revision.revision_hash, decision="reject", reason="no"),
        idempotency_key="key-reject-1",
    )
    with pytest.raises(PublicationRefused, match="no approval"):
        runs.publish(run.run_id, revision.revision_hash)
    with pytest.raises(PublicationRefused, match="does not exist"):
        runs.publish(run.run_id, "rev_" + "1" * 64)

    # A newer revision supersedes the approved one: approval is for another hash.
    leased = runs.lease_next("w2")
    assert leased is not None
    newer = make_revision(run.run_id, 2)
    runs.save_revision(newer, epoch=leased[1])
    with pytest.raises(PublicationRefused, match="current"):
        runs.publish(run.run_id, revision.revision_hash)
    with pytest.raises(PublicationRefused, match="no approval"):
        runs.publish(run.run_id, newer.revision_hash)


def test_publish_refuses_other_hash_approval_and_failed_verification(runs: RunRepository) -> None:
    run, _, revision = waiting_run(runs)
    new_epoch = _approve_and_relelease(runs, run.run_id, revision.revision_hash)
    newer = make_revision(run.run_id, 2)
    runs.save_revision(newer, epoch=new_epoch)
    with pytest.raises(PublicationRefused, match="different revision"):
        runs.publish(run.run_id, newer.revision_hash, epoch=new_epoch)

    bad_run, _, bad_rev = waiting_run(runs, "key-unverified", passed=False)
    epoch2 = _approve_and_relelease(runs, bad_run.run_id, bad_rev.revision_hash, "key-appr-bad1")
    with pytest.raises(PublicationRefused, match="verification"):
        runs.publish(bad_run.run_id, bad_rev.revision_hash, epoch=epoch2)


def test_publish_refuses_when_cancelled(runs: RunRepository) -> None:
    run, _, revision = waiting_run(runs)
    epoch = _approve_and_relelease(runs, run.run_id, revision.revision_hash)
    runs.cancel(run.run_id)  # running -> cancel_requested
    with pytest.raises(PublicationRefused, match="cancel"):
        runs.publish(run.run_id, revision.revision_hash)
    with pytest.raises(PublicationRefused):
        runs.publish(run.run_id, revision.revision_hash, epoch=epoch)
    assert runs.publications(run.run_id) == []


def test_publish_is_never_duplicated(runs: RunRepository) -> None:
    run, _, revision = waiting_run(runs)
    assert runs.get_revision(revision.revision_hash).state == "verified"  # type: ignore[union-attr]
    epoch = _approve_and_relelease(runs, run.run_id, revision.revision_hash)
    with ThreadPoolExecutor(4) as pool:
        list(
            pool.map(
                lambda _: runs.publish(run.run_id, revision.revision_hash, epoch=epoch), range(4)
            )
        )
    runs.publish(run.run_id, revision.revision_hash, epoch=epoch)
    assert runs.publications(run.run_id) == [revision.revision_hash]
    assert runs.get_revision(revision.revision_hash).state == "published"  # type: ignore[union-attr]


def test_cancel_transitions(runs: RunRepository) -> None:
    queued = make_run(runs, "key-cancel-q1")
    cancelled = runs.cancel(queued.run_id)
    assert cancelled.status == "cancelled"
    terminal = [e for e in runs.events_after(queued.run_id) if e.type == "run.terminal"]
    assert len(terminal) == 1 and terminal[0].payload["status"] == "cancelled"
    with pytest.raises(StateConflict):
        runs.cancel(queued.run_id)
    with pytest.raises(KeyError):
        runs.cancel("run_" + "0" * 32)

    waiting, _, _ = waiting_run(runs, "key-cancel-w1")
    assert runs.cancel(waiting.run_id).status == "cancelled"

    running = make_run(runs, "key-cancel-r1")
    leased = runs.lease_next("w9")
    assert leased is not None
    assert runs.cancel(running.run_id).status == "cancel_requested"
    assert runs.cancel(running.run_id).status == "cancel_requested"  # idempotent
    # A graph that finishes "waiting_approval" after a cancel request ends up cancelled.
    assert runs.set_status(running.run_id, leased[1], "waiting_approval") == "cancelled"
    final = [e for e in runs.events_after(running.run_id) if e.type == "run.terminal"]
    assert len(final) == 1

    expiring = make_run(runs, "key-cancel-x1")
    leased2 = runs.lease_next("w9")
    assert leased2 is not None
    runs.cancel(expiring.run_id)
    runs.requeue_expired(now=datetime.now(UTC) + timedelta(seconds=60))
    got = runs.get(expiring.run_id)
    assert got is not None and got.status == "cancelled"
