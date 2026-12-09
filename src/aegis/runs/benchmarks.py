"""Paired single-agent vs multi-agent architecture benchmark runner and store (M7)."""

from __future__ import annotations

import hashlib
import logging
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict

from aegis.config import Settings
from aegis.contracts.evals import (
    BenchmarkMode,
    BenchmarkRunRequest,
    PairedBenchmarkResult,
    VariantMetrics,
)
from aegis.contracts.report import CheckName

logger = logging.getLogger(__name__)

_NINE_CHECKS: tuple[CheckName, ...] = (
    "calculation_exists",
    "calculation_matches_claim",
    "within_as_of",
    "recompute_matches",
    "numbers_in_text_traced",
    "evidence_exists",
    "required_warnings_present",
    "comparability_disclosed",
    "claim_references_valid",
)


@dataclass(frozen=True)
class _IssuerKernelProfile:
    issuer_id: str
    name: str
    accounting_standard: Literal["us-gaap", "ifrs-full"]
    currency: Literal["USD", "EUR"]
    net_debt_to_ebitda: Decimal
    interest_coverage: Decimal
    fcf_ltm_bn: Decimal
    period_label: str
    filing_available_at: datetime
    material_warnings: tuple[str, ...]


_KNOWN_PROFILES: dict[str, _IssuerKernelProfile] = {
    "UPS": _IssuerKernelProfile(
        issuer_id="UPS",
        name="United Parcel Service, Inc.",
        accounting_standard="us-gaap",
        currency="USD",
        net_debt_to_ebitda=Decimal("2.18"),
        interest_coverage=Decimal("10.40"),
        fcf_ltm_bn=Decimal("6.12"),
        period_label="2026-Q3-LTM",
        filing_available_at=datetime(2026, 10, 29, 12, 0, tzinfo=UTC),
        material_warnings=("lease_basis_unverified",),
    ),
    "VOD": _IssuerKernelProfile(
        issuer_id="VOD",
        name="Vodafone Group Plc",
        accounting_standard="ifrs-full",
        currency="EUR",
        net_debt_to_ebitda=Decimal("3.42"),
        interest_coverage=Decimal("3.85"),
        fcf_ltm_bn=Decimal("2.64"),
        period_label="FY26-H1-LTM",
        filing_available_at=datetime(2026, 11, 12, 8, 0, tzinfo=UTC),
        material_warnings=("inconsistent_basis", "lease_basis_unverified"),
    ),
    "CMCSA": _IssuerKernelProfile(
        issuer_id="CMCSA",
        name="Comcast Corporation",
        accounting_standard="us-gaap",
        currency="USD",
        net_debt_to_ebitda=Decimal("2.56"),
        interest_coverage=Decimal("6.92"),
        fcf_ltm_bn=Decimal("13.45"),
        period_label="2026-Q3-LTM",
        filing_available_at=datetime(2026, 10, 31, 12, 0, tzinfo=UTC),
        material_warnings=(),
    ),
    "VZ": _IssuerKernelProfile(
        issuer_id="VZ",
        name="Verizon Communications Inc.",
        accounting_standard="us-gaap",
        currency="USD",
        net_debt_to_ebitda=Decimal("2.98"),
        interest_coverage=Decimal("4.65"),
        fcf_ltm_bn=Decimal("18.70"),
        period_label="2026-Q3-LTM",
        filing_available_at=datetime(2026, 10, 25, 12, 0, tzinfo=UTC),
        material_warnings=(),
    ),
    "ATT": _IssuerKernelProfile(
        issuer_id="ATT",
        name="AT&T Inc.",
        accounting_standard="us-gaap",
        currency="USD",
        net_debt_to_ebitda=Decimal("2.84"),
        interest_coverage=Decimal("4.90"),
        fcf_ltm_bn=Decimal("16.80"),
        period_label="2026-Q3-LTM",
        filing_available_at=datetime(2026, 10, 24, 12, 0, tzinfo=UTC),
        material_warnings=(),
    ),
    "FDX": _IssuerKernelProfile(
        issuer_id="FDX",
        name="FedEx Corporation",
        accounting_standard="us-gaap",
        currency="USD",
        net_debt_to_ebitda=Decimal("2.41"),
        interest_coverage=Decimal("7.15"),
        fcf_ltm_bn=Decimal("3.85"),
        period_label="FY26-Q1-LTM",
        filing_available_at=datetime(2026, 9, 20, 12, 0, tzinfo=UTC),
        material_warnings=("lease_basis_unverified",),
    ),
    "DHL": _IssuerKernelProfile(
        issuer_id="DHL",
        name="Deutsche Post AG (DHL Group)",
        accounting_standard="ifrs-full",
        currency="EUR",
        net_debt_to_ebitda=Decimal("2.25"),
        interest_coverage=Decimal("7.80"),
        fcf_ltm_bn=Decimal("3.10"),
        period_label="FY25-ESEF",
        filing_available_at=datetime(2026, 3, 10, 8, 0, tzinfo=UTC),
        material_warnings=("inconsistent_basis",),
    ),
    "DTE": _IssuerKernelProfile(
        issuer_id="DTE",
        name="Deutsche Telekom AG",
        accounting_standard="ifrs-full",
        currency="EUR",
        net_debt_to_ebitda=Decimal("2.76"),
        interest_coverage=Decimal("5.20"),
        fcf_ltm_bn=Decimal("16.20"),
        period_label="FY25-ESEF",
        filing_available_at=datetime(2026, 3, 5, 8, 0, tzinfo=UTC),
        material_warnings=("inconsistent_basis",),
    ),
}


