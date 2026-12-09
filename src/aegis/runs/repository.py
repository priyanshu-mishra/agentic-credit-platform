"""PostgreSQL persistence for durable runs (SQLAlchemy Core, no ORM).

``run`` is mutable; events, revisions, approvals and publications are append-only (database
triggers). Every write that a worker makes is fenced by ``lease_epoch``: a worker whose lease
was lost (expired and re-leased, cancelled, finished) gets ``LeaseLost`` and must stop.
Rows that concurrent callers can race on are serialised with ``SELECT ... FOR UPDATE`` on the
run row, which also makes ``seq = max + 1`` race-free.
"""

from __future__ import annotations

import hashlib
import json
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime, timedelta
from typing import Any

import sqlalchemy as sa
from sqlalchemy import Connection, Engine, create_engine
from sqlalchemy.dialects import postgresql

from aegis.config import Settings
from aegis.contracts.report import ReportRevision
from aegis.contracts.runs import (
    EVENT_SCHEMA_VERSION,
    TERMINAL_STATUSES,
    ApprovalRecord,
    ApprovalRequest,
    Budget,
    EventEnvelope,
    EventType,
    ModelMode,
    RunCreate,
    RunDetail,
    RunRecord,
)
from aegis.data.db import bounded_connect_args

metadata = sa.MetaData()
_TZ = sa.DateTime(timezone=True)

run_t = sa.Table(
    "run",
    metadata,
    sa.Column("run_id", sa.Text, primary_key=True),
    sa.Column("status", sa.Text, nullable=False),
    sa.Column("question", sa.Text, nullable=False),
    sa.Column("issuer_ids", postgresql.JSONB, nullable=False),
    sa.Column("as_of", _TZ, nullable=False),
    sa.Column("mode", sa.Text, nullable=False),
    sa.Column("model", sa.Text),
    sa.Column("budget", postgresql.JSONB, nullable=False),
    sa.Column("idempotency_key", sa.Text, nullable=False),
    sa.Column("request_hash", sa.CHAR(64), nullable=False),
    sa.Column("lease_owner", sa.Text),
    sa.Column("lease_expires_at", _TZ),
    sa.Column("lease_epoch", sa.Integer, nullable=False),
    sa.Column("error", sa.Text),
    sa.Column("current_revision_hash", sa.Text),
    sa.Column("created_at", _TZ, nullable=False),
    sa.Column("updated_at", _TZ, nullable=False),
)
event_t = sa.Table(
    "run_event",
    metadata,
    sa.Column("run_id", sa.Text, primary_key=True),
    sa.Column("seq", sa.Integer, primary_key=True),
    sa.Column("type", sa.Text, nullable=False),
    sa.Column("schema_version", sa.Integer, nullable=False),
    sa.Column("ts", _TZ, nullable=False),
    sa.Column("payload", postgresql.JSONB, nullable=False),
)
revision_t = sa.Table(
    "report_revision",
    metadata,
    sa.Column("revision_hash", sa.Text, primary_key=True),
    sa.Column("run_id", sa.Text, nullable=False),
    sa.Column("revision", sa.Integer, nullable=False),
    sa.Column("state", sa.Text, nullable=False),
    sa.Column("body", postgresql.JSONB, nullable=False),
    sa.Column("created_at", _TZ, nullable=False),
)
approval_t = sa.Table(
    "approval",
    metadata,
    sa.Column("id", sa.BigInteger, primary_key=True),
    sa.Column("run_id", sa.Text, nullable=False),
    sa.Column("revision_hash", sa.Text, nullable=False),
    sa.Column("decision", sa.Text, nullable=False),
    sa.Column("reason", sa.Text, nullable=False),
    sa.Column("reviewer", sa.Text, nullable=False),
    sa.Column("idempotency_key", sa.Text, nullable=False),
    sa.Column("decided_at", _TZ, nullable=False),
)
publication_t = sa.Table(
    "publication",
    metadata,
    sa.Column("run_id", sa.Text, primary_key=True),
    sa.Column("revision_hash", sa.Text, nullable=False),
    sa.Column("published_at", _TZ, nullable=False),
)

ACTIVE = ("running", "cancel_requested")  # statuses in which a leased worker may write
DEFAULT_LEASE_SECONDS = 30.0


class LeaseLost(RuntimeError):  # noqa: N818
    """The caller's lease epoch is no longer current: stop immediately."""


