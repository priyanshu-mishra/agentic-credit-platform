"""Peer comparison graph end to end with a scripted model, real tools, real verifier, in-memory
checkpoints. No DB, no network, no live model."""

from __future__ import annotations

import json
import re
from collections.abc import Sequence
from datetime import UTC, datetime
from decimal import Decimal
from types import SimpleNamespace
from typing import Any, Literal

from langgraph.checkpoint.memory import MemorySaver

from aegis.analytics.credit import evidence_id_for
from aegis.contracts.financial import IssuerConfig, SnapshotRecord
from aegis.contracts.metrics import CalculationRecord
from aegis.contracts.report import ReportRevision
from aegis.contracts.runs import ApprovalRecord, Budget, RunRecord
from aegis.harness.budget import BudgetLedger
from aegis.harness.providers import ModelRequest, ModelResponse, ModelUsage, ToolCall
from aegis.orchestration.graph import execute
from aegis.tools.registry import build_registry
from tests.unit.kernel_factory import QUARTERLY, full_quarterly_book

AS_OF = datetime(2026, 3, 31, tzinfo=UTC)
ISSUERS = ("SYNQ", "SYNR")


class TwoIssuerRepo:
    def __init__(self) -> None:
        base = full_quarterly_book()
        self.issuers = {
            "SYNQ": QUARTERLY,
            "SYNR": QUARTERLY.model_copy(update={"issuer_id": "SYNR"}),
        }
        self.facts = {
            "SYNQ": tuple(base),
            "SYNR": tuple(
                f.model_copy(update={"issuer_id": "SYNR", "fact_id": f.fact_id + "r"}) for f in base
            ),
        }
        self.evidence = {
            evidence_id_for(f.fact_id): SimpleNamespace(fact=f)
            for facts in self.facts.values()
            for f in facts
        }
        self.calcs: dict[str, CalculationRecord] = {}

    def get_issuer(self, issuer_id: str) -> IssuerConfig | None:
        return self.issuers.get(issuer_id)

    def facts_for_issuer(self, issuer_id: str) -> Any:
        return self.facts.get(issuer_id, ())

    def artifacts_for_issuer(self, issuer_id: str) -> Any:
        return ()

    def insert_snapshot(self, record: SnapshotRecord) -> int:
        return 1

    def insert_calculations(self, records: Sequence[CalculationRecord]) -> int:
        self.calcs.update({r.calculation_id: r for r in records})
        return len(records)

    def get_calculation(self, calculation_id: str) -> CalculationRecord | None:
        return self.calcs.get(calculation_id)

    def get_evidence(self, evidence_id: str) -> Any:
        return self.evidence.get(evidence_id)


def _resp(text: str | None = None, calls: tuple[ToolCall, ...] = ()) -> ModelResponse:
    return ModelResponse(
        text=text,
        tool_calls=calls,
        usage=ModelUsage(input_tokens=100, output_tokens=20, cost_usd=None),
        provider="scripted",
        model=None,
        duration_ms=1,
    )


