"""Load issuer universe and canonical concept mappings from ``configs/``."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field

from aegis.contracts.financial import AccountingStandard, IssuerConfig, LeaseBasis

CONFIG_ROOT = Path(__file__).resolve().parents[3] / "configs"

CanonicalItem = Literal[
    "total_debt",
    "current_debt",
    "cash",
    "ebit",
    "d_and_a",
    "interest_expense",
    "cfo",
    "capex",
    "revenue",
]

_Frozen = ConfigDict(frozen=True, extra="forbid")


class Candidate(BaseModel):
    model_config = _Frozen

    concepts: tuple[str, ...] = Field(min_length=1)
    proxy: bool = False


class ItemMapping(BaseModel):
    model_config = _Frozen

    period: Literal["instant", "duration"]
    sign: Literal["as_reported", "outflow_positive"] = "as_reported"
    candidates: tuple[Candidate, ...] = Field(min_length=1)


class StandardMapping(BaseModel):
    model_config = _Frozen

    standard: AccountingStandard
    lease_basis: LeaseBasis
    items: dict[CanonicalItem, ItemMapping]


class _IssuerOverride(BaseModel):
    model_config = _Frozen

    lease_basis: LeaseBasis | None = None
    items: dict[CanonicalItem, ItemMapping] = Field(default_factory=dict)


def _read_yaml(path: Path) -> object:
    with path.open(encoding="utf-8") as handle:
        return yaml.safe_load(handle)


@lru_cache(maxsize=1)
def load_issuers(root: Path = CONFIG_ROOT) -> tuple[IssuerConfig, ...]:
    data = _read_yaml(root / "issuers.yaml")
    if not isinstance(data, dict):
        raise ValueError("issuers.yaml must be a mapping")
    issuers = tuple(IssuerConfig.model_validate(item) for item in data["issuers"])
    ids = [i.issuer_id for i in issuers]
    if len(ids) != len(set(ids)):
        raise ValueError("duplicate issuer_id in issuers.yaml")
    return issuers


def get_issuer(issuer_id: str, root: Path = CONFIG_ROOT) -> IssuerConfig:
    for issuer in load_issuers(root):
        if issuer.issuer_id == issuer_id:
            return issuer
    raise KeyError(issuer_id)


def load_mapping(issuer: IssuerConfig, root: Path = CONFIG_ROOT) -> StandardMapping:
    """Standard mapping with per-issuer item overrides applied (override replaces item)."""
    base = StandardMapping.model_validate(
        _read_yaml(root / "mappings" / f"{issuer.accounting_standard}.yaml")
    )
    override_path = root / "mappings" / "issuers" / f"{issuer.issuer_id}.yaml"
    if not override_path.exists():
        return base
    override = _IssuerOverride.model_validate(_read_yaml(override_path) or {})
    return StandardMapping(
        standard=base.standard,
        lease_basis=override.lease_basis or base.lease_basis,
        items={**base.items, **override.items},
    )
