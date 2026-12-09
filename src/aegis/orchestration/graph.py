"""Peer credit comparison as a LangGraph specialist graph (docs/HARNESS.md runtime).

plan -> analyst x N (parallel, Send) -> synthesis -> verify -> [repair <= 2] -> approval
(interrupt) -> publish | reject. Model nodes get a task-specific prompt and tool subset;
verify/publish are deterministic. State holds ids and small JSON, never chat history.
"""

from __future__ import annotations

import operator
import time
from collections.abc import Callable
from contextlib import AbstractContextManager, nullcontext
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Annotated, Any, Literal, TypedDict

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, Send, interrupt
from pydantic import ValidationError

from aegis.agents import prompts
from aegis.agents.runner import AgentError, run_agent
from aegis.agents.schemas import (
    AnalystOutput,
    PlanOutput,
    RepairOutput,
    SynthesisOutput,
)
from aegis.contracts.ids import content_id
from aegis.contracts.report import (
    ComparisonClaim,
    MetricClaim,
    Report,
    ReportRevision,
    VerificationResult,
)
from aegis.harness.budget import BudgetExceeded
from aegis.harness.providers import FixtureNotFoundError, ProviderError
from aegis.orchestration.verifier import KernelView, material_warnings, verify

if TYPE_CHECKING:
    from aegis.runs.services import RunServices

GraphOutcome = Literal["waiting_approval", "published", "rejected", "failed", "cancelled"]
MAX_REPAIR_CYCLES = 2


class RunCancelledError(Exception):
    pass


class PlanInvalidError(Exception):
    pass


class State(TypedDict, total=False):
    plan: dict[str, Any]
    findings: Annotated[list[dict[str, Any]], operator.add]
    report: dict[str, Any]
    revision: int
    revision_hash: str
    verification: dict[str, Any]
    repair_cycle: int
    outcome: str
    error: str | None


class AnalystInput(TypedDict):
    issuer_id: str
    plan: dict[str, Any]


def revision_hash(report: Report, verification: VerificationResult, calcs: dict[str, Any]) -> str:
    body = {
        "report": report.model_dump(mode="json"),
        "verification": verification.model_dump(mode="json"),
        "calculations": {k: v.model_dump(mode="json") for k, v in calcs.items()},
    }
    return content_id("rev", body)


