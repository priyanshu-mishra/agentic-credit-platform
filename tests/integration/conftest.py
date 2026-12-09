"""Shared database fixtures and synthetic SEC payload builders for integration tests.

The database tests are destructive (migrations are downgraded and upgraded, tables are
truncated), so they refuse to run unless AEGIS_TEST_DATABASE_URL points at a loopback host
and a database whose name ends in ``_test``.
"""

from __future__ import annotations

import json
import os
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

import pytest
from alembic import command
from pydantic import SecretStr
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from aegis.config import Settings
from aegis.contracts.financial import ArtifactRecord, IssuerConfig
from aegis.contracts.ids import sha256_hex
from aegis.data.db import alembic_config
from aegis.data.repository import Repository, create_repository

TEST_DB = os.environ.get("AEGIS_TEST_DATABASE_URL", "")
LOOPBACK = {"127.0.0.1", "::1", "localhost"}

ACC_Q1 = "0000000001-26-000001"
ACC_Q2 = "0000000001-26-000002"


def require_test_database() -> str:
    if not TEST_DB:
        pytest.skip("AEGIS_TEST_DATABASE_URL not set")
    url = make_url(TEST_DB)
    if url.host not in LOOPBACK or not (url.database or "").endswith("_test"):
        pytest.fail("AEGIS_TEST_DATABASE_URL must be a loopback *_test database (destructive)")
    return TEST_DB


def truncate_kernel_tables(url: str) -> None:
    """Downgrades refuse to drop ESEF/annual rows, so empty the kernel tables first."""
    engine = create_engine(url)
    try:
        with engine.begin() as conn:
            if conn.execute(text("SELECT to_regclass('issuer')")).scalar_one() is not None:
                conn.execute(text("TRUNCATE issuer CASCADE"))
    finally:
        engine.dispose()


@pytest.fixture(scope="module")
def migrated_db() -> Iterator[str]:
    url = require_test_database()
    mp = pytest.MonkeyPatch()
    mp.setenv("AEGIS_DATABASE_URL", url)
    try:
        truncate_kernel_tables(url)
        command.downgrade(alembic_config(), "base")
        command.upgrade(alembic_config(), "head")
        yield url
    finally:
        mp.undo()


@pytest.fixture
def repo(migrated_db: str) -> Iterator[Repository]:
    repository = create_repository(Settings(database_url=SecretStr(migrated_db)))
    with repository.engine.begin() as conn:
        # TRUNCATE does not fire the row-level immutability triggers.
        conn.execute(text("TRUNCATE issuer CASCADE"))
    try:
        yield repository
    finally:
        repository.dispose()


def make_issuer(issuer_id: str = "TST") -> IssuerConfig:
    return IssuerConfig(
        issuer_id=issuer_id,
        name="Test Issuer Inc",
        cik="0000000001",
        country="US",
        accounting_standard="us-gaap",
        reporting_currency="USD",
        fiscal_year_end="12-31",
        frequency="quarterly",
        allowed_forms=("10-K", "10-Q"),
    )


def submissions_bytes(accepted: dict[str, str] | None = None) -> bytes:
    accepted = accepted or {
        ACC_Q1: "2026-05-01T20:15:30.000Z",
        ACC_Q2: "2026-08-01T20:15:30.000Z",
    }
    accns = list(accepted)
    doc = {
        "filings": {
            "recent": {
                "accessionNumber": accns,
                "form": ["10-Q"] * len(accns),
                "acceptanceDateTime": [accepted[a] for a in accns],
                "filingDate": [accepted[a][:10] for a in accns],
            }
        }
    }
    return json.dumps(doc).encode()


def companyfacts_bytes(extra_unknown_accession: bool = False) -> bytes:
    entries: list[dict[str, Any]] = [
        {"end": "2026-03-31", "val": 100, "accn": ACC_Q1, "form": "10-Q"},
        {"end": "2026-06-30", "val": "@@BIG@@", "accn": ACC_Q2, "form": "10-Q"},
    ]
    if extra_unknown_accession:
        entries.append(
            {"end": "2026-06-30", "val": 7, "accn": "0000000001-26-999999", "form": "10-Q"}
        )
    flow = [
        {"start": "2026-01-01", "end": "2026-03-31", "val": 5.5, "accn": ACC_Q1, "form": "10-Q"}
    ]
    doc = {
        "facts": {
            "us-gaap": {
                "LongTermDebt": {"units": {"USD": entries}},
                "Revenues": {"units": {"USD": flow}},
            }
        }
    }
    # Keep the long decimal literal exact in the JSON text (floats would round it).
    return json.dumps(doc).replace('"@@BIG@@"', "123456789012345.678901").encode()


class FakeStore:
    """In-memory RawStoreLike."""

    def __init__(self, issuer_id: str, blobs: list[tuple[str, str, bytes]]) -> None:
        self._records: list[ArtifactRecord] = []
        self._blobs: dict[str, bytes] = {}
        for kind, uri, data in blobs:
            sha = sha256_hex(data)
            self._blobs[sha] = data
            self._records.append(
                ArtifactRecord(
                    sha256=sha,
                    uri=uri,
                    issuer_id=issuer_id,
                    kind=kind,  # type: ignore[arg-type]
                    fetched_at=datetime(2026, 12, 1, tzinfo=UTC),
                    media_type="application/json",
                    byte_size=len(data),
                    storage_key=f"data/raw/sec/{sha}.json.gz",
                    license_note="SEC public data",
                )
            )

    def records(self) -> tuple[ArtifactRecord, ...]:
        return tuple(self._records)

    def read(self, sha256: str) -> bytes:
        return self._blobs[sha256]


def make_store(
    issuer_id: str = "TST",
    *,
    submissions: bytes | None = None,
    companyfacts: bytes | None = None,
    extra_submissions: bytes | None = None,
) -> FakeStore:
    blobs = [
        (
            "sec_submissions",
            "https://data.sec.gov/submissions/CIK0000000001.json",
            submissions or submissions_bytes(),
        ),
        (
            "sec_companyfacts",
            "https://data.sec.gov/api/xbrl/companyfacts/CIK0000000001.json",
            companyfacts or companyfacts_bytes(),
        ),
    ]
    if extra_submissions is not None:
        blobs.append(
            (
                "sec_submissions",
                "https://data.sec.gov/submissions/CIK0000000001-001.json",
                extra_submissions,
            )
        )
    return FakeStore(issuer_id, blobs)