class ScriptedModel:
    """Deterministic stand-in for the LLM. ``bad_synthesis`` writes an untraced figure once."""

    name = "scripted"
    model = None

    def __init__(self, *, bad_synthesis: bool = False) -> None:
        self.bad_synthesis = bad_synthesis
        self.tasks: list[str] = []

    def complete(self, request: ModelRequest) -> ModelResponse:
        self.tasks.append(request.task)
        user = request.messages[0].text or ""
        if request.task == "plan-final":
            requested = re.search(r"Requested issuers: (.+)", user)
            assert requested
            ids = [i.strip() for i in requested.group(1).split(",")]
            tasks: list[dict[str, Any]] = [
                {"task_id": i.lower(), "kind": "analyze_issuer", "issuer_id": i} for i in ids
            ]
            tasks.append(
                {
                    "task_id": "compare",
                    "kind": "compare_issuers",
                    "depends_on": [i.lower() for i in ids],
                }
            )
            return _resp(
                json.dumps(
                    {
                        "issuer_ids": ids,
                        "focus_metrics": ["gross_leverage"],
                        "tasks": tasks,
                        "rationale": "Leverage first (scripted stand-in model, not an LLM).",
                    }
                )
            )
        issuer = re.search(r"Issuer: (\w+)", user)
        if request.task == "analyst":
            if any(m.role == "tool" for m in request.messages):
                return _resp("done")
            assert issuer
            return _resp(
                calls=(
                    ToolCall(
                        id="t1", name="get_credit_metrics", args={"issuer_id": issuer.group(1)}
                    ),
                )
            )
        if request.task == "analyst-final":
            assert issuer
            tool = next(m for m in request.messages if m.role == "tool")
            assert tool.tool_result is not None
            period = next(
                p
                for p in tool.tool_result["data"]["periods"]
                if p["metrics"]["gross_leverage"]["value"] is not None
            )
            cell = period["metrics"]["gross_leverage"]
            iid = issuer.group(1)
            return _resp(
                json.dumps(
                    {
                        "issuer_id": iid,
                        "claims": [
                            {
                                "claim_id": f"{iid.lower()}-gross_leverage",
                                "metric": "gross_leverage",
                                "period_label": period["period_label"],
                                "calculation_id": cell["calculation_id"],
                                "statement": f"Gross leverage was {Decimal(cell['value']):.2f}x.",
                            }
                        ],
                    }
                )
            )
        if request.task in ("synthesis-final", "repair-final"):
            rows = [
                line.split(" | ")
                for line in user.splitlines()
                if line.count(" | ") == 5 and not line.startswith("claim_id")
            ]
            figures = [f"{r[1]} {Decimal(r[4].split()[0]):.2f}x" for r in rows if r[4] != "null x"]
            if self.bad_synthesis and request.task == "synthesis-final":
                figures = ["9.99x"]
            claim = {
                "claim_id": "cmp-gross_leverage",
                "metric": "gross_leverage",
                "issuer_ids": [r[1] for r in rows],
                "period_basis": "latest",
                "calculation_ids": [r[5] for r in rows],
                "supporting_claim_ids": [r[0] for r in rows],
                "statement": "Gross leverage: " + ", ".join(figures) + ".",
            }
            if request.task == "repair-final":
                return _resp(json.dumps({"comparison_claims": [claim]}))
            return _resp(
                json.dumps(
                    {
                        "summary": "Gross leverage compared across the requested issuers.",
                        "comparison_claims": [claim],
                        "assumptions": ["Synthetic data."],
                    }
                )
            )
        raise AssertionError(f"unexpected task {request.task}")


class FakeServices:
    def __init__(self, provider: ScriptedModel) -> None:
        now = datetime.now(UTC)
        budget = Budget()
        self.run = RunRecord(
            run_id="run_" + "a" * 32,
            status="running",
            question="Compare leverage.",
            issuer_ids=ISSUERS,
            as_of=AS_OF,
            mode="fixture",
            model=None,
            budget=budget,
            created_at=now,
            updated_at=now,
        )
        self.budget = BudgetLedger(budget)
        self.provider = provider
        self.repo = TwoIssuerRepo()
        self.tools = build_registry(self.repo)
        self.events: list[tuple[str, dict[str, Any]]] = []
        self.revisions: list[ReportRevision] = []
        self.published: list[str] = []
        self.decision: ApprovalRecord | None = None

    def emit(self, type: str, payload: dict[str, Any]) -> int:
        json.dumps(payload)  # payloads must be JSON-serialisable for run_event
        self.events.append((type, payload))
        return len(self.events)

    def cancelled(self) -> bool:
        return False

    def save_revision(self, revision: ReportRevision) -> None:
        self.revisions.append(revision)

    def publish(self, revision_hash: str) -> None:
        self.published.append(revision_hash)

    def latest_decision(self) -> ApprovalRecord | None:
        return self.decision

    def decide(self, decision: Literal["approve", "reject"]) -> None:
        self.decision = ApprovalRecord(
            run_id=self.run.run_id,
            revision_hash=self.revisions[-1].revision_hash,
            decision=decision,
            reason="ok" if decision == "approve" else "no",
            reviewer="owner",
            decided_at=datetime.now(UTC),
        )


