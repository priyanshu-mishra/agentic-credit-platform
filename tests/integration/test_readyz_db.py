"""Requires PostgreSQL: set AEGIS_TEST_DATABASE_URL.

These tests downgrade and upgrade migrations, so they refuse to run unless the URL points
at a loopback host and a database whose name ends in ``_test``.
"""

from __future__ import annotations

import os

import pytest
from alembic import command
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from aegis.api.app import create_app
from aegis.config import Settings
from aegis.data.db import alembic_config
from tests.integration.conftest import truncate_kernel_tables

TEST_DB = os.environ.get("AEGIS_TEST_DATABASE_URL", "")

LOOPBACK = {"127.0.0.1", "::1", "localhost"}


@pytest.fixture(autouse=True)
def _guard_test_database() -> None:
    url = make_url(TEST_DB)
    if url.host not in LOOPBACK or not (url.database or "").endswith("_test"):
        pytest.fail("AEGIS_TEST_DATABASE_URL must be a loopback *_test database (destructive)")


pytestmark = [
    pytest.mark.db,
    pytest.mark.skipif(not TEST_DB, reason="AEGIS_TEST_DATABASE_URL not set"),
]


def test_readyz_ready_after_migrations(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AEGIS_DATABASE_URL", TEST_DB)
    command.upgrade(alembic_config(), "head")

    app = create_app(Settings(database_url=SecretStr(TEST_DB)))
    response = TestClient(app).get("/readyz")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ready",
        "checks": {"database": "ok", "migrations": "at_head"},
    }

    engine = create_engine(TEST_DB)
    with engine.connect() as conn:
        value = conn.execute(
            text("SELECT value FROM schema_meta WHERE key = 'schema_purpose'")
        ).scalar_one()
    engine.dispose()
    assert value == "aegis M0 baseline"


def test_readyz_not_ready_when_migrations_behind(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AEGIS_DATABASE_URL", TEST_DB)
    truncate_kernel_tables(TEST_DB)  # downgrades refuse to drop ESEF/annual rows
    command.downgrade(alembic_config(), "base")
    try:
        app = create_app(Settings(database_url=SecretStr(TEST_DB)))
        response = TestClient(app).get("/readyz")
        assert response.status_code == 503
        assert response.json()["message"] == "Service not ready: migrations not at head"
    finally:
        command.upgrade(alembic_config(), "head")
