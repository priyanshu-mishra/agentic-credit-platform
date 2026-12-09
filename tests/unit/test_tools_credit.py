from __future__ import annotations

import time
from collections.abc import Sequence
from datetime import datetime
from typing import Any

import pytest

from aegis.contracts.financial import ArtifactRecord, FactRecord, IssuerConfig, SnapshotRecord
from aegis.contracts.metrics import CalculationRecord
from aegis.harness.providers import ToolCall
from aegis.tools.registry import Role, ToolContext, build_registry
from tests.unit.kernel_factory import QUARTERLY, full_quarterly_book, ts


class FakeRepo:
    def __init__(self) -> None:
        self.facts = tuple(full_quarterly_book())
        self.snapshots: list[SnapshotRecord] = []
        self.calcs: dict[str, CalculationRecord] = {}

    def get_issuer(self, issuer_id: str) -> IssuerConfig | None:
        return QUARTERLY if issuer_id == QUARTERLY.issuer_id else None

    def facts_for_issuer(self, issuer_id: str) -> tuple[FactRecord, ...]:
        return self.facts

    def artifacts_for_issuer(self, issuer_id: str) -> tuple[ArtifactRecord, ...]:
        return ()

    def insert_snapshot(self, record: SnapshotRecord) -> int:
        self.snapshots.append(record)
        return 1

    def insert_calculations(self, records: Sequence[CalculationRecord]) -> int:
        self.calcs.update({r.calculation_id: r for r in records})
        return len(records)

    def get_calculation(self, calculation_id: str) -> Any:
        return self.calcs.get(calculation_id)

    def get_evidence(self, evidence_id: str) -> Any:
        return None


def _ctx(
    role: Role = "analyst",
    as_of: datetime | None = None,
    ttl: float = 60,
    scope: tuple[str, ...] = ("SYNQ",),
) -> ToolContext:
    return ToolContext(
        "run_x", role, as_of or ts("2026-03-31T00:00:00"), time.monotonic() + ttl, scope
    )


def _call(name: str, **args: Any) -> ToolCall:
    return ToolCall(id="c1", name=name, args=args)


@pytest.fixture
def repo() -> FakeRepo:
    return FakeRepo()


def test_metrics_persisted_with_string_decimals(repo: FakeRepo) -> None:
    res = build_registry(repo).invoke(_call("get_credit_metrics", issuer_id="SYNQ"), _ctx())
    assert res.status == "ok" and res.data is not None
    periods = res.data["periods"]
    assert len(periods) == 4
    assert res.data["currency"] == "USD"
    cells = [m for p in periods for m in p["metrics"].values()]
    assert all(c["value"] is None or isinstance(c["value"], str) for c in cells)
    ids = {c["calculation_id"] for c in cells}
    assert set(res.calculation_ids) == ids and ids <= set(repo.calcs)
    assert repo.snapshots
    # Idempotent: a second call yields the same ids.
    again = build_registry(repo).invoke(_call("get_credit_metrics", issuer_id="SYNQ"), _ctx())
    assert again.calculation_ids == res.calculation_ids


def test_max_periods_bounds(repo: FakeRepo) -> None:
    reg = build_registry(repo)
    res = reg.invoke(_call("get_credit_metrics", issuer_id="SYNQ", max_periods=2), _ctx())
    assert res.data is not None and len(res.data["periods"]) == 2
    assert (
        reg.invoke(_call("get_credit_metrics", issuer_id="SYNQ", max_periods=9), _ctx()).status
        == "rejected"
    )


def test_as_of_comes_from_context(repo: FakeRepo) -> None:
    reg = build_registry(repo)
    early = reg.invoke(
        _call("get_credit_metrics", issuer_id="SYNQ"), _ctx(as_of=ts("2025-10-01T00:00:00"))
    )
    late = reg.invoke(_call("get_credit_metrics", issuer_id="SYNQ"), _ctx())
    assert early.data is not None and late.data is not None
    assert early.data["periods"][0]["period_label"] != late.data["periods"][0]["period_label"]
    assert early.data["periods"][0]["period_end"] < "2025-09-30"


def test_profile(repo: FakeRepo) -> None:
    res = build_registry(repo).invoke(
        _call("get_issuer_profile", issuer_id="SYNQ"), _ctx("planner")
    )
    assert res.status == "ok" and res.data is not None
    assert res.data["currency"] == "USD" and res.data["source"] == "sec"
    assert res.data["periods_available"] and isinstance(res.data["known_gaps"], list)


def test_policy_rejections_never_raise(repo: FakeRepo) -> None:
    reg = build_registry(repo)
    cases = [
        (_call("drop_tables"), _ctx(), "unknown tool"),
        (_call("get_credit_metrics", issuer_id="SYNQ"), _ctx("planner"), "not allowed"),
        (_call("get_credit_metrics", issuer_id="SYNQ"), _ctx("synthesis"), "not allowed"),
        (_call("get_credit_metrics", issuer_id="bad id!"), _ctx(), "invalid arguments"),
        (_call("get_credit_metrics"), _ctx(), "invalid arguments"),
        (_call("get_credit_metrics", issuer_id="SYNQ", extra=1), _ctx(), "invalid arguments"),
        (_call("get_credit_metrics", issuer_id="SYNQ", as_of="2020-01-01"), _ctx(), "as_of"),
        (_call("get_credit_metrics", issuer_id="SYNQ"), _ctx(ttl=-1), "deadline"),
    ]
    for call, ctx, needle in cases:
        res = reg.invoke(call, ctx)
        assert res.status == "rejected" and res.error and needle in res.error, (call, res)
    assert not repo.snapshots  # nothing ran


def test_unknown_issuer_and_no_data_are_errors(repo: FakeRepo) -> None:
    reg = build_registry(repo)
    assert (
        reg.invoke(_call("get_credit_metrics", issuer_id="NOPE"), _ctx(scope=("NOPE",))).status
        == "error"
    )
    early = _ctx(as_of=ts("2020-01-01T00:00:00"))
    assert reg.invoke(_call("get_credit_metrics", issuer_id="SYNQ"), early).status == "error"


def test_declarations_by_role_and_no_as_of(repo: FakeRepo) -> None:
    reg = build_registry(repo)
    assert {d["name"] for d in reg.declarations("planner")} == {"get_issuer_profile"}
    assert {d["name"] for d in reg.declarations("analyst")} == {
        "get_issuer_profile",
        "get_credit_metrics",
    }
    assert reg.declarations("synthesis") == ()
    for d in reg.declarations("analyst"):
        assert set(d) == {"name", "description", "parameters"}
        assert "as_of" not in str(d["parameters"])


def test_issuer_outside_scope_rejected(repo: FakeRepo) -> None:
    res = build_registry(repo).invoke(_call("get_credit_metrics", issuer_id="AAPL"), _ctx())
    assert res.status == "rejected" and res.error is not None and "scope" in res.error
    assert repo.calcs == {}
