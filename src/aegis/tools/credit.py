"""Read-only credit tools over the deterministic kernel. as_of always comes from the context."""

from __future__ import annotations

from decimal import Decimal
from typing import Annotated, Any

from pydantic import BaseModel, ConfigDict, Field

from aegis.analytics.coverage import issuer_coverage, source_of
from aegis.analytics.pipeline import MetricsComputation, compute_issuer_metrics
from aegis.contracts.financial import IssuerConfig
from aegis.contracts.report import ISSUER_ID
from aegis.data.mapping import StandardMapping, get_issuer, load_mapping
from aegis.tools.registry import ToolContext, ToolFailure, ToolOutput, ToolRepository, ToolSpec

MAX_PERIODS = 8
DEFAULT_PERIODS = 4


class _Args(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class IssuerArgs(_Args):
    issuer_id: Annotated[str, Field(pattern=ISSUER_ID, description="Issuer id, e.g. UPS")]


class MetricsArgs(IssuerArgs):
    max_periods: int = Field(
        default=DEFAULT_PERIODS, ge=1, le=MAX_PERIODS, description="Newest periods to return"
    )


def _num(value: Decimal | None) -> str | None:
    return None if value is None else str(value)


def _compute(
    repo: ToolRepository, issuer_id: str, ctx: ToolContext
) -> tuple[IssuerConfig, StandardMapping, MetricsComputation]:
    issuer = repo.get_issuer(issuer_id)
    if issuer is None:
        try:
            issuer = get_issuer(issuer_id)
        except KeyError:
            raise ToolFailure(f"unknown issuer {issuer_id!r}") from None
    mapping = load_mapping(issuer)
    result = compute_issuer_metrics(
        issuer,
        repo.facts_for_issuer(issuer_id),
        repo.artifacts_for_issuer(issuer_id),
        ctx.as_of,
        mapping,
    )
    return issuer, mapping, result


def credit_tools(repo: ToolRepository) -> list[ToolSpec]:
    def profile(args: IssuerArgs, ctx: ToolContext) -> ToolOutput:
        issuer, mapping, result = _compute(repo, args.issuer_id, ctx)
        cov = issuer_coverage(issuer, result, source_of(issuer))
        return ToolOutput(
            data={
                "issuer_id": issuer.issuer_id,
                "name": issuer.name,
                "country": issuer.country,
                "accounting_standard": issuer.accounting_standard,
                "currency": issuer.reporting_currency,
                "frequency": issuer.frequency,
                "fiscal_year_end": issuer.fiscal_year_end,
                "lease_basis": mapping.lease_basis,
                "source": cov.source,
                "known_gaps": list(cov.known_gaps),
                "periods_available": [p.period_label for p in result.metrics.periods],
            }
        )

    def metrics(args: MetricsArgs, ctx: ToolContext) -> ToolOutput:
        _, _, result = _compute(repo, args.issuer_id, ctx)
        if not result.metrics.periods:
            raise ToolFailure(f"no data for {args.issuer_id} at the run as-of")
        # Persist so /v1/calculations and evidence drilldown can resolve the ids (idempotent).
        repo.insert_snapshot(result.snapshot)
        repo.insert_calculations(result.calculations)
        periods = result.metrics.periods[: args.max_periods]
        wanted = {v.calculation_id for p in periods for v in p.metrics.values()}
        used = [c for c in result.calculations if c.calculation_id in wanted]
        warnings = sorted({w for c in used for w in c.warnings})
        data: dict[str, Any] = {
            "issuer_id": args.issuer_id,
            "currency": result.metrics.currency,
            "lease_basis": result.metrics.lease_basis,
            "frequency": result.metrics.frequency,
            "periods": [
                {
                    "period_label": p.period_label,
                    "period_end": p.period_end.isoformat(),
                    "metrics": {
                        name: {
                            "value": _num(v.value),
                            "unit": v.unit,
                            "calculation_id": v.calculation_id,
                            "warnings": list(v.warnings),
                        }
                        for name, v in p.metrics.items()
                    },
                }
                for p in periods
            ],
            "coverage_notes": list(result.metrics.coverage.notes),
        }
        return ToolOutput(
            data=data,
            calculation_ids=tuple(sorted(wanted)),
            evidence_ids=tuple(sorted({e for c in used for e in c.evidence_ids})),
            warnings=tuple(warnings),
        )

    return [
        ToolSpec(
            "get_issuer_profile",
            "Static profile and data-coverage gaps for one issuer, as of the run cutoff.",
            frozenset({"planner", "analyst"}),
            IssuerArgs,
            profile,
        ),
        ToolSpec(
            "get_credit_metrics",
            "Computed credit metrics (leverage, coverage, liquidity, FCF) per period, newest"
            " first, each with a calculation_id. Values are kernel output; null means unavailable.",
            frozenset({"analyst"}),
            MetricsArgs,
            metrics,
        ),
    ]
