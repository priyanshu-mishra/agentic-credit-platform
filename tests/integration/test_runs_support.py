"""Shared helpers for the run tests (no tests here)."""

from __future__ import annotations

import hashlib
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import create_engine, text

from aegis.contracts.report import Report, ReportRevision, VerificationResult
from aegis.contracts.runs import RunCreate, RunRecord
from aegis.runs.repository import RunRepository

AS_OF = datetime(2026, 11, 30, tzinfo=UTC)


def new_runs(url: str) -> Iterator[RunRepository]:
    """Repository on the migrated test DB with the run tables emptied (TRUNCATE skips the
    append-only row triggers)."""
    runs = RunRepository(create_engine(url))
    with runs.engine.begin() as conn:
        conn.execute(text("TRUNCATE run CASCADE"))
    try:
        yield runs
    finally:
        runs.dispose()


def run_body(question: str = "Compare the credit profiles of TST.") -> RunCreate:
    return RunCreate(question=question, issuer_ids=("TST",), as_of=AS_OF)


def make_run(runs: RunRepository, key: str, **kwargs: Any) -> RunRecord:
    run, _ = runs.create(run_body(**kwargs), idempotency_key=key, mode="fixture", model=None)
    return run


def make_revision(run_id: str, n: int = 1, *, passed: bool = True) -> ReportRevision:
    digest = hashlib.sha256(f"{run_id}:{n}:{passed}".encode()).hexdigest()
    return ReportRevision(
        revision_hash=f"rev_{digest}",
        run_id=run_id,
        revision=n,
        report=Report(
            run_id=run_id,
            question="q?",
            as_of=AS_OF,
            issuer_ids=("TST",),
            summary="Synthetic summary.",
            claims=(),
        ),
        calculations={},
        verification=VerificationResult(passed=passed, checks=(), repair_cycle=0),
        state="verified" if passed else "draft",
        created_at=AS_OF,
    )


def waiting_run(
    runs: RunRepository, key: str = "key-waiting-1", *, passed: bool = True
) -> tuple[RunRecord, int, ReportRevision]:
    """A run leased, with one saved revision, parked in waiting_approval."""
    run = make_run(runs, key)
    leased = runs.lease_next("w1")
    assert leased is not None and leased[0].run_id == run.run_id
    epoch = leased[1]
    revision = make_revision(run.run_id, passed=passed)
    runs.save_revision(revision, epoch=epoch)
    runs.set_status(run.run_id, epoch, "waiting_approval")
    return run, epoch, revision
