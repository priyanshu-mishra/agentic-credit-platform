"""M2a multi-source schema: migration 0003, LEI-only annual issuers, ESEF rows, evidence URL."""

from __future__ import annotations

import importlib
import json
from datetime import UTC, date, datetime
from decimal import Decimal

import pytest
from alembic import command
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError

from aegis.contracts.financial import (
    ArtifactRecord,
    EvidenceRecord,
    FactRecord,
    FilingRecord,
    IssuerConfig,
    esef_accession,
)
from aegis.contracts.ids import content_id, sha256_hex
from aegis.data.db import alembic_config
from aegis.data.loader import load_issuer
from aegis.data.repository import Repository
from tests.integration.conftest import TEST_DB, FakeStore

pytestmark = [
    pytest.mark.db,
    pytest.mark.skipif(not TEST_DB, reason="AEGIS_TEST_DATABASE_URL not set"),
]

LEI = "529900HP2OVEEQFJ9602"
ESEF_URI = "https://www.deutschepost.com/reports/2025/esef.zip"
FACTS_SHA = sha256_hex(b"esef-facts-synthetic")


def make_esef_issuer(**overrides: object) -> IssuerConfig:
    data: dict[str, object] = {
        "issuer_id": "DHL",
        "name": "Deutsche Post AG",
        "lei": LEI,
        "country": "DE",
        "accounting_standard": "ifrs-full",
        "reporting_currency": "EUR",
        "fiscal_year_end": "12-31",
        "frequency": "annual",
        "allowed_forms": ("ESEF-AFR",),
    }
    data.update(overrides)
    return IssuerConfig.model_validate(data)


def make_esef_artifact(issuer_id: str = "DHL", kind: str = "esef_facts") -> ArtifactRecord:
    return ArtifactRecord(
        sha256=FACTS_SHA,
        uri=ESEF_URI,
        issuer_id=issuer_id,
        kind=kind,  # type: ignore[arg-type]
        fetched_at=datetime(2026, 12, 1, tzinfo=UTC),
        media_type="application/json",
        byte_size=20,
        storage_key=f"data/raw-local/esef/{FACTS_SHA}.json.gz",
        license_note="ESEF annual report, owner-declared public source",
    )


def make_esef_filing() -> FilingRecord:
    return FilingRecord(
        accession=esef_accession(LEI, 2025, FACTS_SHA),
        issuer_id="DHL",
        form="ESEF-AFR",
        accepted_at=datetime(2026, 3, 5, 6, 30, tzinfo=UTC),
        filed_date=date(2026, 3, 5),
        artifact_sha256=FACTS_SHA,
    )


def make_esef_fact(filing: FilingRecord) -> FactRecord:
    return FactRecord(
        fact_id=content_id("fct", {"k": "esef-revenue"}),
        issuer_id="DHL",
        taxonomy="ifrs-full",
        concept="Revenue",
        unit="EUR",
        period_start=date(2025, 1, 1),
        period_end=date(2025, 12, 31),
        value=Decimal("84199000000"),
        accession=filing.accession,
        form=filing.form,
        available_at=filing.accepted_at,
        artifact_sha256=FACTS_SHA,
        locator="id:fact_123",
    )


