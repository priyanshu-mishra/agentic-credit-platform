"""Demo slice: durable runs, append-only events, report revisions, approvals, publications.

Revision ID: 0004_runs
Revises: 0003_multi_source
Create Date: 2026-12-09

Reuses ``aegis_forbid_mutation()`` from 0002 for the append-only tables. ``run`` itself is
mutable (status, lease, current revision); everything else only ever gains rows.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0004_runs"
down_revision: str | None = "0003_multi_source"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

APPEND_ONLY_TABLES = ("run_event", "report_revision", "approval", "publication")
STATUSES = (
    "queued",
    "running",
    "waiting_approval",
    "cancel_requested",
    "cancelled",
    "failed",
    "rejected",
    "published",
)


def _tz() -> sa.DateTime:
    return sa.DateTime(timezone=True)


def upgrade() -> None:
    status_list = ",".join(f"'{s}'" for s in STATUSES)
    op.create_table(
        "run",
        sa.Column("run_id", sa.Text(), primary_key=True),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("issuer_ids", postgresql.JSONB(), nullable=False),
        sa.Column("as_of", _tz(), nullable=False),
        sa.Column("mode", sa.Text(), nullable=False),
        sa.Column("model", sa.Text(), nullable=True),
        sa.Column("budget", postgresql.JSONB(), nullable=False),
        sa.Column("idempotency_key", sa.Text(), nullable=False),
        sa.Column("request_hash", sa.CHAR(64), nullable=False),
        sa.Column("lease_owner", sa.Text(), nullable=True),
        sa.Column("lease_expires_at", _tz(), nullable=True),
        sa.Column("lease_epoch", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("current_revision_hash", sa.Text(), nullable=True),
        sa.Column("created_at", _tz(), nullable=False),
        sa.Column("updated_at", _tz(), nullable=False),
        sa.CheckConstraint(f"status IN ({status_list})", name="ck_run_status"),
        sa.CheckConstraint("mode IN ('fixture','live')", name="ck_run_mode"),
        sa.UniqueConstraint("idempotency_key", name="uq_run_idempotency_key"),
    )
    op.create_index("ix_run_status_created", "run", ["status", "created_at"])
    op.create_table(
        "run_event",
        sa.Column("run_id", sa.Text(), sa.ForeignKey("run.run_id"), nullable=False),
        sa.Column("seq", sa.Integer(), nullable=False),
        sa.Column("type", sa.Text(), nullable=False),
        sa.Column("schema_version", sa.Integer(), nullable=False),
        sa.Column("ts", _tz(), nullable=False),
        sa.Column("payload", postgresql.JSONB(), nullable=False),
        sa.PrimaryKeyConstraint("run_id", "seq"),
        sa.CheckConstraint("seq >= 1", name="ck_run_event_seq"),
    )
    op.create_table(
        "report_revision",
        sa.Column("revision_hash", sa.Text(), primary_key=True),
        sa.Column("run_id", sa.Text(), sa.ForeignKey("run.run_id"), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("state", sa.Text(), nullable=False),
        sa.Column("body", postgresql.JSONB(), nullable=False),
        sa.Column("created_at", _tz(), nullable=False),
        sa.UniqueConstraint("run_id", "revision", name="uq_report_revision_run_revision"),
    )
    op.create_table(
        "approval",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("run_id", sa.Text(), sa.ForeignKey("run.run_id"), nullable=False),
        sa.Column(
            "revision_hash",
            sa.Text(),
            sa.ForeignKey("report_revision.revision_hash"),
            nullable=False,
        ),
        sa.Column("decision", sa.Text(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("reviewer", sa.Text(), nullable=False),
        sa.Column("idempotency_key", sa.Text(), nullable=False),
        sa.Column("decided_at", _tz(), nullable=False),
        sa.CheckConstraint("decision IN ('approve','reject')", name="ck_approval_decision"),
        sa.UniqueConstraint("idempotency_key", name="uq_approval_idempotency_key"),
    )
    op.create_table(
        "publication",
        sa.Column("run_id", sa.Text(), sa.ForeignKey("run.run_id"), primary_key=True),
        sa.Column(
            "revision_hash",
            sa.Text(),
            sa.ForeignKey("report_revision.revision_hash"),
            nullable=False,
        ),
        sa.Column("published_at", _tz(), nullable=False),
    )
    for table in APPEND_ONLY_TABLES:
        op.execute(
            f"CREATE TRIGGER trg_{table}_immutable BEFORE UPDATE OR DELETE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION aegis_forbid_mutation()"
        )


def downgrade() -> None:
    for table in reversed(APPEND_ONLY_TABLES):
        op.execute(f"DROP TRIGGER IF EXISTS trg_{table}_immutable ON {table}")
    op.drop_table("publication")
    op.drop_table("approval")
    op.drop_table("report_revision")
    op.drop_table("run_event")
    op.drop_index("ix_run_status_created", table_name="run")
    op.drop_table("run")
