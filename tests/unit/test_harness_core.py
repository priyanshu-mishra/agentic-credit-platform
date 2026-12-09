from __future__ import annotations

import json
import threading
from pathlib import Path

import pytest

from aegis.contracts.runs import Budget
from aegis.harness.budget import BudgetExceeded, BudgetLedger
from aegis.harness.providers import (
    FixtureModelProvider,
    FixtureNotFoundError,
    Message,
    ModelRequest,
    ModelResponse,
    ModelUsage,
    ToolCall,
    fixture_key,
)
from aegis.harness.recording import RecordingProvider


def _req(task: str = "plan", text: str = "hi", **kw: object) -> ModelRequest:
    return ModelRequest(task=task, system="s", messages=(Message(role="user", text=text),), **kw)  # type: ignore[arg-type]


def _resp(text: str | None = "ok", **kw: object) -> ModelResponse:
    return ModelResponse(
        text=text,
        tool_calls=(ToolCall(id="c1", name="t", args={"a": 1}),),
        usage=ModelUsage(input_tokens=3, output_tokens=4),
        provider="stub",
        model="m",
        duration_ms=5,
        **kw,  # type: ignore[arg-type]
    )


class _Stub:
    name = "stub"
    model = "m"

    def __init__(self) -> None:
        self.calls = 0

    def complete(self, request: ModelRequest) -> ModelResponse:
        self.calls += 1
        return _resp(f"answer to {request.messages[0].text}")


def test_key_covers_every_request_field() -> None:
    base = fixture_key(_req())
    variants = [
        _req(task="other"),
        _req(text="other"),
        _req(temperature=0.5),
        _req(tools=({"name": "x"},)),
        _req(response_schema={"type": "object"}),
        ModelRequest(task="plan", system="other", messages=_req().messages),
    ]
    assert len({base, *(fixture_key(v) for v in variants)}) == len(variants) + 1
    assert fixture_key(_req()) == base


def test_missing_fixture_raises() -> None:
    with pytest.raises(FixtureNotFoundError):
        FixtureModelProvider({}).complete(_req())


def test_record_then_replay_is_identical(tmp_path: Path) -> None:
    path = tmp_path / "sub" / "fx.json"
    inner = _Stub()
    rec = RecordingProvider(inner, path)
    first = [rec.complete(_req(text=t)) for t in ("b", "a")]
    replay = FixtureModelProvider.from_file(path)
    assert [replay.complete(_req(text=t)) for t in ("b", "a")] == first
    assert inner.calls == 2
    assert first[0].fixture_id == fixture_key(_req(text="b"))
    raw = path.read_text()
    assert json.loads(raw) and raw == json.dumps(json.loads(raw), sort_keys=True, indent=2) + "\n"
    assert not list(path.parent.glob(".fixture-*"))
    with pytest.raises(FixtureNotFoundError):
        replay.complete(_req(text="never recorded"))


def test_budget_exhaustion_by_calls_tokens_deadline() -> None:
    ledger = BudgetLedger(Budget(max_model_calls=2))
    ledger.reserve_call()
    ledger.reserve_call()
    with pytest.raises(BudgetExceeded) as calls:
        ledger.reserve_call()
    assert calls.value.reason == "model_calls"

    tok = BudgetLedger(Budget(max_total_tokens=1_000))
    tok.reserve_call()
    tok.record(ModelUsage(input_tokens=600, output_tokens=400))
    with pytest.raises(BudgetExceeded) as tokens:
        tok.reserve_call()
    assert tokens.value.reason == "tokens"

    import time

    late = BudgetLedger(Budget(deadline_seconds=10), started_at=time.monotonic() - 11)
    with pytest.raises(BudgetExceeded) as deadline:
        late.reserve_call()
    assert deadline.value.reason == "deadline"


def test_resume_counts_prior_usage() -> None:
    ledger = BudgetLedger(Budget(max_model_calls=3), used_calls=3)
    with pytest.raises(BudgetExceeded):
        ledger.reserve_call()


def test_concurrent_reserve_never_exceeds_max() -> None:
    ledger = BudgetLedger(Budget(max_model_calls=16))
    granted: list[int] = []
    lock = threading.Lock()

    def worker() -> None:
        for _ in range(10):
            try:
                ledger.reserve_call()
            except BudgetExceeded:
                return
            with lock:
                granted.append(1)

    threads = [threading.Thread(target=worker) for _ in range(12)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert len(granted) == 16
    assert ledger.snapshot()["calls"] == 16


def test_unknown_usage_flagged() -> None:
    ledger = BudgetLedger(Budget())
    ledger.record(ModelUsage(input_tokens=None, output_tokens=None))
    ledger.record(ModelUsage(input_tokens=5, output_tokens=5))
    snap = ledger.snapshot()
    assert snap["unknown_usage_calls"] == 1
    assert snap["tokens"] == 10
    assert set(snap) >= {"calls", "tokens", "max_calls", "max_tokens", "seconds_left"}


def test_deadline_monotonic_matches_ledger() -> None:
    import time

    started = time.monotonic() - 4
    ledger = BudgetLedger(Budget(deadline_seconds=10), started_at=started)
    assert ledger.deadline_monotonic() == started + 10
    assert 5 < ledger.snapshot()["seconds_left"] <= 6