def build_graph(services: RunServices) -> StateGraph[State]:
    run = services.run
    kernel = KernelView(services.repo, run.issuer_ids, run.as_of)

    def node(name: str, fn: Callable[..., dict[str, Any]]) -> Callable[..., dict[str, Any]]:
        """Cancellation check plus node.started/completed events around every node."""

        def wrapped(state: Any) -> dict[str, Any]:
            branch = state.get("issuer_id") if isinstance(state, dict) else None
            if services.cancelled():
                raise RunCancelledError
            services.emit("node.started", {"node": name, "branch": branch})
            start = time.monotonic()
            result = fn(state)
            services.emit(
                "node.completed",
                {
                    "node": name,
                    "branch": branch,
                    "status": "ok",
                    "duration_ms": int((time.monotonic() - start) * 1000),
                },
            )
            return result

        return wrapped

    def plan_node(state: State) -> dict[str, Any]:
        plan, _ = run_agent(
            services,
            role="planner",
            task="plan",
            system_tools=prompts.PLANNER,
            system_final=prompts.PLANNER,
            use_tools=False,
            user_text=(
                f"Question: {run.question}\nRequested issuers: {', '.join(run.issuer_ids)}\n"
                f"As of: {run.as_of.astimezone(UTC).isoformat()}"
            ),
            output=PlanOutput,
        )
        # Deterministic plan validation: scope is the requested issuers, nothing else.
        if sorted(plan.issuer_ids) != sorted(run.issuer_ids):
            raise PlanInvalidError(
                f"plan issuers {plan.issuer_ids} != requested {list(run.issuer_ids)}"
            )
        task_ids = {t.task_id for t in plan.tasks}
        for task in plan.tasks:
            if any(dep not in task_ids or dep == task.task_id for dep in task.depends_on):
                raise PlanInvalidError(f"task {task.task_id} has invalid dependencies")
        services.emit("plan.created", {"plan": plan.model_dump(mode="json")})
        return {"plan": plan.model_dump(mode="json"), "repair_cycle": 0, "revision": 0}

    def fan_out(state: State) -> list[Send]:
        return [
            Send("analyst", AnalystInput(issuer_id=i, plan=state["plan"])) for i in run.issuer_ids
        ]

    def analyst_node(payload: AnalystInput) -> dict[str, Any]:
        issuer_id = payload["issuer_id"]
        focus = ", ".join(payload["plan"]["focus_metrics"])
        out, _ = run_agent(
            services,
            role="analyst",
            task="analyst",
            branch=issuer_id,
            system_tools=prompts.ANALYST,
            system_final=prompts.ANALYST_FINAL,
            user_text=(
                f"Issuer: {issuer_id}\nFocus metrics: {focus}\nQuestion: {run.question}\n"
                "The as-of date is fixed by the system."
            ),
            output=AnalystOutput,
        )
        if out.issuer_id != issuer_id:
            raise AgentError(f"analyst for {issuer_id} answered for {out.issuer_id}")
        return {"findings": [out.model_dump(mode="json")]}

    def calc_table(claims: list[MetricClaim]) -> str:
        rows = []
        for claim in claims:
            s = kernel.summary(claim.calculation_id)
            value = "null" if s is None or s.output is None else f"{s.output:.4f}"
            unit = s.unit if s else "?"
            rows.append(
                f"{claim.claim_id} | {claim.issuer_id} | {claim.metric} | "
                f"{claim.period_label} | {value} {unit} | {claim.calculation_id}"
            )
        return "claim_id | issuer | metric | period | value | calculation_id\n" + "\n".join(rows)

    def metric_claims(state: State) -> list[MetricClaim]:
        return [
            MetricClaim(issuer_id=f["issuer_id"], **c)
            for f in sorted(state["findings"], key=lambda f: str(f["issuer_id"]))
            for c in f["claims"]
        ]

    def assemble(
        claims: list[MetricClaim | ComparisonClaim], summary: str, assumptions: list[str]
    ) -> Report:
        referenced = {c.calculation_id for c in claims if isinstance(c, MetricClaim)} | {
            cid for c in claims if isinstance(c, ComparisonClaim) for cid in c.calculation_ids
        }
        summaries = [s for cid in sorted(referenced) if (s := kernel.summary(cid))]
        return Report(
            run_id=run.run_id,
            question=run.question,
            as_of=run.as_of,
            issuer_ids=run.issuer_ids,
            summary=summary,
            claims=tuple(claims),
            assumptions=tuple(assumptions),
            warnings=material_warnings(summaries),
            comparability_notes=kernel.coverage.comparability_notes,
        )

    def synthesis_node(state: State) -> dict[str, Any]:
        claims = metric_claims(state)
        observations = [o for f in state["findings"] for o in f.get("observations", [])]
        out, _ = run_agent(
            services,
            role="synthesis",
            task="synthesis",
            use_tools=False,
            system_tools=prompts.SYNTHESIS,
            system_final=prompts.SYNTHESIS,
            user_text=(
                f"Question: {run.question}\nCalculation table:\n{calc_table(claims)}\n"
                f"Analyst observations:\n- "
                + "\n- ".join(observations or ["none"])
                + "\nComparability notes:\n- "
                + "\n- ".join(kernel.coverage.comparability_notes or ("none",))
            ),
            output=SynthesisOutput,
        )
        comparisons = [ComparisonClaim(**c.model_dump()) for c in out.comparison_claims]
        report = assemble([*claims, *comparisons], out.summary, out.assumptions)
        return {"report": report.model_dump(mode="json")}

    def verify_node(state: State) -> dict[str, Any]:
        report = Report.model_validate(state["report"])
        cycle = state.get("repair_cycle", 0)
        result, calcs = verify(report, kernel, repair_cycle=cycle)
        rev_hash = revision_hash(report, result, calcs)
        number = state.get("revision", 0) + 1
        services.save_revision(
            ReportRevision(
                revision_hash=rev_hash,
                run_id=run.run_id,
                revision=number,
                report=report,
                calculations=calcs,
                verification=result,
                state="verified" if result.passed else "draft",
                created_at=datetime.now(UTC),
            )
        )
        services.emit(
            "verification.completed",
            {
                "revision_hash": rev_hash,
                "passed": result.passed,
                "repair_cycle": cycle,
                "checks": [c.model_dump(mode="json") for c in result.checks],
            },
        )
        services.emit(
            "artifact.created",
            {
                "kind": "report_revision",
                "revision_hash": rev_hash,
                "revision": number,
                "state": "verified" if result.passed else "draft",
            },
        )
        return {
            "verification": result.model_dump(mode="json"),
            "revision_hash": rev_hash,
            "revision": number,
        }

    def after_verify(state: State) -> str:
        if state["verification"]["passed"]:
            return "approval"
        if state.get("repair_cycle", 0) < MAX_REPAIR_CYCLES:
            return "repair"
        return "fail"

    def repair_node(state: State) -> dict[str, Any]:
        report = Report.model_validate(state["report"])
        failed = [c for c in state["verification"]["checks"] if not c["passed"] and c["hard"]]
        failed_ids = sorted({c["claim_id"] for c in failed if c["claim_id"]})
        metric = [c for c in report.claims if isinstance(c, MetricClaim)]
        out, _ = run_agent(
            services,
            role="synthesis",
            task="repair",
            use_tools=False,
            system_tools=prompts.REPAIR,
            system_final=prompts.REPAIR,
            user_text=(
                "Failed checks:\n"
                + "\n".join(f"- {c['claim_id']}: {c['check']}: {c['detail']}" for c in failed)
                + "\nFailed claims:\n"
                + "\n".join(c.model_dump_json() for c in report.claims if c.claim_id in failed_ids)
                + f"\nCalculation table:\n{calc_table(metric)}\nCurrent summary: {report.summary}"
            ),
            output=RepairOutput,
        )
        replaced: dict[str, MetricClaim | ComparisonClaim] = {}
        by_id = {c.claim_id: c for c in report.claims}
        for m in out.metric_claims:
            old = by_id.get(m.claim_id)
            if m.claim_id in failed_ids and isinstance(old, MetricClaim):
                replaced[m.claim_id] = MetricClaim(issuer_id=old.issuer_id, **m.model_dump())
        for comp in out.comparison_claims:
            if comp.claim_id in failed_ids:  # the repair may only touch failed claims
                replaced[comp.claim_id] = ComparisonClaim(**comp.model_dump())
        drop = set(out.drop_claim_ids) & set(failed_ids)
        claims = [replaced.get(c.claim_id, c) for c in report.claims if c.claim_id not in drop]
        summary = out.summary if out.summary is not None else report.summary
        repaired = assemble(claims, summary, list(report.assumptions))
        return {
            "report": repaired.model_dump(mode="json"),
            "repair_cycle": state.get("repair_cycle", 0) + 1,
        }

    def approval_node(state: State) -> dict[str, Any]:
        decided = services.latest_decision()
        # LangGraph re-runs an interrupted node on resume; announce the wait only once.
        if decided is None or decided.revision_hash != state["revision_hash"]:
            services.emit("approval.required", {"revision_hash": state["revision_hash"]})
        decision = interrupt({"revision_hash": state["revision_hash"]})
        if decision.get("revision_hash") != state["revision_hash"]:
            return {"outcome": "failed", "error": "approval is for a different revision"}
        if decision.get("decision") == "approve":
            services.publish(state["revision_hash"])
            return {"outcome": "published"}
        return {"outcome": "rejected"}

    def fail_node(state: State) -> dict[str, Any]:
        failed = [c for c in state["verification"]["checks"] if not c["passed"] and c["hard"]]
        return {
            "outcome": "failed",
            "error": f"verification failed after {MAX_REPAIR_CYCLES} repair cycles "
            f"({len(failed)} hard failure(s))",
        }

    graph: StateGraph[State] = StateGraph(State)
    graph.add_node("plan", node("plan", plan_node))
    graph.add_node("analyst", node("analyst", analyst_node))
    graph.add_node("synthesis", node("synthesis", synthesis_node))
    graph.add_node("verify", node("verify", verify_node))
    graph.add_node("repair", node("repair", repair_node))
    graph.add_node("approval", node("approval", approval_node))
    graph.add_node("fail", fail_node)
    graph.add_edge(START, "plan")
    graph.add_conditional_edges("plan", fan_out, ["analyst"])
    graph.add_edge("analyst", "synthesis")  # join: runs once all analyst branches finished
    graph.add_edge("synthesis", "verify")
    graph.add_conditional_edges("verify", after_verify, ["approval", "repair", "fail"])
    graph.add_edge("repair", "verify")
    graph.add_edge("approval", END)
    graph.add_edge("fail", END)
    return graph


