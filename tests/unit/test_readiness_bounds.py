"""Readiness must fail closed, and quickly, for stalled or misconfigured dependencies."""

from __future__ import annotations

import socket
import threading
import time
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from aegis.api.app import create_app
from aegis.config import Settings
from aegis.data import db
from aegis.data.db import Readiness, bounded_connect_args, check_readiness


@pytest.fixture
def silent_server() -> Iterator[int]:
    """Loopback TCP server that accepts connections and never replies."""
    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.bind(("127.0.0.1", 0))
    server.listen()
    port = server.getsockname()[1]
    accepted: list[socket.socket] = []
    stop = threading.Event()

    def serve() -> None:
        server.settimeout(0.2)
        while not stop.is_set():
            try:
                conn, _ = server.accept()
                accepted.append(conn)
            except TimeoutError:
                continue

    thread = threading.Thread(target=serve, daemon=True)
    thread.start()
    yield port
    stop.set()
    thread.join(timeout=2)
    for conn in accepted:
        conn.close()
    server.close()


def test_stalled_server_returns_503_within_budget(silent_server: int) -> None:
    url = f"postgresql+psycopg://aegis:pw@127.0.0.1:{silent_server}/aegis"
    app = create_app(Settings(database_url=SecretStr(url), db_timeout_seconds=1))
    started = time.monotonic()
    response = TestClient(app).get("/readyz")
    elapsed = time.monotonic() - started
    assert response.status_code == 503
    assert response.json()["message"] == "Service not ready: database unreachable"
    assert elapsed < 6, f"readiness took {elapsed:.1f}s"


def test_missing_migration_scripts_reported(monkeypatch: pytest.MonkeyPatch) -> None:
    def boom() -> set[str]:
        raise FileNotFoundError("migrations")

    monkeypatch.setattr(db, "script_heads", boom)
    assert check_readiness(Settings()) is Readiness.MIGRATION_SCRIPTS_UNAVAILABLE


def test_connect_args_bound_every_stage() -> None:
    args = bounded_connect_args(1.5)
    assert args["connect_timeout"] == 2
    assert args["tcp_user_timeout"] == 1500
    assert args["options"] == "-c statement_timeout=1500"
    assert args["keepalives"] == 1