def _types(services: FakeServices) -> list[str]:
    return [t for t, _ in services.events]


def test_parallel_analysts_verify_then_wait_for_approval_then_publish() -> None:
    services, saver = FakeServices(ScriptedModel()), MemorySaver()
    assert execute(services, checkpointer=saver) == ("waiting_approval", None)  # type: ignore[arg-type]

    branches = {p["branch"] for t, p in services.events if t == "tool.completed"}
    assert branches == set(ISSUERS)
    revision = services.revisions[-1]
    assert revision.verification.passed and revision.state == "verified"
    assert revision.report.warnings == ()  # complete synthetic book: nothing material
    assert {c.issuer_id for c in revision.calculations.values()} == set(ISSUERS)
    assert _types(services)[-1] == "approval.required"
    assert services.published == []

    services.decide("approve")
    assert execute(services, checkpointer=saver) == ("published", None)  # type: ignore[arg-type]
    assert services.published == [revision.revision_hash]
    assert _types(services).count("approval.required") == 1


def test_reject_never_publishes() -> None:
    services, saver = FakeServices(ScriptedModel()), MemorySaver()
    execute(services, checkpointer=saver)  # type: ignore[arg-type]
    services.decide("reject")
    assert execute(services, checkpointer=saver) == ("rejected", None)  # type: ignore[arg-type]
    assert services.published == []


def test_untraced_figure_fails_verification_and_is_repaired() -> None:
    model = ScriptedModel(bad_synthesis=True)
    services = FakeServices(model)
    assert execute(services, checkpointer=MemorySaver())[0] == "waiting_approval"  # type: ignore[arg-type]
    first, last = services.revisions[0], services.revisions[-1]
    failed = [c for c in first.verification.checks if not c.passed]
    assert [c.check for c in failed] == ["numbers_in_text_traced"]
    assert failed[0].claim_id == "cmp-gross_leverage"
    assert "repair-final" in model.tasks
    assert last.verification.passed and last.verification.repair_cycle == 1
    assert first.revision_hash != last.revision_hash


def test_budget_exhaustion_fails_run_visibly() -> None:
    services = FakeServices(ScriptedModel())
    services.budget = BudgetLedger(Budget(max_model_calls=2))
    outcome, error = execute(services, checkpointer=MemorySaver())  # type: ignore[arg-type]
    assert outcome == "failed" and error is not None and "budget" in error
    assert services.revisions == []


def test_finished_run_is_not_rerun_on_requeue() -> None:
    model = ScriptedModel()
    services, saver = FakeServices(model), MemorySaver()
    execute(services, checkpointer=saver)  # type: ignore[arg-type]
    services.decide("approve")
    execute(services, checkpointer=saver)  # type: ignore[arg-type]
    calls = len(model.tasks)
    # e.g. lease lost after publish: the worker leases the run again
    assert execute(services, checkpointer=saver) == ("published", None)  # type: ignore[arg-type]
    assert len(model.tasks) == calls and services.published == [
        services.revisions[-1].revision_hash
    ]


def test_assumption_with_figure_and_out_of_scope_calc_fail_verification() -> None:
    from aegis.contracts.report import ComparisonClaim, Report
    from aegis.orchestration.verifier import KernelView, verify

    services = FakeServices(ScriptedModel())
    execute(services, checkpointer=MemorySaver())  # type: ignore[arg-type]
    report = services.revisions[-1].report
    kernel = KernelView(services.repo, ISSUERS, AS_OF)
    bad = report.model_copy(update={"assumptions": ("SYNQ leverage of 4.75x assumed stable",)})
    assert not verify(bad, kernel, repair_cycle=0)[0].passed

    narrowed = Report.model_validate(report.model_dump() | {"issuer_ids": ("SYNQ",)})
    result, _ = verify(narrowed, KernelView(services.repo, ("SYNQ",), AS_OF), repair_cycle=0)
    scope = [c for c in result.checks if not c.passed and "outside run scope" in c.detail]
    assert not result.passed and scope
    assert any(isinstance(c, ComparisonClaim) for c in report.claims)