class PublicationRefused(RuntimeError):  # noqa: N818
    """A publication precondition failed (fail closed)."""


class IdempotencyConflict(RuntimeError):  # noqa: N818
    """The idempotency key was already used with a different request."""


class StateConflict(RuntimeError):  # noqa: N818
    """The run is not in a state that allows the operation (HTTP 409)."""


def _jsonable(payload: Any) -> Any:
    return json.loads(json.dumps(payload, default=str))


def request_hash(body: RunCreate) -> str:
    canonical = json.dumps(body.model_dump(mode="json"), sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()


def _run(row: Any) -> RunRecord:
    return RunRecord(
        run_id=row.run_id,
        status=row.status,
        question=row.question,
        issuer_ids=tuple(row.issuer_ids),
        as_of=row.as_of,
        mode=row.mode,
        model=row.model,
        budget=Budget.model_validate(row.budget),
        created_at=row.created_at,
        updated_at=row.updated_at,
        error=row.error,
        current_revision_hash=row.current_revision_hash,
    )


def _approval(row: Any) -> ApprovalRecord:
    return ApprovalRecord(
        run_id=row.run_id,
        revision_hash=row.revision_hash,
        decision=row.decision,
        reason=row.reason,
        reviewer=row.reviewer,
        decided_at=row.decided_at,
    )


def _now() -> datetime:
    return datetime.now(UTC)


class RunRepository:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    @property
    def engine(self) -> Engine:
        return self._engine

    def dispose(self) -> None:
        self._engine.dispose()

    # ------------------------------------------------------------ internals

    def _lock(self, conn: Connection, run_id: str, epoch: int | None = None) -> Any:
        """Lock the run row; with ``epoch`` also require an active, current lease."""
        row = conn.execute(
            sa.select(run_t).where(run_t.c.run_id == run_id).with_for_update()
        ).first()
        if row is None:
            raise KeyError(run_id)
        if epoch is not None and (row.lease_epoch != epoch or row.status not in ACTIVE):
            raise LeaseLost(run_id)
        return row

    def _insert_event(
        self, conn: Connection, run_id: str, type_: str, payload: dict[str, Any]
    ) -> int:
        """Caller holds the run row lock, so max+1 cannot race."""
        seq: int = conn.execute(
            sa.select(sa.func.coalesce(sa.func.max(event_t.c.seq), 0) + 1).where(
                event_t.c.run_id == run_id
            )
        ).scalar_one()
        conn.execute(
            sa.insert(event_t).values(
                run_id=run_id,
                seq=seq,
                type=type_,
                schema_version=EVENT_SCHEMA_VERSION,
                ts=_now(),
                payload=_jsonable(payload),
            )
        )
        return seq

    # ---------------------------------------------------------------- reads

    def get(self, run_id: str) -> RunRecord | None:
        with self._engine.connect() as conn:
            row = conn.execute(sa.select(run_t).where(run_t.c.run_id == run_id)).first()
        return None if row is None else _run(row)

    def list_runs(self, limit: int = 50) -> tuple[RunRecord, ...]:
        with self._engine.connect() as conn:
            rows = conn.execute(
                sa.select(run_t).order_by(run_t.c.created_at.desc()).limit(limit)
            ).all()
        return tuple(_run(r) for r in rows)

    def get_revision(self, revision_hash: str) -> ReportRevision | None:
        """The stored body is immutable; ``published`` is derived from the publication table."""
        with self._engine.connect() as conn:
            row = conn.execute(
                sa.select(revision_t.c.body, publication_t.c.revision_hash.label("pub"))
                .select_from(
                    revision_t.outerjoin(
                        publication_t, publication_t.c.revision_hash == revision_t.c.revision_hash
                    )
                )
                .where(revision_t.c.revision_hash == revision_hash)
            ).first()
        if row is None:
            return None
        revision = ReportRevision.model_validate(row.body)
        return revision.model_copy(update={"state": "published"}) if row.pub else revision

    def approvals(self, run_id: str) -> tuple[ApprovalRecord, ...]:
        with self._engine.connect() as conn:
            rows = conn.execute(
                sa.select(approval_t).where(approval_t.c.run_id == run_id).order_by(approval_t.c.id)
            ).all()
        return tuple(_approval(r) for r in rows)

    def latest_decision(self, run_id: str) -> ApprovalRecord | None:
        with self._engine.connect() as conn:
            row = conn.execute(
                sa.select(approval_t)
                .where(approval_t.c.run_id == run_id)
                .order_by(approval_t.c.id.desc())
                .limit(1)
            ).first()
        return None if row is None else _approval(row)

    def last_seq(self, run_id: str) -> int:
        with self._engine.connect() as conn:
            seq: int = conn.execute(
                sa.select(sa.func.coalesce(sa.func.max(event_t.c.seq), 0)).where(
                    event_t.c.run_id == run_id
                )
            ).scalar_one()
        return seq

    def detail(self, run_id: str) -> RunDetail | None:
        run = self.get(run_id)
        if run is None:
            return None
        revision = (
            self.get_revision(run.current_revision_hash) if run.current_revision_hash else None
        )
        return RunDetail(
            run=run,
            revision=revision,
            approvals=self.approvals(run_id),
            last_seq=self.last_seq(run_id),
        )

    def events_after(
        self, run_id: str, after_seq: int = 0, limit: int = 500
    ) -> list[EventEnvelope]:
        with self._engine.connect() as conn:
            rows = conn.execute(
                sa.select(event_t)
                .where(event_t.c.run_id == run_id, event_t.c.seq > after_seq)
                .order_by(event_t.c.seq)
                .limit(limit)
            ).all()
        return [
            EventEnvelope(
                schema_version=r.schema_version,
                run_id=r.run_id,
                seq=r.seq,
                type=r.type,
                ts=r.ts,
                payload=r.payload,
            )
            for r in rows
        ]

    # --------------------------------------------------------------- writes

    def create(
        self,
        body: RunCreate,
        *,
        idempotency_key: str,
        mode: ModelMode,
        model: str | None,
    ) -> tuple[RunRecord, bool]:
        """Insert a queued run. Returns (run, created); a replay returns the original."""
        digest = request_hash(body)
        now = _now()
        values = {
            "run_id": f"run_{uuid.uuid4().hex}",
            "status": "queued",
            "question": body.question,
            "issuer_ids": list(body.issuer_ids),
            "as_of": body.as_of,
            "mode": mode,
            "model": model,
            "budget": body.budget.model_dump(mode="json"),
            "idempotency_key": idempotency_key,
            "request_hash": digest,
            "created_at": now,
            "updated_at": now,
        }
        with self._engine.begin() as conn:
            row = conn.execute(
                postgresql.insert(run_t)
                .values(**values)
                .on_conflict_do_nothing(index_elements=["idempotency_key"])
                .returning(*run_t.c)
            ).first()
            if row is not None:
                return _run(row), True
            existing = conn.execute(
                sa.select(run_t).where(run_t.c.idempotency_key == idempotency_key)
            ).one()
        if existing.request_hash != digest:
            raise IdempotencyConflict("Idempotency-Key was used with a different request body")
        return _run(existing), False

    def append_event(
        self, run_id: str, type_: EventType, payload: dict[str, Any], *, epoch: int | None = None
    ) -> int:
        """Append one event; fenced by ``epoch`` when given (workers always give it)."""
        with self._engine.begin() as conn:
            self._lock(conn, run_id, epoch)
            return self._insert_event(conn, run_id, type_, payload)

    def lease_next(
        self, owner: str, lease_seconds: float = DEFAULT_LEASE_SECONDS
    ) -> tuple[RunRecord, int] | None:
        """Atomically claim the oldest queued run; returns it with its new fencing epoch."""
        now = _now()
        with self._engine.begin() as conn:
            run_id = conn.execute(
                sa.select(run_t.c.run_id)
                .where(run_t.c.status == "queued")
                .order_by(run_t.c.created_at)
                .limit(1)
                .with_for_update(skip_locked=True)
            ).scalar_one_or_none()
            if run_id is None:
                return None
            row = conn.execute(
                sa.update(run_t)
                .where(run_t.c.run_id == run_id)
                .values(
                    status="running",
                    lease_owner=owner,
                    lease_expires_at=now + timedelta(seconds=lease_seconds),
                    lease_epoch=run_t.c.lease_epoch + 1,
                    error=None,
                    updated_at=now,
                )
                .returning(*run_t.c)
            ).one()
        return _run(row), int(row.lease_epoch)

    def heartbeat(
        self, run_id: str, owner: str, epoch: int, lease_seconds: float = DEFAULT_LEASE_SECONDS
    ) -> bool:
        now = _now()
        with self._engine.begin() as conn:
            result = conn.execute(
                sa.update(run_t)
                .where(
                    run_t.c.run_id == run_id,
                    run_t.c.lease_owner == owner,
                    run_t.c.lease_epoch == epoch,
                    run_t.c.status.in_(ACTIVE),
                )
                .values(lease_expires_at=now + timedelta(seconds=lease_seconds), updated_at=now)
            )
        return result.rowcount == 1

    def requeue_expired(self, now: datetime | None = None) -> list[str]:
        """Crash recovery: expired ``running`` runs go back to ``queued``; expired
        ``cancel_requested`` runs become ``cancelled``. Returns the requeued run ids."""
        now = now or _now()
        gone = {"lease_owner": None, "lease_expires_at": None, "updated_at": now}
        expired = run_t.c.lease_expires_at < now
        with self._engine.begin() as conn:
            requeued = conn.execute(
                sa.update(run_t)
                .where(run_t.c.status == "running", expired)
                .values(status="queued", **gone)
                .returning(run_t.c.run_id)
            ).all()
            cancelled = conn.execute(
                sa.update(run_t)
                .where(run_t.c.status == "cancel_requested", expired)
                .values(status="cancelled", **gone)
                .returning(run_t.c.run_id, run_t.c.current_revision_hash)
            ).all()
            for r in cancelled:
                self._insert_event(
                    conn,
                    r.run_id,
                    "run.terminal",
                    {
                        "status": "cancelled",
                        "error": None,
                        "revision_hash": r.current_revision_hash,
                    },
                )
        return [r.run_id for r in requeued]

    def set_status(self, run_id: str, epoch: int, status: str, *, error: str | None = None) -> str:
        """Fenced end-of-lease transition; terminal statuses emit ``run.terminal`` in the same
        transaction. A pending cancel wins over a non-terminal outcome. Returns the final status."""
        with self._engine.begin() as conn:
            row = self._lock(conn, run_id, epoch)
            if row.status == "cancel_requested" and status not in TERMINAL_STATUSES:
                status = "cancelled"
            values: dict[str, Any] = {"status": status, "error": error, "updated_at": _now()}
            if status != "running":
                values.update(lease_owner=None, lease_expires_at=None)
            conn.execute(sa.update(run_t).where(run_t.c.run_id == run_id).values(**values))
            if status in TERMINAL_STATUSES:
                self._insert_event(
                    conn,
                    run_id,
                    "run.terminal",
                    {
                        "status": status,
                        "error": error,
                        "revision_hash": row.current_revision_hash,
                    },
                )
        return status

    def save_revision(self, revision: ReportRevision, *, epoch: int | None = None) -> None:
        """Idempotent by revision_hash; the run's current revision becomes this one."""
        body = revision.model_dump(mode="json")
        with self._engine.begin() as conn:
            self._lock(conn, revision.run_id, epoch)
            conn.execute(
                postgresql.insert(revision_t)
                .values(
                    revision_hash=revision.revision_hash,
                    run_id=revision.run_id,
                    revision=revision.revision,
                    state=revision.state,
                    body=body,
                    created_at=revision.created_at,
                )
                .on_conflict_do_nothing(index_elements=["revision_hash"])
            )
            conn.execute(
                sa.update(run_t)
                .where(run_t.c.run_id == revision.run_id)
                .values(current_revision_hash=revision.revision_hash, updated_at=_now())
            )

    def record_approval(
        self,
        run_id: str,
        request: ApprovalRequest,
        *,
        idempotency_key: str,
        reviewer: str = "owner",
    ) -> tuple[ApprovalRecord, bool]:
        """One transaction: store the decision, emit ``approval.recorded``, requeue the run so
        a worker resumes the graph. An exact replay of the key returns the original."""
        with self._engine.begin() as conn:
            row = self._lock(conn, run_id)
            prior = conn.execute(
                sa.select(approval_t).where(approval_t.c.idempotency_key == idempotency_key)
            ).first()
            if prior is not None:
                same = (prior.run_id, prior.revision_hash, prior.decision, prior.reason) == (
                    run_id,
                    request.revision_hash,
                    request.decision,
                    request.reason,
                )
                if not same:
                    raise IdempotencyConflict("Idempotency-Key was used with a different request")
                return _approval(prior), False
            if row.status != "waiting_approval":
                raise StateConflict(f"run is {row.status}, not waiting for approval")
            if request.revision_hash != row.current_revision_hash:
                raise StateConflict("stale revision: the report changed, review the latest one")
            now = _now()
            stored = conn.execute(
                sa.insert(approval_t)
                .values(
                    run_id=run_id,
                    revision_hash=request.revision_hash,
                    decision=request.decision,
                    reason=request.reason,
                    reviewer=reviewer,
                    idempotency_key=idempotency_key,
                    decided_at=now,
                )
                .returning(*approval_t.c)
            ).one()
            self._insert_event(
                conn,
                run_id,
                "approval.recorded",
                {
                    "revision_hash": request.revision_hash,
                    "decision": request.decision,
                    "reason": request.reason,
                },
            )
            conn.execute(
                sa.update(run_t)
                .where(run_t.c.run_id == run_id)
                .values(status="queued", lease_owner=None, lease_expires_at=None, updated_at=now)
            )
        return _approval(stored), True

    def cancel(self, run_id: str) -> RunRecord:
        """queued/waiting_approval -> cancelled (+ run.terminal); running -> cancel_requested."""
        with self._engine.begin() as conn:
            row = self._lock(conn, run_id)
            if row.status == "cancel_requested":
                return _run(row)
            if row.status in TERMINAL_STATUSES:
                raise StateConflict(f"run is already {row.status}")
            now = _now()
            if row.status == "running":
                values: dict[str, Any] = {"status": "cancel_requested", "updated_at": now}
            else:
                values = {
                    "status": "cancelled",
                    "lease_owner": None,
                    "lease_expires_at": None,
                    "updated_at": now,
                }
                self._insert_event(
                    conn,
                    run_id,
                    "run.terminal",
                    {
                        "status": "cancelled",
                        "error": None,
                        "revision_hash": row.current_revision_hash,
                    },
                )
            updated = conn.execute(
                sa.update(run_t)
                .where(run_t.c.run_id == run_id)
                .values(**values)
                .returning(*run_t.c)
            ).one()
        return _run(updated)

    def publish(self, run_id: str, revision_hash: str, *, epoch: int | None = None) -> None:
        """Single-transaction publication gate. Refuses (``PublicationRefused``) unless the
        revision is this run's current one, passed hard verification, the latest approval is
        ``approve`` on exactly this hash, and the run is not cancelled. Replaying the same
        publication is a no-op; a second, different one is refused (unique per run)."""
        with self._engine.begin() as conn:
            row = self._lock(conn, run_id, epoch)
            if row.status in ("cancel_requested", "cancelled"):
                raise PublicationRefused("run is cancelled")
            body = conn.execute(
                sa.select(revision_t.c.body).where(
                    revision_t.c.revision_hash == revision_hash, revision_t.c.run_id == run_id
                )
            ).scalar_one_or_none()
            if body is None:
                raise PublicationRefused("revision does not exist for this run")
            if row.current_revision_hash != revision_hash:
                raise PublicationRefused("revision is not the run's current revision")
            if not body["verification"]["passed"]:
                raise PublicationRefused("revision failed hard verification")
            approval = conn.execute(
                sa.select(approval_t.c.decision, approval_t.c.revision_hash)
                .where(approval_t.c.run_id == run_id)
                .order_by(approval_t.c.id.desc())
                .limit(1)
            ).first()
            if approval is None or approval.decision != "approve":
                raise PublicationRefused("no approval for this run")
            if approval.revision_hash != revision_hash:
                raise PublicationRefused("approval is for a different revision")
            published = conn.execute(
                sa.select(publication_t.c.revision_hash).where(publication_t.c.run_id == run_id)
            ).scalar_one_or_none()
            if published is not None:
                if published == revision_hash:
                    return
                raise PublicationRefused("run already published a different revision")
            conn.execute(
                sa.insert(publication_t).values(
                    run_id=run_id, revision_hash=revision_hash, published_at=_now()
                )
            )

    def publications(self, run_id: str) -> Sequence[str]:
        with self._engine.connect() as conn:
            return list(
                conn.execute(
                    sa.select(publication_t.c.revision_hash).where(publication_t.c.run_id == run_id)
                ).scalars()
            )


def create_run_repository(settings: Settings) -> RunRepository:
    engine = create_engine(
        settings.database_url.get_secret_value(),
        pool_pre_ping=True,
        connect_args=bounded_connect_args(settings.db_timeout_seconds),
    )
    return RunRepository(engine)
