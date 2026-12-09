"""Record live model responses into a fixture file that FixtureModelProvider replays."""

from __future__ import annotations

import json
import os
import tempfile
import threading
from pathlib import Path

from aegis.harness.providers import ModelProvider, ModelRequest, ModelResponse, fixture_key


class RecordingProvider:
    def __init__(self, inner: ModelProvider, path: Path) -> None:
        self._inner = inner
        self._path = path
        self._lock = threading.Lock()
        self.name = inner.name
        self.model = inner.model

    def complete(self, request: ModelRequest) -> ModelResponse:
        key = fixture_key(request)
        response = self._inner.complete(request).model_copy(update={"fixture_id": key})
        with self._lock:
            existing = (
                json.loads(self._path.read_text(encoding="utf-8")) if self._path.exists() else {}
            )
            existing[key] = response.model_dump(mode="json")
            self._write(existing)
        return response

    def _write(self, data: dict[str, object]) -> None:
        # Atomic: temp file in the same directory, then rename. Sorted keys: stable diffs.
        self._path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=self._path.parent, prefix=".fixture-", suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(data, handle, sort_keys=True, indent=2, ensure_ascii=True)
                handle.write("\n")
            os.replace(tmp, self._path)
        except BaseException:
            Path(tmp).unlink(missing_ok=True)
            raise
