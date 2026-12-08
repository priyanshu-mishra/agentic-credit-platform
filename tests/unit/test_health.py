from __future__ import annotations

from fastapi.testclient import TestClient
from pydantic import SecretStr

from aegis import __version__
from aegis.api.app import create_app
from aegis.config import Settings

SECRET = "s3cretpw"
# Port 1 on loopback: connection refused immediately, no external traffic.
UNREACHABLE_DB = f"postgresql+psycopg://aegis:{SECRET}@127.0.0.1:1/aegis"


def _client(database_url: str = UNREACHABLE_DB) -> TestClient:
    settings = Settings(database_url=SecretStr(database_url), db_timeout_seconds=1)
    return TestClient(create_app(settings), raise_server_exceptions=False)


def test_healthz_exact_body() -> None:
    response = _client().get("/healthz")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "aegis-api",
        "version": __version__,
        "mode": "fixture",
        "synthetic_data": True,
    }


def test_request_id_generated_and_echoed() -> None:
    client = _client()
    generated = client.get("/healthz").headers["X-Request-ID"]
    assert len(generated) == 32
    echoed = client.get("/healthz", headers={"X-Request-ID": "abc-123_x"})
    assert echoed.headers["X-Request-ID"] == "abc-123_x"


def test_malicious_request_id_replaced() -> None:
    response = _client().get("/healthz", headers={"X-Request-ID": "<script>alert(1)</script>"})
    assert response.headers["X-Request-ID"] != "<script>alert(1)</script>"
    assert len(response.headers["X-Request-ID"]) == 32


def test_readyz_fails_closed_without_database() -> None:
    response = _client().get("/readyz", headers={"X-Request-ID": "ready-1"})
    assert response.status_code == 503
    assert response.json() == {
        "code": "not_ready",
        "message": "Service not ready: database unreachable",
        "retryable": True,
        "request_id": "ready-1",
    }
    assert SECRET not in response.text


def test_not_found_is_typed() -> None:
    response = _client().get("/nope")
    assert response.status_code == 404
    body = response.json()
    assert body["code"] == "not_found"
    assert set(body) == {"code", "message", "retryable", "request_id"}


def test_method_not_allowed_is_typed() -> None:
    response = _client().post("/healthz")
    assert response.status_code == 405
    assert response.json()["code"] == "method_not_allowed"


def test_unhandled_error_is_typed_and_does_not_leak() -> None:
    settings = Settings(database_url=SecretStr(UNREACHABLE_DB))
    app = create_app(settings)

    @app.get("/boom")
    def boom() -> None:
        raise RuntimeError(f"leaky detail {SECRET}")

    response = TestClient(app, raise_server_exceptions=False).get("/boom")
    assert response.status_code == 500
    assert response.json()["code"] == "internal_error"
    assert response.json()["retryable"] is False
    assert SECRET not in response.text
    assert "X-Request-ID" in response.headers
