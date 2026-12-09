"""Thread-safe model-call budget shared across parallel branches."""

from __future__ import annotations

import threading
import time
from typing import Any

from aegis.contracts.runs import Budget
from aegis.harness.providers import ModelUsage


class BudgetExceeded(RuntimeError):  # noqa: N818 - name fixed by the interface spec
    def __init__(self, reason: str) -> None:
        super().__init__(f"budget exceeded: {reason}")
        self.reason = reason  # "model_calls" | "tokens" | "deadline"


class BudgetLedger:
    def __init__(
        self,
        budget: Budget,
        *,
        used_calls: int = 0,
        used_tokens: int = 0,
        started_at: float | None = None,
    ) -> None:
        self._budget = budget
        self._calls = used_calls
        self._tokens = used_tokens
        self._unknown = 0
        self._started = time.monotonic() if started_at is None else started_at  # monotonic
        self._lock = threading.Lock()

    def _seconds_left(self) -> float:
        return self._budget.deadline_seconds - (time.monotonic() - self._started)

    def deadline_monotonic(self) -> float:
        """time.monotonic() value at which the wall-clock deadline expires."""
        return self._started + self._budget.deadline_seconds

    def reserve_call(self) -> None:
        """Atomically claim one call slot; raises before the call is made."""
        with self._lock:
            if self._seconds_left() <= 0:
                raise BudgetExceeded("deadline")
            if self._calls >= self._budget.max_model_calls:
                raise BudgetExceeded("model_calls")
            if self._tokens >= self._budget.max_total_tokens:
                raise BudgetExceeded("tokens")
            self._calls += 1

    def record(self, usage: ModelUsage) -> None:
        with self._lock:
            if usage.input_tokens is None or usage.output_tokens is None:
                self._unknown += 1  # unknown counts as 0 but stays visible in the snapshot
            self._tokens += (usage.input_tokens or 0) + (usage.output_tokens or 0)

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            return {
                "calls": self._calls,
                "tokens": self._tokens,
                "max_calls": self._budget.max_model_calls,
                "max_tokens": self._budget.max_total_tokens,
                "seconds_left": max(0.0, self._seconds_left()),
                "unknown_usage_calls": self._unknown,
            }