def _postgres_checkpointer() -> AbstractContextManager[BaseCheckpointSaver[Any]]:
    from langgraph.checkpoint.postgres import PostgresSaver

    from aegis.config import Settings

    url = Settings(_env_file=".env").database_url.get_secret_value()
    return PostgresSaver.from_conn_string(url.replace("postgresql+psycopg://", "postgresql://"))


def execute(
    services: RunServices,
    *,
    checkpointer: BaseCheckpointSaver[Any] | None = None,
) -> tuple[GraphOutcome, str | None]:
    """Start or resume the run's graph. Never raises for model/tool/budget failures."""
    from aegis.runs.repository import PublicationRefused  # lazy: runs imports orchestration lazily

    manager: AbstractContextManager[BaseCheckpointSaver[Any]] = (
        nullcontext(checkpointer) if checkpointer is not None else _postgres_checkpointer()
    )
    with manager as saver:
        if checkpointer is None:
            saver.setup()  # type: ignore[attr-defined]  # creates LangGraph's own tables, idempotent
        app = build_graph(services).compile(checkpointer=saver)
        config: Any = {"configurable": {"thread_id": services.run.run_id}, "recursion_limit": 40}
        try:
            snapshot = app.get_state(config)
            if snapshot.interrupts:
                decision = services.latest_decision()
                if decision is None:
                    return "waiting_approval", None
                app.invoke(
                    Command(
                        resume={
                            "decision": decision.decision,
                            "revision_hash": decision.revision_hash,
                        }
                    ),
                    config,
                )
            elif snapshot.next:
                app.invoke(None, config)  # crashed mid-run: continue from the last checkpoint
            elif snapshot.values.get("outcome"):
                pass  # finished before a crash/requeue: report it, never re-run from START
            else:
                services.emit(
                    "run.started",
                    {
                        "mode": services.run.mode,
                        "model": services.run.model,
                        "issuer_ids": list(services.run.issuer_ids),
                        "as_of": services.run.as_of.isoformat(),
                        "budget": services.run.budget.model_dump(),
                    },
                )
                app.invoke({"findings": []}, config)
        except RunCancelledError:
            return "cancelled", None
        except BudgetExceeded as exc:
            return "failed", f"budget exhausted: {exc}"
        except (AgentError, PlanInvalidError, ProviderError) as exc:
            return "failed", str(exc)
        except FixtureNotFoundError:
            return "failed", "no recorded model response for this request (fixture mode)"
        except PublicationRefused as exc:
            if services.cancelled():
                return "cancelled", None
            return "failed", f"publication refused: {exc}"
        except ValidationError as exc:  # model output that slipped past the output schema
            return "failed", f"invalid model output: {exc.error_count()} validation error(s)"
        final = app.get_state(config)
        if final.interrupts:
            return "waiting_approval", None
        values: dict[str, Any] = dict(final.values)
        outcome = values.get("outcome")
        if outcome in ("published", "rejected", "failed"):
            return outcome, values.get("error")
        return "failed", "graph ended without an outcome"
