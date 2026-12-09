"""M2a multi-source: LEI-only issuers, annual frequency, ESEF artifact kinds.

Revision ID: 0003_multi_source
Revises: 0002_financial_kernel
Create Date: 2026-12-08

Downgrade restores the SEC-only constraints and fails (it never deletes data) if any
annual issuer, ESEF artifact or cik-less issuer exists.
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0003_multi_source"
down_revision: str | None = "0002_financial_kernel"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.alter_column("issuer", "cik", nullable=True)
    op.create_check_constraint(
        "ck_issuer_identifier", "issuer", "cik IS NOT NULL OR lei IS NOT NULL"
    )
    op.drop_constraint("ck_issuer_frequency", "issuer", type_="check")
    op.create_check_constraint(
        "ck_issuer_frequency", "issuer", "frequency IN ('quarterly','semiannual','annual')"
    )
    op.drop_constraint("ck_artifact_kind", "source_artifact", type_="check")
    op.create_check_constraint(
        "ck_artifact_kind",
        "source_artifact",
        "kind IN ('sec_companyfacts','sec_submissions','esef_package','esef_facts')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_artifact_kind", "source_artifact", type_="check")
    op.create_check_constraint(
        "ck_artifact_kind", "source_artifact", "kind IN ('sec_companyfacts','sec_submissions')"
    )
    op.drop_constraint("ck_issuer_frequency", "issuer", type_="check")
    op.create_check_constraint(
        "ck_issuer_frequency", "issuer", "frequency IN ('quarterly','semiannual')"
    )
    op.drop_constraint("ck_issuer_identifier", "issuer", type_="check")
    op.alter_column("issuer", "cik", nullable=False)
