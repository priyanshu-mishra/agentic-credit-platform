from __future__ import annotations

import pytest
from pydantic import ValidationError

from aegis.config import Settings, get_settings


def test_defaults_to_fixture_mode() -> None:
    assert get_settings().mode == "fixture"


def test_live_mode_fails_closed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AEGIS_MODE", "live")
    with pytest.raises(ValidationError, match="live mode is not implemented"):
        Settings()


def test_unknown_mode_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AEGIS_MODE", "yolo")
    with pytest.raises(ValidationError):
        Settings()


def test_database_password_not_in_repr(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AEGIS_DATABASE_URL", "postgresql+psycopg://u:hunter2pw@127.0.0.1:5432/x")
    settings = Settings()
    assert "hunter2pw" not in repr(settings)
    assert "hunter2pw" not in str(settings.model_dump())


@pytest.mark.parametrize("bad", [{"AEGIS_MODE": "live"}, {"AEGIS_DB_TIMEOUT_SECONDS": "-1"}])
def test_password_not_leaked_when_validation_fails(
    monkeypatch: pytest.MonkeyPatch, bad: dict[str, str]
) -> None:
    # Short host/db so truncation in error output cannot hide a leak.
    password = "pw_tail_XYZ"
    monkeypatch.setenv("AEGIS_DATABASE_URL", f"postgresql+psycopg://u:{password}@db:5432/x")
    for key, value in bad.items():
        monkeypatch.setenv(key, value)
    with pytest.raises(ValidationError) as info:
        Settings()
    message = str(info.value)
    fragments = {password[i : i + 4] for i in range(len(password) - 3)}
    assert not any(fragment in message for fragment in fragments), message
