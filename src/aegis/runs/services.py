"""The ``RunServices`` handed to the orchestration graph, backed by the run repository.

Every write is fenced by the worker's ``lease_epoch``; a stale worker gets ``LeaseLost``.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Protocol

from aegis.contracts.report import ReportRevision
from aegis.contracts.runs import ApprovalRecord, EventType, RunRecord
from aegis.runs.repository import LeaseLost as LeaseLost
from aegis.runs.repository import PublicationRefused as PublicationRefused
from aegis.runs.repository import RunRepository

if TYPE_CHECKING:
    from aegis.data.repository import Repository
    from aegis.harness.budget import BudgetLedger
    from aegis.harness.providers import ModelProvider
    from aegis.tools.registry import ToolRegistry


class RunServices(Protocol):
    run: RunRecord
    budget: BudgetLedger
    provider: ModelProvider
    tools: ToolRegistry
    repo: Repository

    def emit(self, type: EventType, payload: dict[str, Any]) -> int: ...

    def cancelled(self) -> bool: ...

    def save_revision(self, revision: ReportRevision) -> None: ...

    def publish(self, revision_hash: str) -> None: ...

    def latest_decision(self) -> ApprovalRecord | None: ...


def rebuild_budget(runs: RunRepository, run: RunRecord) -> BudgetLedger:
    """Restart-safe ledger: replay ``model.completed`` events already persisted for this run."""
    from aegis.harness.budget import BudgetLedger  # lazy: owned by the harness package

    calls = tokens = 0
    after = 0
    while batch := runs.events_after(run.run_id, after):
        after = batch[-1].seq
        for event in batch:
            if event.type == "model.completed":
                calls += 1
                tokens += int(event.payload.get("input_tokens") or 0)
                tokens += int(event.payload.get("output_tokens") or 0)
    return BudgetLedger(run.budget, used_calls=calls, used_tokens=tokens)


class DbRunServices:
    def __init__(
        self,
        *,
        runs: RunRepository,
        run: RunRecord,
        epoch: int,
        provider: ModelProvider,
        tools: ToolRegistry,
        repo: Repository,
    ) -> None:
        self._runs = runs
        self._epoch = epoch
        self.run = run
        self.provider = provider
        self.tools = tools
        self.repo = repo
        self.budget = rebuild_budget(runs, run)

    def emit(self, type: EventType, payload: dict[str, Any]) -> int:
        return self._runs.append_event(self.run.run_id, type, payload, epoch=self._epoch)

    def cancelled(self) -> bool:
        current = self._runs.get(self.run.run_id)
        return current is None or current.status in ("cancel_requested", "cancelled")

    def save_revision(self, revision: ReportRevision) -> None:
        self._runs.save_revision(revision, epoch=self._epoch)

    def publish(self, revision_hash: str) -> None:
        self._runs.publish(self.run.run_id, revision_hash, epoch=self._epoch)

    def latest_decision(self) -> ApprovalRecord | None:
        return self._runs.latest_decision(self.run.run_id)
