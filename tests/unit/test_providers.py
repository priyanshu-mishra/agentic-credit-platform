from __future__ import annotations

from decimal import Decimal

import pytest

from aegis.harness.providers import (
    FixtureModelProvider,
    FixtureNotFoundError,
    ModelProvider,
    ModelRequest,
    fixture_key,
)


def test_fixture_by_task_is_deterministic() -> None:
    provider = FixtureModelProvider({"summarize": "fixed output"}, allow_task_fallback=True)
    request = ModelRequest(task="summarize", prompt="anything")
    first, second = provider.complete(request), provider.complete(request)
    assert first == second
    assert first.output == "fixed output"
    assert first.provider == "fixture"
    assert first.usage.cost_usd == Decimal("0")


def test_exact_digest_takes_precedence_over_task() -> None:
    request = ModelRequest(task="t", prompt="p")
    provider = FixtureModelProvider(
        {fixture_key(request): "exact", "t": "generic"}, allow_task_fallback=True
    )
    assert provider.complete(request).output == "exact"
    assert provider.complete(ModelRequest(task="t", prompt="other")).output == "generic"


def test_unknown_request_raises_instead_of_fabricating() -> None:
    with pytest.raises(FixtureNotFoundError):
        FixtureModelProvider({}).complete(ModelRequest(task="x", prompt="y"))


def test_satisfies_protocol() -> None:
    provider: ModelProvider = FixtureModelProvider({})
    assert provider.name == "fixture"


def test_task_fallback_is_off_by_default() -> None:
    provider = FixtureModelProvider({"t": "generic"})
    with pytest.raises(FixtureNotFoundError):
        provider.complete(ModelRequest(task="t", prompt="unrecorded"))
