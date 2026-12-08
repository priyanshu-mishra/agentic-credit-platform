"""Credit metrics over resolved canonical values. Pure Decimal arithmetic; no I/O.

Every metric yields a ``CalculationRecord`` even when it cannot be computed: the output is then
``None`` with a warning explaining why (missing input, nonpositive denominator, unexpected sign).
A missing value is never treated as zero.

EBITDA is *reported* EBITDA: operating profit plus depreciation and amortisation as tagged.
Impairments and other one-off items are not added back (owner decision 2026-12-08; adjusted
EBITDA is a candidate for a versioned ``credit-metrics/2``).
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal, localcontext

from aegis.contracts.ids import content_id
from aegis.contracts.metrics import CalculationInput, CalculationRecord, MetricName, WarningCode
from aegis.data.mapping import CanonicalItem
from aegis.data.periods import FiscalPeriod, Resolver, Value

FORMULA_VERSION = "credit-metrics/1"
RATIO_UNIT = "x"
PRECISION = 34  # decimal128; outputs are stored unrounded, rounding is display-only

DEBT_METRICS: frozenset[MetricName] = frozenset(
    {"gross_leverage", "net_leverage", "liquidity_ratio", "liquidity_surplus"}
)

_REPORTED_EBITDA = (
    "reported_ebitda_ltm (= ebit_ltm + d_and_a_ltm; no impairment or one-off add-backs)"
)


def evidence_id_for(fact_id: str) -> str:
    """Must match the loader's evidence id derivation."""
    return content_id("evd", {"fact_id": fact_id})


@dataclass(frozen=True)
class _Input:
    name: str
    value: Value | None


@dataclass(frozen=True)
class _Spec:
    metric: MetricName
    formula: str
    unit: str  # "x" or "currency"
    inputs: tuple[tuple[str, CanonicalItem, str], ...]  # (input name, item, "instant"|"ltm")
    compute: Callable[[dict[str, Decimal]], tuple[Decimal | None, WarningCode | None]]


def _ratio(num: Decimal, den: Decimal) -> tuple[Decimal | None, WarningCode | None]:
    if den <= 0:
        return None, "nonpositive_denominator"
    return num / den, None


SPECS: tuple[_Spec, ...] = (
    _Spec(
        metric="gross_leverage",
        formula=f"total_debt / {_REPORTED_EBITDA}",
        unit=RATIO_UNIT,
        inputs=(
            ("total_debt", "total_debt", "instant"),
            ("ebit_ltm", "ebit", "ltm"),
            ("d_and_a_ltm", "d_and_a", "ltm"),
        ),
        compute=lambda v: _ratio(v["total_debt"], v["ebit_ltm"] + v["d_and_a_ltm"]),
    ),
    _Spec(
        metric="net_leverage",
        formula=f"(total_debt - cash) / {_REPORTED_EBITDA}",
        unit=RATIO_UNIT,
        inputs=(
            ("total_debt", "total_debt", "instant"),
            ("cash", "cash", "instant"),
            ("ebit_ltm", "ebit", "ltm"),
            ("d_and_a_ltm", "d_and_a", "ltm"),
        ),
        compute=lambda v: _ratio(v["total_debt"] - v["cash"], v["ebit_ltm"] + v["d_and_a_ltm"]),
    ),
    _Spec(
        metric="fcf_ltm",
        formula="cfo_ltm - capex_ltm",
        unit="currency",
        inputs=(("cfo_ltm", "cfo", "ltm"), ("capex_ltm", "capex", "ltm")),
        compute=lambda v: (
            (None, "unexpected_sign")
            if v["capex_ltm"] < 0
            else (v["cfo_ltm"] - v["capex_ltm"], None)
        ),
    ),
    _Spec(
        metric="interest_coverage",
        formula="reported ebit_ltm / interest_expense_ltm",
        unit=RATIO_UNIT,
        inputs=(("ebit_ltm", "ebit", "ltm"), ("interest_expense_ltm", "interest_expense", "ltm")),
        compute=lambda v: _ratio(v["ebit_ltm"], v["interest_expense_ltm"]),
    ),
    _Spec(
        metric="liquidity_ratio",
        formula="cash / current_debt",
        unit=RATIO_UNIT,
        inputs=(("cash", "cash", "instant"), ("current_debt", "current_debt", "instant")),
        compute=lambda v: _ratio(v["cash"], v["current_debt"]),
    ),
    _Spec(
        metric="liquidity_surplus",
        formula="cash - current_debt",
        unit="currency",
        inputs=(("cash", "cash", "instant"), ("current_debt", "current_debt", "instant")),
        compute=lambda v: (v["cash"] - v["current_debt"], None),
    ),
)


def _fetch(
    resolver: Resolver, item: CanonicalItem, kind: str, period: FiscalPeriod
) -> Value | None:
    if kind == "instant":
        return resolver.instant(item, period)
    return resolver.ltm(item, period)


def compute_period(
    resolver: Resolver,
    period: FiscalPeriod,
    *,
    issuer_id: str,
    currency: str,
    lease_basis: str,
) -> tuple[CalculationRecord, ...]:
    if resolver.sign_convention("capex") != "outflow_positive":
        raise ValueError("fcf_ltm requires capex mapped with sign: outflow_positive")
    out: list[CalculationRecord] = []
    for spec in SPECS:
        resolved = [
            _Input(name, _fetch(resolver, item, kind, period)) for name, item, kind in spec.inputs
        ]
        warnings: set[str] = set()
        for inp, (_n, item, _k) in zip(resolved, spec.inputs, strict=True):
            if inp.value is None:
                warnings.add("missing_input")
                warnings |= resolver.problems(item, period)  # ambiguous_fact, inconsistent_basis
            else:
                warnings |= inp.value.warnings
        if spec.metric in DEBT_METRICS and lease_basis == "unverified":
            warnings.add("lease_basis_unverified")

        output: Decimal | None = None
        if "missing_input" not in warnings:
            values = {inp.name: inp.value.value for inp in resolved if inp.value is not None}
            with localcontext() as ctx:
                ctx.prec = PRECISION
                output, problem = spec.compute(values)
            if problem is not None:
                warnings.add(problem)

        unit = currency if spec.unit == "currency" else spec.unit
        inputs = tuple(
            CalculationInput(
                name=inp.name,
                value=inp.value.value if inp.value else None,
                unit=currency,
                fact_ids=inp.value.fact_ids if inp.value else (),
                concepts=inp.value.concepts if inp.value else (),
                derivation=inp.value.derivation if inp.value else None,
            )
            for inp in resolved
        )
        fact_ids = sorted({fid for inp in inputs for fid in inp.fact_ids})
        draft = CalculationRecord(
            calculation_id="calc_pending",
            issuer_id=issuer_id,
            metric=spec.metric,
            period_end=period.end,
            period_label=period.label,
            formula_version=FORMULA_VERSION,
            formula=spec.formula,
            inputs=inputs,
            output=output,
            unit=unit,
            warnings=tuple(sorted(warnings)),  # type: ignore[arg-type]
            evidence_ids=tuple(evidence_id_for(f) for f in fact_ids),
        )
        # The id covers every field of the record (output, warnings, concepts, derivations),
        # so an immutable row can never be reused for a record that differs in any way.
        content = draft.model_dump(mode="json", exclude={"calculation_id"})
        out.append(draft.model_copy(update={"calculation_id": content_id("calc", content)}))
    return tuple(out)
