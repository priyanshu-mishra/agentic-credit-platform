"""Provider construction from settings: fixture replay, or live Gemini with recording."""

from __future__ import annotations

from aegis.config import Settings
from aegis.harness.providers import FixtureModelProvider, ModelProvider


def build_provider(settings: Settings) -> ModelProvider:
    if settings.mode == "fixture":
        return FixtureModelProvider.from_file(settings.model_fixture_path)
    if settings.gemini_api_key is None:  # config validation already forbids this; belt and braces
        raise RuntimeError("live mode requires AEGIS_GEMINI_API_KEY")
    from aegis.harness.gemini import GeminiProvider  # lazy: keeps SDK import out of fixture mode
    from aegis.harness.recording import RecordingProvider

    fallbacks = settings.gemini_fallback_models if settings.model_failover == "disclosed" else ()
    live = GeminiProvider(
        settings.gemini_api_key,
        settings.gemini_model,
        fallback_models=fallbacks,
    )
    return RecordingProvider(live, settings.model_fixture_path)