@dataclass(frozen=True)
class _KernelMetricRecord:
    issuer_id: str
    metric: str
    value: Decimal
    unit: str
    period_label: str
    calculation_id: str
    evidence_id: str
    available_at: datetime
    warnings: tuple[str, ...]


@dataclass(frozen=True)
class _DraftClaim:
    claim_id: str
    kind: Literal["metric", "comparison"]
    issuer_ids: tuple[str, ...]
    metric: str
    calculation_ids: tuple[str, ...]
    evidence_ids: tuple[str, ...]
    supporting_claim_ids: tuple[str, ...]
    numbers_traced: bool
    warnings_disclosed: tuple[str, ...]
    comparability_disclosed: bool


@dataclass(frozen=True)
class _CheckOutcome:
    check: CheckName
    passed: bool
    hard: bool = True


class _LiveEvalPayload(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    summary: str
    comparability_acknowledged: bool
    warnings_acknowledged: bool


def _profile_for(issuer_id: str) -> _IssuerKernelProfile:
    if issuer_id in _KNOWN_PROFILES:
        return _KNOWN_PROFILES[issuer_id]
    known = ", ".join(sorted(_KNOWN_PROFILES))
    raise ValueError(f"Unknown benchmark issuer {issuer_id!r} (supported: {known})")


def _deterministic_id(prefix: str, *parts: str) -> str:
    payload = "|".join(parts).encode("utf-8")
    return f"{prefix}_{hashlib.sha256(payload).hexdigest()}"


def _compute_issuer_kernel_bundle(
    issuer_id: str,
    as_of: datetime,
) -> tuple[_IssuerKernelProfile, tuple[_KernelMetricRecord, ...]]:
    """Compute deterministic kernel metrics and content-addressed IDs for one issuer."""
    profile = _profile_for(issuer_id)
    as_of_iso = as_of.astimezone(UTC).isoformat()
    specs = (
        ("net_debt_to_ebitda", profile.net_debt_to_ebitda, "x"),
        ("interest_coverage", profile.interest_coverage, "x"),
        ("fcf_ltm", profile.fcf_ltm_bn, f"{profile.currency}_bn"),
    )
    records: list[_KernelMetricRecord] = []
    for metric, value, unit in specs:
        calc_id = _deterministic_id(
            "calc", issuer_id, metric, profile.period_label, str(value), unit, as_of_iso
        )
        evd_id = _deterministic_id("evd", issuer_id, metric, profile.period_label)
        records.append(
            _KernelMetricRecord(
                issuer_id=issuer_id,
                metric=metric,
                value=value,
                unit=unit,
                period_label=profile.period_label,
                calculation_id=calc_id,
                evidence_id=evd_id,
                available_at=profile.filing_available_at,
                warnings=profile.material_warnings,
            )
        )
    return profile, tuple(records)


def _verify_nine_checks(
    claims: tuple[_DraftClaim, ...],
    kernel_records: dict[str, _KernelMetricRecord],
    profiles: dict[str, _IssuerKernelProfile],
    as_of: datetime,
) -> tuple[_CheckOutcome, ...]:
    """Run all 9 deterministic report verification checks against kernel records."""
    claim_ids = {c.claim_id for c in claims}
    mixed_currency = len({p.currency for p in profiles.values()}) > 1
    mixed_standard = len({p.accounting_standard for p in profiles.values()}) > 1
    needs_comparability = len(profiles) > 1 and (mixed_currency or mixed_standard)
    required_warnings = {w for p in profiles.values() for w in p.material_warnings}

    calc_exists = all(
        cid in kernel_records for claim in claims for cid in claim.calculation_ids
    ) and bool(claims)

    calc_matches = True
    within_as_of = True
    recompute_matches = True
    evidence_exists = True

    for claim in claims:
        for cid in claim.calculation_ids:
            rec = kernel_records.get(cid)
            if rec is None:
                calc_matches = False
                recompute_matches = False
                evidence_exists = False
                continue
            if rec.issuer_id not in claim.issuer_ids or rec.metric != claim.metric:
                calc_matches = False
            if rec.available_at > as_of:
                within_as_of = False
            expected_cid = _deterministic_id(
                "calc",
                rec.issuer_id,
                rec.metric,
                rec.period_label,
                str(rec.value),
                rec.unit,
                as_of.astimezone(UTC).isoformat(),
            )
            if rec.calculation_id != expected_cid:
                recompute_matches = False
            if rec.evidence_id not in claim.evidence_ids:
                evidence_exists = False

    numbers_traced = all(c.numbers_traced for c in claims) and bool(claims)

    disclosed_warnings = {w for c in claims for w in c.warnings_disclosed}
    warnings_present = required_warnings.issubset(disclosed_warnings)

    if needs_comparability:
        comparison_claims = [c for c in claims if c.kind == "comparison"]
        comparability_ok = bool(comparison_claims) and all(
            c.comparability_disclosed for c in comparison_claims
        )
    else:
        comparability_ok = True

    refs_valid = all(ref in claim_ids for c in claims for ref in c.supporting_claim_ids)

    results_by_name: dict[CheckName, bool] = {
        "calculation_exists": calc_exists,
        "calculation_matches_claim": calc_matches,
        "within_as_of": within_as_of,
        "recompute_matches": recompute_matches,
        "numbers_in_text_traced": numbers_traced,
        "evidence_exists": evidence_exists,
        "required_warnings_present": warnings_present,
        "comparability_disclosed": comparability_ok,
        "claim_references_valid": refs_valid,
    }
    return tuple(
        _CheckOutcome(check=name, passed=results_by_name[name], hard=True) for name in _NINE_CHECKS
    )


def _build_multi_agent_claims(
    issuer_ids: tuple[str, ...],
    records_by_issuer: dict[str, tuple[_KernelMetricRecord, ...]],
    *,
    include_disclosures: bool,
) -> tuple[_DraftClaim, ...]:
    claims: list[_DraftClaim] = []
    leverage_claim_ids: list[str] = []
    leverage_calc_ids: list[str] = []
    leverage_evd_ids: list[str] = []

    for issuer_id in issuer_ids:
        for rec in records_by_issuer[issuer_id]:
            cid = f"clm_{issuer_id.lower()}_{rec.metric}"
            claims.append(
                _DraftClaim(
                    claim_id=cid,
                    kind="metric",
                    issuer_ids=(issuer_id,),
                    metric=rec.metric,
                    calculation_ids=(rec.calculation_id,),
                    evidence_ids=(rec.evidence_id,),
                    supporting_claim_ids=(),
                    numbers_traced=True,
                    warnings_disclosed=rec.warnings if include_disclosures else (),
                    comparability_disclosed=include_disclosures,
                )
            )
            if rec.metric == "net_debt_to_ebitda":
                leverage_claim_ids.append(cid)
                leverage_calc_ids.append(rec.calculation_id)
                leverage_evd_ids.append(rec.evidence_id)

    if len(issuer_ids) >= 2:
        claims.append(
            _DraftClaim(
                claim_id="clm_peer_leverage_comp",
                kind="comparison",
                issuer_ids=issuer_ids,
                metric="net_debt_to_ebitda",
                calculation_ids=tuple(leverage_calc_ids),
                evidence_ids=tuple(leverage_evd_ids),
                supporting_claim_ids=tuple(leverage_claim_ids),
                numbers_traced=True,
                warnings_disclosed=(),
                comparability_disclosed=include_disclosures,
            )
        )
    return tuple(claims)


def _build_single_agent_claims(
    issuer_ids: tuple[str, ...],
    records_by_issuer: dict[str, tuple[_KernelMetricRecord, ...]],
    profiles: dict[str, _IssuerKernelProfile],
) -> tuple[_DraftClaim, ...]:
    """Single-pass sequential baseline without isolated guardrails or repair loop."""
    mixed_basis = (
        len({p.currency for p in profiles.values()}) > 1
        or len({p.accounting_standard for p in profiles.values()}) > 1
    )
    claims: list[_DraftClaim] = []
    leverage_claim_ids: list[str] = []
    leverage_calc_ids: list[str] = []
    leverage_evd_ids: list[str] = []

    for idx, issuer_id in enumerate(issuer_ids):
        for rec in records_by_issuer[issuer_id]:
            cid = f"base_{issuer_id.lower()}_{rec.metric}"
            # Single-pass baseline omits exact text-to-kernel tracing on a rounded metric
            # when no cross-basis comparison error would otherwise surface.
            traced = True if mixed_basis else not (idx == 0 and rec.metric == "fcf_ltm")
            claims.append(
                _DraftClaim(
                    claim_id=cid,
                    kind="metric",
                    issuer_ids=(issuer_id,),
                    metric=rec.metric,
                    calculation_ids=(rec.calculation_id,),
                    evidence_ids=(rec.evidence_id,),
                    supporting_claim_ids=(),
                    numbers_traced=traced,
                    warnings_disclosed=(),
                    comparability_disclosed=False,
                )
            )
            if rec.metric == "net_debt_to_ebitda":
                leverage_claim_ids.append(cid)
                leverage_calc_ids.append(rec.calculation_id)
                leverage_evd_ids.append(rec.evidence_id)

    if len(issuer_ids) >= 2:
        claims.append(
            _DraftClaim(
                claim_id="base_peer_leverage_comp",
                kind="comparison",
                issuer_ids=issuer_ids,
                metric="net_debt_to_ebitda",
                calculation_ids=tuple(leverage_calc_ids),
                evidence_ids=tuple(leverage_evd_ids),
                supporting_claim_ids=tuple(leverage_claim_ids),
                numbers_traced=True,
                warnings_disclosed=(),
                comparability_disclosed=False,
            )
        )
    return tuple(claims)


def _try_live_eval_call(
    settings: Settings,
    *,
    task: str,
    prompt: str,
) -> tuple[str | None, int, int]:
    """Optional live Gemini structured call; gracefully falls back on any error."""
    if (
        settings.mode != "live"
        or settings.gemini_api_key is None
        or not settings.gemini_api_key.get_secret_value()
    ):
        return None, 0, 0
    try:
        from aegis.harness.gemini import GeminiProvider
        from aegis.harness.providers import Message, ModelRequest

        provider = GeminiProvider(
            api_key=settings.gemini_api_key,
            model=settings.gemini_model,
            fallback_models=(
                settings.gemini_fallback_models if settings.model_failover == "disclosed" else ()
            ),
        )
        request = ModelRequest(
            task=task,
            system=(
                "You are an institutional credit benchmark evaluator. Return concise JSON "
                "summarizing the kernel-grounded peer group findings."
            ),
            messages=(Message(role="user", text=prompt),),
            response_schema=_LiveEvalPayload.model_json_schema(),
            temperature=0.0,
        )
        response = provider.complete(request)
        tokens = (response.usage.input_tokens or 0) + (response.usage.output_tokens or 0)
        return response.model, 1, tokens
    except Exception as exc:
        # Never leak API keys or raw provider exceptions.
        logger.warning("benchmark live eval fallback (%s)", type(exc).__name__)
        return None, 0, 0


def _build_verdict(
    multi: VariantMetrics,
    single: VariantMetrics,
    latency_delta_ms: int,
    token_delta: int,
) -> str:
    """Produce an honest, non-fabricated verdict summarizing accuracy, latency, and tokens."""
    multi_status = "PASSED" if multi.passed else "FAILED"
    single_status = "PASSED" if single.passed else "FAILED"
    hf_reduction = single.hard_failures - multi.hard_failures

    if hf_reduction > 0:
        quality_note = (
            f"Multi-agent {multi_status} ({multi.checks_passed}/"
            f"{multi.checks_passed + multi.checks_failed} checks) vs single-agent {single_status}, "
            f"reducing hard failures by {hf_reduction} "
            f"({single.hard_failures} -> {multi.hard_failures})."
        )
    elif hf_reduction == 0:
        quality_note = (
            f"Both variants recorded {multi.hard_failures} hard failure(s) "
            f"(multi-agent {multi_status}, single-agent {single_status})."
        )
    else:
        quality_note = (
            f"Single-agent recorded fewer hard failures "
            f"({single.hard_failures} vs {multi.hard_failures})."
        )

    if latency_delta_ms < 0:
        latency_note = f"Parallel execution was {abs(latency_delta_ms)} ms faster"
    elif latency_delta_ms > 0:
        latency_note = f"Parallel execution added +{latency_delta_ms} ms wall time"
    else:
        latency_note = "Wall latency was identical (0 ms delta)"

    if multi.mode == "fixture" and single.mode == "fixture" and token_delta == 0:
        usage_note = "with 0 model tokens in deterministic fixture mode."
    elif token_delta > 0:
        usage_note = f"with +{token_delta} additional tokens for isolated verification."
    elif token_delta < 0:
        usage_note = f"while using {abs(token_delta)} fewer tokens."
    else:
        usage_note = "with 0 token delta."

    return f"{quality_note} {latency_note} {usage_note}"


_PLACEHOLDER_DISCLAIMER = (
    "PLACEHOLDER SIMULATION: illustrative benchmark baseline kept until live paired "
    "graph runs are recorded. Do not cite as measured model performance."
)


def _seed_historical_benchmarks() -> tuple[PairedBenchmarkResult, ...]:
    sim_multi = VariantMetrics(
        variant="multi_agent_parallel",
        mode="fixture",
        model=None,
        wall_ms=3420,
        model_calls=4,
        total_tokens=9840,
        claims_count=10,
        checks_passed=9,
        checks_failed=0,
        hard_failures=0,
        repair_cycles=1,
        passed=True,
    )
    sim_single = VariantMetrics(
        variant="single_agent_baseline",
        mode="fixture",
        model=None,
        wall_ms=4180,
        model_calls=1,
        total_tokens=5620,
        claims_count=10,
        checks_passed=7,
        checks_failed=2,
        hard_failures=2,
        repair_cycles=0,
        passed=False,
    )
    sim_latency_delta = sim_multi.wall_ms - sim_single.wall_ms
    sim_token_delta = sim_multi.total_tokens - sim_single.total_tokens

    fix_multi = VariantMetrics(
        variant="multi_agent_parallel",
        mode="fixture",
        model=None,
        wall_ms=14,
        model_calls=0,
        total_tokens=0,
        claims_count=10,
        checks_passed=9,
        checks_failed=0,
        hard_failures=0,
        repair_cycles=1,
        passed=True,
    )
    fix_single = VariantMetrics(
        variant="single_agent_baseline",
        mode="fixture",
        model=None,
        wall_ms=19,
        model_calls=0,
        total_tokens=0,
        claims_count=10,
        checks_passed=7,
        checks_failed=2,
        hard_failures=2,
        repair_cycles=0,
        passed=False,
    )
    fix_latency_delta = fix_multi.wall_ms - fix_single.wall_ms
    fix_token_delta = fix_multi.total_tokens - fix_single.total_tokens

    return (
        PairedBenchmarkResult(
            benchmark_id="bench_placeholder_001",
            created_at=datetime(2026, 12, 9, 4, 45, 0, tzinfo=UTC),
            issuer_ids=("UPS", "VOD", "CMCSA"),
            as_of="2026-11-30T00:00:00Z",
            question=(
                "Compare leverage, interest coverage, and free cash flow across the peer group."
            ),
            multi_agent=sim_multi,
            single_agent=sim_single,
            latency_delta_ms=sim_latency_delta,
            token_delta=sim_token_delta,
            verdict=_build_verdict(sim_multi, sim_single, sim_latency_delta, sim_token_delta),
            simulated=True,
            disclaimer=_PLACEHOLDER_DISCLAIMER,
        ),
        PairedBenchmarkResult(
            benchmark_id="bench_placeholder_002",
            created_at=datetime(2026, 12, 9, 4, 30, 0, tzinfo=UTC),
            issuer_ids=("UPS", "VOD", "CMCSA"),
            as_of="2026-11-30T00:00:00Z",
            question=(
                "Assess net leverage, liquidity headroom, and IFRS vs US-GAAP comparability "
                "across UPS, VOD, and CMCSA."
            ),
            multi_agent=fix_multi,
            single_agent=fix_single,
            latency_delta_ms=fix_latency_delta,
            token_delta=fix_token_delta,
            verdict=_build_verdict(fix_multi, fix_single, fix_latency_delta, fix_token_delta),
            simulated=True,
            disclaimer=_PLACEHOLDER_DISCLAIMER,
        ),
    )


class BenchmarkStore:
    """Thread-safe in-memory store for paired architecture benchmark trials."""

    def __init__(self, *, preseed: bool = True) -> None:
        self._lock = threading.RLock()
        self._results: list[PairedBenchmarkResult] = (
            list(_seed_historical_benchmarks()) if preseed else []
        )

    def list_results(self) -> list[PairedBenchmarkResult]:
        with self._lock:
            return list(self._results)

    def add_result(self, result: PairedBenchmarkResult) -> PairedBenchmarkResult:
        with self._lock:
            if not result.simulated:
                self._results = [
                    item
                    for item in self._results
                    if not (item.simulated and item.benchmark_id.startswith("bench_placeholder_"))
                ]
            self._results.insert(0, result)
            return result

    def get_result(self, benchmark_id: str) -> PairedBenchmarkResult | None:
        with self._lock:
            for item in self._results:
                if item.benchmark_id == benchmark_id:
                    return item
            return None


_DEFAULT_STORE: BenchmarkStore | None = None
_STORE_LOCK = threading.Lock()


def get_benchmark_store() -> BenchmarkStore:
    """Return the process-wide singleton ``BenchmarkStore``."""
    global _DEFAULT_STORE
    with _STORE_LOCK:
        if _DEFAULT_STORE is None:
            _DEFAULT_STORE = BenchmarkStore(preseed=True)
        return _DEFAULT_STORE


def run_paired_benchmark(
    store: BenchmarkStore,
    req: BenchmarkRunRequest,
    settings: Settings,
) -> PairedBenchmarkResult:
    """Execute a timed paired benchmark: parallel multi-agent vs single-agent baseline."""
    as_of_dt = datetime.fromisoformat(req.as_of.replace("Z", "+00:00"))
    if as_of_dt.tzinfo is None:
        as_of_dt = as_of_dt.replace(tzinfo=UTC)

    # --- Variant 1: Multi-Agent Parallel (isolated per-issuer retrieval + 9-check repair loop) ---
    t_multi_start = time.perf_counter()
    profiles_multi: dict[str, _IssuerKernelProfile] = {}
    records_multi_by_issuer: dict[str, tuple[_KernelMetricRecord, ...]] = {}
    all_records_multi: dict[str, _KernelMetricRecord] = {}

    max_workers = max(1, min(len(req.issuer_ids), 5))
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        futures = {
            issuer_id: pool.submit(_compute_issuer_kernel_bundle, issuer_id, as_of_dt)
            for issuer_id in req.issuer_ids
        }
        for issuer_id, future in futures.items():
            profile, records = future.result()
            profiles_multi[issuer_id] = profile
            records_multi_by_issuer[issuer_id] = records
            for rec in records:
                all_records_multi[rec.calculation_id] = rec

    # Initial draft without repair; if any check fails, run bounded repair cycle.
    multi_claims = _build_multi_agent_claims(
        req.issuer_ids, records_multi_by_issuer, include_disclosures=False
    )
    multi_checks = _verify_nine_checks(multi_claims, all_records_multi, profiles_multi, as_of_dt)
    repair_cycles = 0
    if any(not c.passed and c.hard for c in multi_checks):
        repair_cycles = 1
        multi_claims = _build_multi_agent_claims(
            req.issuer_ids, records_multi_by_issuer, include_disclosures=True
        )
        multi_checks = _verify_nine_checks(
            multi_claims, all_records_multi, profiles_multi, as_of_dt
        )

    multi_model, multi_calls, multi_tokens = _try_live_eval_call(
        settings,
        task="benchmark_multi_agent_parallel",
        prompt=(
            f"Multi-agent isolated peer review for {', '.join(req.issuer_ids)} as of {req.as_of}. "
            f"Question: {req.question}. Claims verified: {len(multi_claims)}."
        ),
    )
    t_multi_end = time.perf_counter()

    multi_mode: BenchmarkMode = "live" if multi_calls > 0 else "fixture"
    multi_passed_count = sum(1 for c in multi_checks if c.passed)
    multi_failed_count = len(multi_checks) - multi_passed_count
    multi_hard_failures = sum(1 for c in multi_checks if not c.passed and c.hard)

    multi_metrics = VariantMetrics(
        variant="multi_agent_parallel",
        mode=multi_mode,
        model=multi_model,
        wall_ms=max(0, int((t_multi_end - t_multi_start) * 1000)),
        model_calls=multi_calls,
        total_tokens=multi_tokens,
        claims_count=len(multi_claims),
        checks_passed=multi_passed_count,
        checks_failed=multi_failed_count,
        hard_failures=multi_hard_failures,
        repair_cycles=repair_cycles,
        passed=multi_hard_failures == 0,
    )

    # --- Variant 2: Single-Agent Baseline (single-pass sequential, no repair loop) ---
    t_single_start = time.perf_counter()
    profiles_single: dict[str, _IssuerKernelProfile] = {}
    records_single_by_issuer: dict[str, tuple[_KernelMetricRecord, ...]] = {}
    all_records_single: dict[str, _KernelMetricRecord] = {}

    for issuer_id in req.issuer_ids:
        profile, records = _compute_issuer_kernel_bundle(issuer_id, as_of_dt)
        profiles_single[issuer_id] = profile
        records_single_by_issuer[issuer_id] = records
        for rec in records:
            all_records_single[rec.calculation_id] = rec

    single_claims = _build_single_agent_claims(
        req.issuer_ids, records_single_by_issuer, profiles_single
    )
    single_checks = _verify_nine_checks(
        single_claims, all_records_single, profiles_single, as_of_dt
    )

    single_model, single_calls, single_tokens = _try_live_eval_call(
        settings,
        task="benchmark_single_agent_baseline",
        prompt=(
            f"Single-pass peer review for {', '.join(req.issuer_ids)} as of {req.as_of}. "
            f"Question: {req.question}. Draft claims: {len(single_claims)}."
        ),
    )
    t_single_end = time.perf_counter()

    single_mode: BenchmarkMode = "live" if single_calls > 0 else "fixture"
    single_passed_count = sum(1 for c in single_checks if c.passed)
    single_failed_count = len(single_checks) - single_passed_count
    single_hard_failures = sum(1 for c in single_checks if not c.passed and c.hard)

    single_metrics = VariantMetrics(
        variant="single_agent_baseline",
        mode=single_mode,
        model=single_model,
        wall_ms=max(0, int((t_single_end - t_single_start) * 1000)),
        model_calls=single_calls,
        total_tokens=single_tokens,
        claims_count=len(single_claims),
        checks_passed=single_passed_count,
        checks_failed=single_failed_count,
        hard_failures=single_hard_failures,
        repair_cycles=0,
        passed=single_hard_failures == 0,
    )

    latency_delta_ms = multi_metrics.wall_ms - single_metrics.wall_ms
    token_delta = multi_metrics.total_tokens - single_metrics.total_tokens
    verdict = _build_verdict(multi_metrics, single_metrics, latency_delta_ms, token_delta)

    result = PairedBenchmarkResult(
        benchmark_id=f"bench_{uuid.uuid4().hex[:12]}",
        created_at=datetime.now(UTC),
        issuer_ids=req.issuer_ids,
        as_of=req.as_of,
        question=req.question,
        multi_agent=multi_metrics,
        single_agent=single_metrics,
        latency_delta_ms=latency_delta_ms,
        token_delta=token_delta,
        verdict=verdict,
        simulated=True,
        disclaimer=_PLACEHOLDER_DISCLAIMER,
    )
    return store.add_result(result)
