from __future__ import annotations

from aegis.harness.providers import (
    FixtureModelProvider,
    Message,
    ModelProvider,
    ModelRequest,
    ModelResponse,
    ModelUsage,
    fixture_key,
)


def test_replay_is_exact_and_deterministic() -> None:
    request = ModelRequest(task="t", system="s", messages=(Message(role="user", text="p"),))
    stored = ModelResponse(
        text="fixed",
        usage=ModelUsage(input_tokens=1, output_tokens=2),
        provider="fixture",
        model=None,
        duration_ms=0,
    )
    provider = FixtureModelProvider({fixture_key(request): stored})
    assert provider.complete(request) == provider.complete(request) == stored


def test_satisfies_protocol() -> None:
    provider: ModelProvider = FixtureModelProvider({})
    assert provider.name == "fixture"
    assert provider.model is None