def test_migration_round_trip_on_empty_db(
    repo: Repository, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AEGIS_DATABASE_URL", TEST_DB)  # an autouse fixture clears env per test
    # `repo` truncated issuer CASCADE, so every kernel table is empty.
    cfg = alembic_config()
    command.downgrade(cfg, "0002_financial_kernel")
    with repo.engine.connect() as conn:
        version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
        assert version == "0002_financial_kernel"
    command.upgrade(cfg, "head")
    with repo.engine.connect() as conn:
        version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
        assert version == "0003_multi_source"
    repo.upsert_issuers([make_esef_issuer()])
    assert [i.issuer_id for i in repo.list_issuers()] == ["DHL"]


def test_downgrade_refuses_to_drop_annual_rows(
    repo: Repository, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("AEGIS_DATABASE_URL", TEST_DB)
    repo.upsert_issuers([make_esef_issuer()])
    with pytest.raises(DBAPIError):
        command.downgrade(alembic_config(), "0002_financial_kernel")
    # Failed downgrade must leave data and schema untouched.
    assert [i.issuer_id for i in repo.list_issuers()] == ["DHL"]
    with repo.engine.connect() as conn:
        version = conn.execute(text("SELECT version_num FROM alembic_version")).scalar_one()
    assert version == "0003_multi_source"


def test_lei_only_annual_issuer_round_trips(repo: Repository) -> None:
    repo.upsert_issuers([make_esef_issuer()])
    got = repo.get_issuer("DHL")
    assert got is not None
    assert got.cik is None and got.lei == LEI and got.frequency == "annual"


def test_issuer_without_cik_or_lei_rejected_by_db(repo: Repository) -> None:
    insert = text(
        "INSERT INTO issuer (issuer_id, name, country, accounting_standard, reporting_currency,"
        " fiscal_year_end, frequency, entity_scope, allowed_forms) VALUES"
        " ('NOID', 'No Id', 'DE', 'ifrs-full', 'EUR', '12-31', 'annual', 'consolidated',"
        " ARRAY['ESEF-AFR'])"
    )
    with pytest.raises(IntegrityError, match="ck_issuer_identifier"), repo.engine.begin() as conn:
        conn.execute(insert)


def test_issuer_contract_rejects_neither_identifier() -> None:
    with pytest.raises(ValueError, match="cik or lei"):
        make_esef_issuer(lei=None)


def test_esef_facts_artifact_row_inserts(repo: Repository) -> None:
    repo.upsert_issuers([make_esef_issuer()])
    assert (
        repo.insert_artifacts([make_esef_artifact(), make_esef_artifact(kind="esef_package")]) == 1
    )
    # same sha256 => second (package) row is a conflict no-op; use a distinct package sha
    pkg = make_esef_artifact(kind="esef_package").model_copy(update={"sha256": sha256_hex(b"zip")})
    assert repo.insert_artifacts([pkg]) == 1
    kinds = {a.kind for a in repo.artifacts_for_issuer("DHL")}
    assert kinds == {"esef_facts", "esef_package"}


def test_esef_accession_filing_inserts(repo: Repository) -> None:
    repo.upsert_issuers([make_esef_issuer()])
    repo.insert_artifacts([make_esef_artifact()])
    filing = make_esef_filing()
    assert filing.accession == f"esef:{LEI}:2025:{FACTS_SHA[:12]}"
    assert repo.insert_filings([filing]) == 1
    assert repo.insert_filings([filing]) == 0


def test_esef_evidence_source_url_is_artifact_uri(repo: Repository) -> None:
    repo.upsert_issuers([make_esef_issuer()])
    repo.insert_artifacts([make_esef_artifact()])
    filing = make_esef_filing()
    repo.insert_filings([filing])
    fact = make_esef_fact(filing)
    repo.insert_facts([fact])
    evidence = EvidenceRecord(
        evidence_id=content_id("evd", {"fact_id": fact.fact_id}),
        fact_id=fact.fact_id,
        artifact_sha256=fact.artifact_sha256,
        locator=fact.locator,
        accession=fact.accession,
        available_at=fact.available_at,
    )
    repo.insert_evidence([evidence])
    detail = repo.get_evidence(evidence.evidence_id)
    assert detail is not None
    assert detail.source_url == ESEF_URI == detail.artifact.uri
    assert detail.filing.form == "ESEF-AFR"


def _esef_facts_json() -> bytes:
    doc = {
        "schema": "aegis-esef-facts/1",
        "issuer_id": "DHL",
        "lei": LEI,
        "fiscal_year_end": "2025-12-31",
        "published_at": "2026-03-05T06:30:00+00:00",
        "source_url": ESEF_URI,
        "package_sha256": "a" * 64,
        "package_name": "deutschepost-2025-12-31-en.zip",
        "report_entry": "deutschepost-2025-12-31-en/reports/r.xhtml",
        "extractor": {"name": "arelle-release", "version": "2.0.0"},
        "excluded": {"dimensional": 0, "non_numeric": 0, "nil": 0, "non_monetary": 0},
        "facts": [
            {
                "locator": "id:fact_123",
                "concept": "Revenue",
                "namespace": "https://xbrl.ifrs.org/taxonomy/2024-03-27/ifrs-full",
                "prefix": "ifrs-full",
                "unit": "EUR",
                "period_start": "2025-01-01",
                "period_end": "2025-12-31",
                "value": "84199000000",
                "decimals": "-6",
            }
        ],
    }
    return json.dumps(doc, sort_keys=True, separators=(",", ":")).encode()


def test_loader_loads_esef_facts_artifact(repo: Repository) -> None:
    try:
        importlib.import_module("aegis.data.normalize").parse_esef_facts  # noqa: B018
    except AttributeError:
        pytest.skip("aegis.data.normalize.parse_esef_facts not yet implemented")
    issuer = make_esef_issuer()
    store = FakeStore("DHL", [("esef_facts", ESEF_URI, _esef_facts_json())])
    report = load_issuer(repo, store, issuer)
    assert (report.artifacts_inserted, report.filings_inserted) == (1, 1)
    assert report.facts_inserted == report.evidence_inserted == 1
    again = load_issuer(repo, store, issuer)
    assert (again.artifacts_inserted, again.filings_inserted, again.facts_inserted) == (0, 0, 0)
    fact = repo.facts_for_issuer("DHL")[0]
    assert fact.accession.startswith("esef:")
    detail = repo.get_evidence(content_id("evd", {"fact_id": fact.fact_id}))
    assert detail is not None and detail.source_url == ESEF_URI
