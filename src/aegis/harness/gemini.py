"""Gemini provider (google-genai). Never logs prompts, outputs or the API key."""

from __future__ import annotations

import base64
import random
import threading
import time
from collections.abc import Callable
from decimal import Decimal
from pathlib import Path
from typing import Any

import httpx
import yaml
from google import genai
from google.genai import errors, types
from pydantic import SecretStr

from aegis.harness.providers import (
    Message,
    ModelRequest,
    ModelResponse,
    ModelUsage,
    ProviderError,
    ToolCall,
)

MODELS_CONFIG = Path(__file__).resolve().parents[3] / "configs" / "models.yaml"
TIMEOUT_MS = 60_000
MAX_ATTEMPTS = 3
BASE_DELAY_S = 1.0


def _retryable(exc: Exception) -> bool:
    if isinstance(exc, errors.APIError):
        return exc.code == 429 or exc.code >= 500
    return isinstance(exc, httpx.TimeoutException | TimeoutError)


def load_prices(path: Path = MODELS_CONFIG) -> dict[str, dict[str, Any]]:
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    models = data.get("models", {})
    return dict(models) if isinstance(models, dict) else {}


def to_contents(messages: tuple[Message, ...]) -> list[types.Content]:
    contents: list[types.Content] = []
    for m in messages:
        if m.role == "tool":
            part = types.Part(
                function_response=types.FunctionResponse(
                    id=m.tool_call_id, name=m.tool_name, response=m.tool_result or {}
                )
            )
            # Parallel tool results belong in one Content.
            if contents and contents[-1].role == "user" and _all_responses(contents[-1]):
                contents[-1] = types.Content(role="user", parts=[*(contents[-1].parts or []), part])
            else:
                contents.append(types.Content(role="user", parts=[part]))
            continue
        parts: list[types.Part] = []
        if m.text:
            parts.append(types.Part(text=m.text))
        parts.extend(
            types.Part(
                function_call=types.FunctionCall(id=c.id, name=c.name, args=c.args),
                thought_signature=base64.b64decode(c.signature) if c.signature else None,
            )
            for c in m.tool_calls
        )
        contents.append(types.Content(role=m.role, parts=parts))
    return contents


def _all_responses(content: types.Content) -> bool:
    return bool(content.parts) and all(p.function_response for p in content.parts or [])


def to_config(request: ModelRequest) -> types.GenerateContentConfig:
    tools: list[Any] | None = (
        [
            types.Tool(
                function_declarations=[
                    types.FunctionDeclaration(
                        name=t["name"],
                        description=t.get("description"),
                        parameters_json_schema=t.get("parameters"),
                    )
                    for t in request.tools
                ]
            )
        ]
        if request.tools
        else None
    )
    return types.GenerateContentConfig(
        system_instruction=request.system,
        temperature=request.temperature,
        tools=tools,
        automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
        response_mime_type="application/json" if request.response_schema else None,
        response_json_schema=request.response_schema,
    )


class GeminiProvider:
    name = "gemini"

    def __init__(
        self,
        api_key: SecretStr,
        model: str,
        *,
        client: Any | None = None,
        sleep: Callable[[float], None] = time.sleep,
        prices: dict[str, dict[str, Any]] | None = None,
    ) -> None:
        self.model: str | None = model
        self._model_id = model
        self._client = client or genai.Client(
            api_key=api_key.get_secret_value(),
            http_options=types.HttpOptions(timeout=TIMEOUT_MS),
        )
        self._sleep = sleep
        self._prices = load_prices() if prices is None else prices
        rpm = self._prices.get(model, {}).get("requests_per_minute")
        self._interval = 60.0 / rpm if rpm else 0.0
        self._next_slot = 0.0
        self._pace_lock = threading.Lock()

    def _pace(self) -> None:
        """Space calls to the configured quota so parallel branches don't trip 429s.

        shortcut: per-process pacing only; a shared limiter is needed for multiple workers.
        """
        if not self._interval:
            return
        with self._pace_lock:
            now = time.monotonic()
            slot = max(now, self._next_slot)
            self._next_slot = slot + self._interval
        if slot > now:
            self._sleep(slot - now)

    def _cost(self, usage: ModelUsage) -> Decimal | None:
        price = self._prices.get(self.model or "", {})
        inp, out = (
            price.get("input_usd_per_million_tokens"),
            price.get("output_usd_per_million_tokens"),
        )
        if inp is None or out is None or not price.get("price_source_url"):
            return None  # unverified price: unknown, not zero
        if usage.input_tokens is None or usage.output_tokens is None:
            return None
        return (
            Decimal(str(inp)) * usage.input_tokens + Decimal(str(out)) * usage.output_tokens
        ) / Decimal(1_000_000)

    def complete(self, request: ModelRequest) -> ModelResponse:
        contents, config = to_contents(request.messages), to_config(request)
        start = time.monotonic()
        for attempt in range(MAX_ATTEMPTS):
            self._pace()
            try:
                raw = self._client.models.generate_content(
                    model=self._model_id, contents=contents, config=config
                )
                break
            except Exception as exc:
                if attempt == MAX_ATTEMPTS - 1 or not _retryable(exc):
                    code = getattr(exc, "code", None)
                    raise ProviderError(
                        f"gemini call failed ({code or type(exc).__name__})"
                    ) from exc
                self._sleep(BASE_DELAY_S * 2**attempt * random.uniform(0.5, 1.5))  # noqa: S311
        return self._parse(raw, int((time.monotonic() - start) * 1000))

    def _parse(self, raw: Any, duration_ms: int) -> ModelResponse:
        texts: list[str] = []
        calls: list[ToolCall] = []
        candidates = raw.candidates or []
        for part in (
            (candidates[0].content.parts or []) if candidates and candidates[0].content else []
        ):
            if part.function_call is not None:
                fc = part.function_call
                calls.append(
                    ToolCall(
                        id=fc.id or f"{fc.name}_{len(calls)}",
                        name=fc.name or "",
                        args=dict(fc.args or {}),
                        signature=(
                            base64.b64encode(part.thought_signature).decode()
                            if part.thought_signature
                            else None
                        ),
                    )
                )
            elif part.text and not part.thought:
                texts.append(part.text)
        meta = raw.usage_metadata
        usage = ModelUsage(
            input_tokens=getattr(meta, "prompt_token_count", None),
            output_tokens=getattr(meta, "candidates_token_count", None),
        )
        usage = usage.model_copy(update={"cost_usd": self._cost(usage)})
        return ModelResponse(
            text="".join(texts) or None,
            tool_calls=tuple(calls),
            usage=usage,
            provider=self.name,
            model=self.model,
            duration_ms=duration_ms,
        )
