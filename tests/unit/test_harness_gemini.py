from __future__ import annotations

import base64
from decimal import Decimal
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from google.genai import errors, types
from pydantic import SecretStr

from aegis.harness.gemini import COOLDOWN_S, GeminiProvider, to_config, to_contents
from aegis.harness.providers import Message, ModelRequest, ProviderError, ToolCall

KEY = SecretStr("sk-test-key")


def _raw(parts: list[types.Part], meta: Any = None) -> Any:
    return SimpleNamespace(
        candidates=[SimpleNamespace(content=types.Content(role="model", parts=parts))],
        usage_metadata=meta,
    )


class FakeClient:
    def __init__(self, outcomes: list[Any]) -> None:
        self.outcomes = outcomes
        self.calls: list[dict[str, Any]] = []
        self.models = self

    def generate_content(self, **kw: Any) -> Any:
        self.calls.append(kw)
        out = self.outcomes.pop(0)
        if isinstance(out, Exception):
            raise out
        return out


def _req(**kw: Any) -> ModelRequest:
    return ModelRequest(task="t", system="sys", messages=(Message(role="user", text="q"),), **kw)


def test_message_mapping() -> None:
    msgs = (
        Message(role="user", text="q"),
        Message(
            role="model",
            tool_calls=(
                ToolCall(id="1", name="a", args={"x": 1}),
                ToolCall(id="2", name="b", args={}),
            ),
        ),
        Message(role="tool", tool_call_id="1", tool_name="a", tool_result={"r": 1}),
        Message(role="tool", tool_call_id="2", tool_name="b", tool_result={"r": 2}),
    )
    contents = to_contents(msgs)
    assert [c.role for c in contents] == ["user", "model", "user"]
    assert contents[1].parts[0].function_call.name == "a"  # type: ignore[index,union-attr]
    assert len(contents[2].parts) == 2  # type: ignore[arg-type]
    assert contents[2].parts[1].function_response.response == {"r": 2}  # type: ignore[index,union-attr]


def test_config_mapping() -> None:
    schema = {"type": "object"}
    cfg = to_config(
        _req(
            tools=({"name": "a", "description": "d", "parameters": schema},), response_schema=schema
        )
    )
    assert cfg.automatic_function_calling.disable is True  # type: ignore[union-attr]
    decl = cfg.tools[0].function_declarations[0]  # type: ignore[index,union-attr]
    assert decl.parameters_json_schema == schema
    assert cfg.response_mime_type == "application/json"
    assert cfg.response_json_schema == schema
    plain = to_config(_req())
    assert plain.tools is None and plain.response_mime_type is None


def test_parse_text_calls_usage_and_unknown_cost() -> None:
    meta = SimpleNamespace(prompt_token_count=10, candidates_token_count=5)
    parts = [
        types.Part(text="hello"),
        types.Part(function_call=types.FunctionCall(name="a", args={"k": "v"})),
    ]
    client = FakeClient([_raw(parts, meta)])
    resp = GeminiProvider(KEY, "gemini-4-hydrogen", client=client, prices={}).complete(_req())
    assert resp.text == "hello"
    assert resp.tool_calls == (ToolCall(id="a_0", name="a", args={"k": "v"}),)
    assert (resp.usage.input_tokens, resp.usage.output_tokens) == (10, 5)
    assert resp.usage.cost_usd is None
    assert client.calls[0]["model"] == "gemini-4-hydrogen"


def test_cost_requires_source_url() -> None:
    meta = SimpleNamespace(prompt_token_count=1_000_000, candidates_token_count=0)
    price = {"input_usd_per_million_tokens": 2, "output_usd_per_million_tokens": 4}
    no_src = GeminiProvider(KEY, "m", client=FakeClient([_raw([], meta)]), prices={"m": price})
    assert no_src.complete(_req()).usage.cost_usd is None
    with_src = GeminiProvider(
        KEY,
        "m",
        client=FakeClient([_raw([], meta)]),
        prices={"m": {**price, "price_source_url": "https://example.test/p"}},
    )
    assert with_src.complete(_req()).usage.cost_usd == Decimal(2)


def test_missing_usage_is_none_not_zero() -> None:
    resp = GeminiProvider(
        KEY, "m", client=FakeClient([_raw([types.Part(text="x")])]), prices={}
    ).complete(_req())
    assert resp.usage.input_tokens is None and resp.usage.cost_usd is None


def test_retries_transient_then_succeeds() -> None:
    sleeps: list[float] = []
    client = FakeClient(
        [errors.APIError(429, {}), httpx.ReadTimeout("t"), _raw([types.Part(text="ok")])]
    )
    p = GeminiProvider(KEY, "m", client=client, sleep=sleeps.append, prices={})
    assert p.complete(_req()).text == "ok"
    assert len(client.calls) == 3 and len(sleeps) == 2


def test_gives_up_after_three_attempts() -> None:
    client = FakeClient([errors.ServerError(503, {})] * 3)
    p = GeminiProvider(KEY, "m", client=client, sleep=lambda _: None, prices={})
    with pytest.raises(ProviderError):
        p.complete(_req())
    assert len(client.calls) == 3


