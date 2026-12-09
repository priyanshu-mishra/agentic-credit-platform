"""PostgreSQL persistence for the financial kernel (SQLAlchemy Core, no ORM).

Every insert is ``ON CONFLICT DO NOTHING`` and returns the number of rows actually
inserted, so reloading identical data is a no-op. Rows are immutable once written (a
database trigger forbids UPDATE/DELETE); only ``issuer`` is configuration and is upserted.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from typing import Any

import sqlalchemy as sa
from sqlalchemy import Engine, create_engine
from sqlalchemy.dialects import postgresql

from aegis.config import Settings
from aegis.contracts.evidence import EvidenceDetail, filing_index_url
from aegis.contracts.financial import (
    ArtifactRecord,
    EvidenceRecord,
    FactRecord,
    FilingRecord,
    IssuerConfig,
    SnapshotRecord,
)
from aegis.contracts.metrics import CalculationRecord
from aegis.data.db import bounded_connect_args

BATCH_SIZE = 1000

metadata = sa.MetaData()
_TZ = sa.DateTime(timezone=True)

issuer_t = sa.Table(
    "issuer",
    metadata,
    sa.Column("issuer_id", sa.Text, primary_key=True),
    sa.Column("name", sa.Text, nullable=False),
    sa.Column("cik", sa.CHAR(10)),
    sa.Column("lei", sa.Text),
    sa.Column("country", sa.CHAR(2), nullable=False),
    sa.Column("accounting_standard", sa.Text, nullable=False),
    sa.Column("reporting_currency", sa.CHAR(3), nullable=False),
    sa.Column("fiscal_year_end", sa.Text, nullable=False),
    sa.Column("frequency", sa.Text, nullable=False),
    sa.Column("entity_scope", sa.Text, nullable=False),
    sa.Column("allowed_forms", postgresql.ARRAY(sa.Text), nullable=False),
)
artifact_t = sa.Table(
    "source_artifact",
    metadata,
    sa.Column("sha256", sa.CHAR(64), primary_key=True),
    sa.Column("uri", sa.Text, nullable=False),
    sa.Column("issuer_id", sa.Text, nullable=False),
    sa.Column("kind", sa.Text, nullable=False),
    sa.Column("fetched_at", _TZ, nullable=False),
    sa.Column("media_type", sa.Text, nullable=False),
    sa.Column("byte_size", sa.BigInteger, nullable=False),
    sa.Column("storage_key", sa.Text, nullable=False),
    sa.Column("license_note", sa.Text, nullable=False),
)
filing_t = sa.Table(
    "filing",
    metadata,
    sa.Column("accession", sa.Text, primary_key=True),
    sa.Column("issuer_id", sa.Text, nullable=False),
    sa.Column("form", sa.Text, nullable=False),
    sa.Column("accepted_at", _TZ, nullable=False),
    sa.Column("filed_date", sa.Date, nullable=False),
    sa.Column("artifact_sha256", sa.CHAR(64), nullable=False),
)
fact_t = sa.Table(
    "financial_fact",
    metadata,
    sa.Column("fact_id", sa.Text, primary_key=True),
    sa.Column("issuer_id", sa.Text, nullable=False),
    sa.Column("taxonomy", sa.Text, nullable=False),
    sa.Column("concept", sa.Text, nullable=False),
    sa.Column("unit", sa.Text, nullable=False),
    sa.Column("period_start", sa.Date),
    sa.Column("period_end", sa.Date, nullable=False),
    sa.Column("value", sa.Numeric, nullable=False),
    sa.Column("accession", sa.Text, nullable=False),
    sa.Column("form", sa.Text, nullable=False),
    sa.Column("available_at", _TZ, nullable=False),
    sa.Column("artifact_sha256", sa.CHAR(64), nullable=False),
    sa.Column("locator", sa.Text, nullable=False),
)
evidence_t = sa.Table(
    "evidence",
    metadata,
    sa.Column("evidence_id", sa.Text, primary_key=True),
    sa.Column("fact_id", sa.Text, nullable=False),
    sa.Column("artifact_sha256", sa.CHAR(64), nullable=False),
    sa.Column("locator", sa.Text, nullable=False),
    sa.Column("accession", sa.Text, nullable=False),
    sa.Column("available_at", _TZ, nullable=False),
)
snapshot_t = sa.Table(
    "snapshot",
    metadata,
    sa.Column("snapshot_id", sa.Text, primary_key=True),
    sa.Column("issuer_id", sa.Text, nullable=False),
    sa.Column("cutoff", _TZ, nullable=False),
    sa.Column("manifest_hash", sa.Text, nullable=False),
    sa.Column("artifact_sha256s", postgresql.ARRAY(sa.Text), nullable=False),
    sa.Column("normalizer_version", sa.Text, nullable=False),
    sa.Column("created_at", _TZ, server_default=sa.text("now()")),
)
calculation_t = sa.Table(
    "calculation",
    metadata,
    sa.Column("calculation_id", sa.Text, primary_key=True),
    sa.Column("issuer_id", sa.Text, nullable=False),
    sa.Column("metric", sa.Text, nullable=False),
    sa.Column("period_end", sa.Date, nullable=False),
    sa.Column("period_label", sa.Text, nullable=False),
    sa.Column("formula_version", sa.Text, nullable=False),
    sa.Column("formula", sa.Text, nullable=False),
    sa.Column("inputs", postgresql.JSONB, nullable=False),
    sa.Column("output", sa.Numeric),
    sa.Column("unit", sa.Text, nullable=False),
    sa.Column("warnings", postgresql.ARRAY(sa.Text), nullable=False),
    sa.Column("evidence_ids", postgresql.ARRAY(sa.Text), nullable=False),
    sa.Column("created_at", _TZ, server_default=sa.text("now()")),
)

_ISSUER_FIELDS = (
    "issuer_id",
    "name",
    "cik",
    "lei",
    "country",
    "accounting_standard",
    "reporting_currency",
    "fiscal_year_end",
    "frequency",
    "entity_scope",
    "allowed_forms",
)


def _utc(row: Any, *keys: str) -> dict[str, Any]:
    data = dict(row)
    for key in keys:
        value = data.get(key)
        if isinstance(value, datetime):
            data[key] = value.astimezone(UTC)
    return data


def _artifact(row: Any) -> ArtifactRecord:
    return ArtifactRecord.model_validate(_utc(row, "fetched_at"))


def _filing(row: Any) -> FilingRecord:
    return FilingRecord.model_validate(_utc(row, "accepted_at"))


def _fact(row: Any) -> FactRecord:
    return FactRecord.model_validate(_utc(row, "available_at"))


def _evidence(row: Any) -> EvidenceRecord:
    return EvidenceRecord.model_validate(_utc(row, "available_at"))


def _issuer(row: Any) -> IssuerConfig:
    data = {key: row[key] for key in _ISSUER_FIELDS}
    data["allowed_forms"] = tuple(data["allowed_forms"])
    return IssuerConfig.model_validate(data)


class Repository:
    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    @property
    def engine(self) -> Engine:
        return self._engine

    def dispose(self) -> None:
        self._engine.dispose()

    # ------------------------------------------------------------------ writes

    def _insert_ignore(
        self, table: sa.Table, rows: Sequence[Mapping[str, Any]], pk: sa.Column[Any]
    ) -> int:
        """Insert in chunks in one transaction; return how many rows were really new."""
        if not rows:
            return 0
        inserted = 0
        with self._engine.begin() as conn:
            for start in range(0, len(rows), BATCH_SIZE):
                chunk = [dict(r) for r in rows[start : start + BATCH_SIZE]]
                stmt = postgresql.insert(table).on_conflict_do_nothing().returning(pk)
                inserted += len(conn.execute(stmt, chunk).all())
        return inserted

    def upsert_issuers(self, issuers: Sequence[IssuerConfig]) -> int:
        if not issuers:
            return 0
        rows = [
            {**i.model_dump(include=set(_ISSUER_FIELDS)), "allowed_forms": list(i.allowed_forms)}
            for i in issuers
        ]
        stmt = postgresql.insert(issuer_t)
        stmt = stmt.on_conflict_do_update(
            index_elements=[issuer_t.c.issuer_id],
            set_={k: stmt.excluded[k] for k in _ISSUER_FIELDS if k != "issuer_id"},
        )
        with self._engine.begin() as conn:
            conn.execute(stmt, rows)
        return len(rows)

    def insert_artifacts(self, records: Sequence[ArtifactRecord]) -> int:
        rows = [r.model_dump() for r in records]
        return self._insert_ignore(artifact_t, rows, artifact_t.c.sha256)

    def insert_filings(self, records: Sequence[FilingRecord]) -> int:
        rows = [r.model_dump() for r in records]
        return self._insert_ignore(filing_t, rows, filing_t.c.accession)

    def insert_facts(self, records: Sequence[FactRecord]) -> int:
        rows = [r.model_dump() for r in records]
        return self._insert_ignore(fact_t, rows, fact_t.c.fact_id)

    def insert_evidence(self, records: Sequence[EvidenceRecord]) -> int:
        rows = [r.model_dump() for r in records]
        return self._insert_ignore(evidence_t, rows, evidence_t.c.evidence_id)

    def insert_snapshot(self, record: SnapshotRecord) -> int:
        row = record.model_dump()
        row["artifact_sha256s"] = list(record.artifact_sha256s)
        return self._insert_ignore(snapshot_t, [row], snapshot_t.c.snapshot_id)

    def insert_calculations(self, records: Sequence[CalculationRecord]) -> int:
        rows: list[dict[str, Any]] = []
        for r in records:
            dumped = r.model_dump(mode="json", exclude={"inputs", "output", "warnings"})
            dumped["inputs"] = [i.model_dump(mode="json") for i in r.inputs]
            dumped["output"] = r.output  # exact Decimal -> NUMERIC (None -> NULL)
            dumped["warnings"] = list(r.warnings)
            dumped["evidence_ids"] = list(r.evidence_ids)
            dumped["period_end"] = r.period_end
            rows.append(dumped)
        return self._insert_ignore(calculation_t, rows, calculation_t.c.calculation_id)

    # ------------------------------------------------------------------- reads

    def list_issuers(self) -> tuple[IssuerConfig, ...]:
        stmt = sa.select(issuer_t).order_by(issuer_t.c.issuer_id)
        with self._engine.connect() as conn:
            return tuple(_issuer(r) for r in conn.execute(stmt).mappings())

    def get_issuer(self, issuer_id: str) -> IssuerConfig | None:
        stmt = sa.select(issuer_t).where(issuer_t.c.issuer_id == issuer_id)
        with self._engine.connect() as conn:
            row = conn.execute(stmt).mappings().first()
        return _issuer(row) if row else None

    def facts_for_issuer(self, issuer_id: str) -> tuple[FactRecord, ...]:
        stmt = (
            sa.select(fact_t)
            .where(fact_t.c.issuer_id == issuer_id)
            .order_by(
                fact_t.c.concept,
                fact_t.c.period_end,
                fact_t.c.period_start,
                fact_t.c.available_at,
                fact_t.c.fact_id,
            )
        )
        with self._engine.connect() as conn:
            return tuple(_fact(r) for r in conn.execute(stmt).mappings())

    def artifacts_for_issuer(self, issuer_id: str) -> tuple[ArtifactRecord, ...]:
        stmt = (
            sa.select(artifact_t)
            .where(artifact_t.c.issuer_id == issuer_id)
            .order_by(artifact_t.c.kind, artifact_t.c.fetched_at, artifact_t.c.sha256)
        )
        with self._engine.connect() as conn:
            return tuple(_artifact(r) for r in conn.execute(stmt).mappings())

    def get_calculation(self, calculation_id: str) -> CalculationRecord | None:
        stmt = sa.select(calculation_t).where(calculation_t.c.calculation_id == calculation_id)
        with self._engine.connect() as conn:
            row = conn.execute(stmt).mappings().first()
        if row is None:
            return None
        data = {k: row[k] for k in CalculationRecord.model_fields}
        data["warnings"] = tuple(data["warnings"])
        data["evidence_ids"] = tuple(data["evidence_ids"])
        return CalculationRecord.model_validate(data)

    def get_evidence(self, evidence_id: str) -> EvidenceDetail | None:
        with self._engine.connect() as conn:
            ev = (
                conn.execute(sa.select(evidence_t).where(evidence_t.c.evidence_id == evidence_id))
                .mappings()
                .first()
            )
            if ev is None:
                return None
            fact = (
                conn.execute(sa.select(fact_t).where(fact_t.c.fact_id == ev["fact_id"]))
                .mappings()
                .one()
            )
            filing = (
                conn.execute(sa.select(filing_t).where(filing_t.c.accession == fact["accession"]))
                .mappings()
                .one()
            )
            artifact = (
                conn.execute(
                    sa.select(artifact_t).where(artifact_t.c.sha256 == ev["artifact_sha256"])
                )
                .mappings()
                .one()
            )
            issuer = (
                conn.execute(sa.select(issuer_t).where(issuer_t.c.issuer_id == fact["issuer_id"]))
                .mappings()
                .one()
            )
        if str(fact["accession"]).startswith("esef:"):
            source_url = str(artifact["uri"])
        elif issuer["cik"] is None:
            raise ValueError(f"SEC accession {fact['accession']} on issuer without cik")
        else:
            source_url = filing_index_url(issuer["cik"], fact["accession"])
        return EvidenceDetail(
            evidence=_evidence(ev),
            fact=_fact(fact),
            filing=_filing(filing),
            artifact=_artifact(artifact),
            source_url=source_url,
        )


def create_repository(settings: Settings) -> Repository:
    engine = create_engine(
        settings.database_url.get_secret_value(),
        pool_pre_ping=True,
        connect_args=bounded_connect_args(settings.db_timeout_seconds),
    )
    return Repository(engine)
