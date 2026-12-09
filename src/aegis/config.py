"""Runtime settings. Fails closed on unsupported modes."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_DATABASE_URL = "postgresql+psycopg://aegis:aegis_dev@localhost:5432/aegis"

Mode = Literal["fixture", "live"]
DEFAULT_FIXTURE_PATH = Path(__file__).resolve().parents[2] / "data" / "model-fixtures" / "demo.json"


class Settings(BaseSettings):
    """Process configuration, read from ``AEGIS_*`` environment variables.

    ``database_url`` is a ``SecretStr`` so the password never appears in reprs or logs.
    """

    # hide_input_in_errors: validation errors must never echo raw env values (e.g. DB URLs).
    model_config = SettingsConfigDict(
        env_prefix="AEGIS_", extra="ignore", frozen=True, hide_input_in_errors=True
    )

    mode: Mode = "fixture"
    database_url: SecretStr = SecretStr(DEFAULT_DATABASE_URL)
    db_timeout_seconds: float = Field(default=2.0, gt=0, le=30)
    # Required by SEC fair-access policy for ingestion (M1+). Never commit a real value.
    sec_user_agent: str | None = None

    gemini_api_key: SecretStr | None = None
    gemini_model: str = "gemini-4-hydrogen"
    model_failover: Literal["off", "disclosed"] = "off"
    gemini_fallback_models: tuple[str, ...] = (
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash",
        "gemini-3.6-flash",
        "gemini-3.1-flash-lite",
    )
    model_fixture_path: Path = DEFAULT_FIXTURE_PATH

    @model_validator(mode="after")
    def _live_requires_key(self) -> Settings:
        # Fail closed. The message never includes any value.
        if self.mode == "live" and (
            self.gemini_api_key is None or not self.gemini_api_key.get_secret_value()
        ):
            raise ValueError("live mode requires AEGIS_GEMINI_API_KEY")
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
