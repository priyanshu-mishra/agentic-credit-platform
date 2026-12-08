"""Runtime settings. Fails closed on unsupported modes."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_DATABASE_URL = "postgresql+psycopg://aegis:aegis_dev@localhost:5432/aegis"

Mode = Literal["fixture", "live"]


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

    @field_validator("mode")
    @classmethod
    def _fail_closed_on_live(cls, value: Mode) -> Mode:
        if value == "live":
            raise ValueError("live mode is not implemented in M0; use AEGIS_MODE=fixture")
        return value


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
