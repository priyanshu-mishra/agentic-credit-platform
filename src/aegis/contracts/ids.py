"""Deterministic content-addressed identifiers. Pure functions, no I/O."""

from __future__ import annotations

import hashlib
import json
from typing import Any


def canonical_json(value: Any) -> str:
    """Stable JSON: sorted keys, no whitespace, non-ASCII preserved."""
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, default=str)


def content_id(prefix: str, payload: Any) -> str:
    """``<prefix>_<sha256 hex>`` of the canonical JSON of ``payload``."""
    digest = hashlib.sha256(canonical_json(payload).encode("utf-8")).hexdigest()
    return f"{prefix}_{digest}"


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()
