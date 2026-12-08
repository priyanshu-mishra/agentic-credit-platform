"""Database engine and readiness checks.

Alembic files are located relative to the project root (``alembic.ini`` and ``migrations/``),
which is where they live in a source checkout and an editable install.

Every stage of the readiness check is time-bounded so a stalled connection yields 503,
not a hung probe: ``connect_timeout`` bounds connection setup, ``tcp_user_timeout`` and
keepalives bound a peer that stops responding, and ``statement_timeout`` bounds queries.
Readiness uses ``NullPool`` so no stale pooled socket is reused.
"""

from __future__ import annotations

import math
from enum import StrEnum
from functools import lru_cache
from pathlib import Path
from typing import Any

from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.pool import NullPool

from aegis.config import Settings

PROJECT_ROOT = Path(__file__).resolve().parents[3]


class Readiness(StrEnum):
    READY = "ready"
    DATABASE_UNREACHABLE = "database unreachable"
    MIGRATION_SCRIPTS_UNAVAILABLE = "migration scripts unavailable"
    MIGRATIONS_NOT_AT_HEAD = "migrations not at head"


def alembic_config() -> Config:
    cfg = Config(str(PROJECT_ROOT / "alembic.ini"))
    cfg.set_main_option("script_location", str(PROJECT_ROOT / "migrations"))
    return cfg


def bounded_connect_args(timeout_seconds: float) -> dict[str, Any]:
    ms = math.ceil(timeout_seconds * 1000)
    return {
        # libpq connect_timeout is integer seconds (values below 2 are treated as 2).
        "connect_timeout": max(1, math.ceil(timeout_seconds)),
        "options": f"-c statement_timeout={ms}",
        "tcp_user_timeout": ms,
        "keepalives": 1,
        "keepalives_idle": 5,
        "keepalives_interval": 2,
        "keepalives_count": 2,
    }


@lru_cache(maxsize=4)
def get_readiness_engine(url: str, timeout_seconds: float) -> Engine:
    return create_engine(
        url, poolclass=NullPool, connect_args=bounded_connect_args(timeout_seconds)
    )


def script_heads() -> set[str]:
    return set(ScriptDirectory.from_config(alembic_config()).get_heads())


def check_readiness(settings: Settings) -> Readiness:
    """Classify readiness. Never raises: any failure maps to a not-ready state."""
    try:
        heads = script_heads()
    except Exception:
        return Readiness.MIGRATION_SCRIPTS_UNAVAILABLE
    if not heads:
        return Readiness.MIGRATION_SCRIPTS_UNAVAILABLE
    try:
        engine = get_readiness_engine(
            settings.database_url.get_secret_value(), settings.db_timeout_seconds
        )
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            current = set(MigrationContext.configure(conn).get_current_heads())
    except Exception:
        return Readiness.DATABASE_UNREACHABLE
    return Readiness.READY if current == heads else Readiness.MIGRATIONS_NOT_AT_HEAD