def test_no_retry_on_client_error() -> None:
    client = FakeClient([errors.ClientError(400, {}), _raw([])])
    p = GeminiProvider(KEY, "m", client=client, sleep=lambda _: None, prices={})
    with pytest.raises(ProviderError):
        p.complete(_req())
    assert len(client.calls) == 1


def test_thought_signature_round_trips_on_function_calls() -> None:
    sig = base64.b64encode(b"\x00opaque").decode()
    contents = to_contents(
        (Message(role="model", tool_calls=(ToolCall(id="c", name="t", args={}, signature=sig),)),)
    )
    part = (contents[0].parts or [])[0]
    assert part.thought_signature == b"\x00opaque"


def test_paces_calls_to_requests_per_minute() -> None:
    slept: list[float] = []
    provider = GeminiProvider(
        SecretStr("k"),
        "m",
        client=object(),
        sleep=slept.append,
        prices={"m": {"requests_per_minute": 6}},
    )
    provider._pace()
    provider._pace()
    assert slept and 9.9 < slept[0] <= 10.0


def test_quota_429_falls_back_to_next_model() -> None:
    client = FakeClient([errors.APIError(429, {}), _raw([types.Part(text="fallback-ok")])])
    provider = GeminiProvider(
        KEY,
        "gemini-4-hydrogen",
        fallback_models=("gemini-3.5-flash-lite",),
        client=client,
        sleep=lambda _: None,
        prices={},
    )
    resp = provider.complete(_req())
    assert resp.text == "fallback-ok"
    assert resp.model == "gemini-3.5-flash-lite"
    assert [c["model"] for c in client.calls] == ["gemini-4-hydrogen", "gemini-3.5-flash-lite"]


def test_unavailable_503_fast_fails_over_to_next_model(
    caplog: pytest.LogCaptureFixture,
) -> None:
    sleeps: list[float] = []
    client = FakeClient([errors.ServerError(503, {}), _raw([types.Part(text="healthy-ok")])])
    provider = GeminiProvider(
        KEY,
        "gemini-4-hydrogen",
        fallback_models=("gemini-3.5-flash-lite", "gemini-3.5-flash"),
        client=client,
        sleep=sleeps.append,
        prices={},
    )
    with caplog.at_level("WARNING"):
        resp = provider.complete(_req())
    assert resp.text == "healthy-ok"
    assert resp.model == "gemini-3.5-flash-lite"
    assert [c["model"] for c in client.calls] == ["gemini-4-hydrogen", "gemini-3.5-flash-lite"]
    assert sleeps == []
    assert "gemini failover: gemini-4-hydrogen -> gemini-3.5-flash-lite (503)" in caplog.text
    assert KEY.get_secret_value() not in caplog.text


def test_cooldown_skips_recently_overloaded_model_and_recovers() -> None:
    clock = [100.0]
    client = FakeClient(
        [
            errors.ServerError(503, {}),
            _raw([types.Part(text="first-fallback")]),
            _raw([types.Part(text="second-direct")]),
            _raw([types.Part(text="recovered-primary")]),
        ]
    )
    provider = GeminiProvider(
        KEY,
        "gemini-4-hydrogen",
        fallback_models=("gemini-3.5-flash-lite",),
        client=client,
        sleep=lambda _: None,
        now=lambda: clock[0],
        prices={},
    )
    first = provider.complete(_req())
    assert first.text == "first-fallback"
    assert first.model == "gemini-3.5-flash-lite"

    clock[0] += COOLDOWN_S - 1.0
    second = provider.complete(_req())
    assert second.text == "second-direct"
    assert second.model == "gemini-3.5-flash-lite"

    clock[0] += 2.0
    third = provider.complete(_req())
    assert third.text == "recovered-primary"
    assert third.model == "gemini-4-hydrogen"

    assert [c["model"] for c in client.calls] == [
        "gemini-4-hydrogen",
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash-lite",
        "gemini-4-hydrogen",
    ]


def test_cooldown_429_skips_primary_and_keeps_cooled_as_last_resort() -> None:
    clock = [50.0]
    client = FakeClient(
        [
            errors.APIError(429, {}),
            _raw([types.Part(text="fallback-ok")]),
            errors.ServerError(503, {}),
            _raw([types.Part(text="primary-last-resort")]),
        ]
    )
    provider = GeminiProvider(
        KEY,
        "gemini-4-hydrogen",
        fallback_models=("gemini-3.5-flash-lite",),
        client=client,
        sleep=lambda _: None,
        now=lambda: clock[0],
        prices={},
    )
    assert provider.complete(_req()).model == "gemini-3.5-flash-lite"
    clock[0] += 5.0
    resp = provider.complete(_req())
    assert resp.text == "primary-last-resort"
    assert resp.model == "gemini-4-hydrogen"
    assert [c["model"] for c in client.calls] == [
        "gemini-4-hydrogen",
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash-lite",
        "gemini-4-hydrogen",
    ]
