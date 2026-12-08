"""M1 financial kernel: issuers, artifacts, filings, facts, evidence, snapshots, calculations.

Revision ID: 0002_financial_kernel
Revises: 0001_baseline
Create Date: 2026-12-08
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0002_financial_kernel"
down_revision: str | None = "0001_baseline"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

IMMUTABLE_TABLES = (
    "source_artifact",
    "filing",
    "financial_fact",
    "evidence",
    "snapshot",
    "calculation",
)


def _tz() -> sa.DateTime:
    return sa.DateTime(timezone=True)


def upgrade() -> None:
    op.create_table(
        "issuer",
        sa.Column("issuer_id", sa.Text(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("cik", sa.CHAR(10), nullable=False),
        sa.Column("lei", sa.Text(), nullable=True),
        sa.Column("country", sa.CHAR(2), nullable=False),
        sa.Column("accounting_standard", sa.Text(), nullable=False),
        sa.Column("reporting_currency", sa.CHAR(3), nullable=False),
        sa.Column("fiscal_year_end", sa.Text(), nullable=False),
        sa.Column("frequency", sa.Text(), nullable=False),
        sa.Column("entity_scope", sa.Text(), nullable=False),
        sa.Column("allowed_forms", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.CheckConstraint(
            "accounting_standard IN ('us-gaap','ifrs-full')", name="ck_issuer_standard"
        ),
        sa.CheckConstraint("frequency IN ('quarterly','semiannual')", name="ck_issuer_frequency"),
    )
    op.create_table(
        "source_artifact",
        sa.Column("sha256", sa.CHAR(64), primary_key=True),
        sa.Column("uri", sa.Text(), nullable=False),
        sa.Column("issuer_id", sa.Text(), sa.ForeignKey("issuer.issuer_id"), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("fetched_at", _tz(), nullable=False),
        sa.Column("media_type", sa.Text(), nullable=False),
        sa.Column("byte_size", sa.BigInteger(), nullable=False),
        sa.Column("storage_key", sa.Text(), nullable=False),
        sa.Column("license_note", sa.Text(), nullable=False),
        sa.CheckConstraint(
            "kind IN ('sec_companyfacts','sec_submissions')", name="ck_artifact_kind"
        ),
    )
    op.create_table(
        "filing",
        sa.Column("accession", sa.Text(), primary_key=True),
        sa.Column("issuer_id", sa.Text(), sa.ForeignKey("issuer.issuer_id"), nullable=False),
        sa.Column("form", sa.Text(), nullable=False),
        sa.Column("accepted_at", _tz(), nullable=False),
        sa.Column("filed_date", sa.Date(), nullable=False),
        sa.Column(
            "artifact_sha256",
            sa.CHAR(64),
            sa.ForeignKey("source_artifact.sha256"),
            nullable=False,
        ),
    )
    op.create_table(
        "financial_fact",
        sa.Column("fact_id", sa.Text(), primary_key=True),
        sa.Column("issuer_id", sa.Text(), sa.ForeignKey("issuer.issuer_id"), nullable=False),
        sa.Column("taxonomy", sa.Text(), nullable=False),
        sa.Column("concept", sa.Text(), nullable=False),
        sa.Column("unit", sa.Text(), nullable=False),
        sa.Column("period_start", sa.Date(), nullable=True),
        sa.Column("period_end", sa.Date(), nullable=False),
        sa.Column("value", sa.Numeric(), nullable=False),
        sa.Column("accession", sa.Text(), sa.ForeignKey("filing.accession"), nullable=False),
        sa.Column("form", sa.Text(), nullable=False),
        sa.Column("available_at", _tz(), nullable=False),
        sa.Column(
            "artifact_sha256",
            sa.CHAR(64),
            sa.ForeignKey("source_artifact.sha256"),
            nullable=False,
        ),
        sa.Column("locator", sa.Text(), nullable=False),
    )
    op.create_index(
        "ix_financial_fact_issuer_concept_period",
        "financial_fact",
        ["issuer_id", "concept", "period_end"],
    )
    op.create_index(
        "ix_financial_fact_issuer_available", "financial_fact", ["issuer_id", "available_at"]
    )
    op.create_table(
        "evidence",
        sa.Column("evidence_id", sa.Text(), primary_key=True),
        sa.Column("fact_id", sa.Text(), sa.ForeignKey("financial_fact.fact_id"), nullable=False),
        sa.Column(
            "artifact_sha256",
            sa.CHAR(64),
            sa.ForeignKey("source_artifact.sha256"),
            nullable=False,
        ),
        sa.Column("locator", sa.Text(), nullable=False),
        sa.Column("accession", sa.Text(), sa.ForeignKey("filing.accession"), nullable=False),
        sa.Column("available_at", _tz(), nullable=False),
        sa.UniqueConstraint("fact_id", name="uq_evidence_fact_id"),
    )
    op.create_table(
        "snapshot",
        sa.Column("snapshot_id", sa.Text(), primary_key=True),
        sa.Column("issuer_id", sa.Text(), sa.ForeignKey("issuer.issuer_id"), nullable=False),
        sa.Column("cutoff", _tz(), nullable=False),
        sa.Column("manifest_hash", sa.Text(), nullable=False),
        sa.Column("artifact_sha256s", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("normalizer_version", sa.Text(), nullable=False),
        sa.Column("created_at", _tz(), nullable=False, server_default=sa.text("now()")),
    )
    op.create_table(
        "calculation",
        sa.Column("calculation_id", sa.Text(), primary_key=True),
        sa.Column("issuer_id", sa.Text(), sa.ForeignKey("issuer.issuer_id"), nullable=False),
        sa.Column("metric", sa.Text(), nullable=False),
        sa.Column("period_end", sa.Date(), nullable=False),
        sa.Column("period_label", sa.Text(), nullable=False),
        sa.Column("formula_version", sa.Text(), nullable=False),
        sa.Column("formula", sa.Text(), nullable=False),
        sa.Column("inputs", postgresql.JSONB(), nullable=False),
        sa.Column("output", sa.Numeric(), nullable=True),
        sa.Column("unit", sa.Text(), nullable=False),
        sa.Column("warnings", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("evidence_ids", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("created_at", _tz(), nullable=False, server_default=sa.text("now()")),
    )

    op.execute(
        """
        CREATE FUNCTION aegis_forbid_mutation() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION 'immutable table %: % not allowed', TG_TABLE_NAME, TG_OP;
        END;
        $$ LANGUAGE plpgsql
        """
    )
    for table in IMMUTABLE_TABLES:
        op.execute(
            f"CREATE TRIGGER trg_{table}_immutable BEFORE UPDATE OR DELETE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION aegis_forbid_mutation()"
        )


def downgrade() -> None:
    for table in reversed(IMMUTABLE_TABLES):
        op.execute(f"DROP TRIGGER IF EXISTS trg_{table}_immutable ON {table}")
    op.execute("DROP FUNCTION IF EXISTS aegis_forbid_mutation()")
    op.drop_table("calculation")
    op.drop_table("snapshot")
    op.drop_table("evidence")
    op.drop_index("ix_financial_fact_issuer_available", table_name="financial_fact")
    op.drop_index("ix_financial_fact_issuer_concept_period", table_name="financial_fact")
    op.drop_table("financial_fact")
    op.drop_table("filing")
    op.drop_table("source_artifact")
    op.drop_table("issuer")
