"""``aegis`` command-line entry point: ingest, load, metrics, explain, coverage, worker.

Only ``ingest sec`` touches the network (SEC, allowlisted). ``ingest esef`` reads an
owner-supplied ESEF package (Arelle may resolve taxonomies). The others read the local raw
stores and database. Output is plain text; decimals are printed unrounded.
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from datetime import UTC, datetime

from aegis.config import Settings

USAGE = "usage: aegis {ingest {sec,esef},load,metrics,explain,coverage,worker} ..."


def _parse_as_of(raw: str) -> datetime:
    value = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    if value.tzinfo is None:
        raise ValueError("--as-of must include a timezone, e.g. 2026-11-30T00:00:00Z")
    if value > datetime.now(UTC):
        raise ValueError("--as-of cannot be in the future")
    return value


def metrics_main(argv: Sequence[str]) -> int:
    from aegis.analytics.pipeline import compute_issuer_metrics
    from aegis.data.mapping import load_mapping
    from aegis.data.repository import create_repository

    parser = argparse.ArgumentParser(prog="aegis metrics")
    parser.add_argument("--issuer", required=True)
    parser.add_argument("--as-of", required=True, help="ISO-8601 with timezone")
    parser.add_argument("--save", action="store_true", help="persist calculations + snapshot")
    args = parser.parse_args(list(argv))
    try:
        as_of = _parse_as_of(args.as_of)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2

    repo = create_repository(Settings(_env_file=".env"))
    try:
        issuer = repo.get_issuer(args.issuer)
        if issuer is None:
            print(f"unknown issuer {args.issuer} (run `aegis load` first?)", file=sys.stderr)
            return 2
        result = compute_issuer_metrics(
            issuer,
            repo.facts_for_issuer(issuer.issuer_id),
            repo.artifacts_for_issuer(issuer.issuer_id),
            as_of,
            load_mapping(issuer),
        )
        if args.save:
            repo.insert_snapshot(result.snapshot)
            repo.insert_calculations(result.calculations)
    finally:
        repo.dispose()

    m = result.metrics
    print(f"{m.issuer_id} as of {m.as_of.isoformat()}  currency={m.currency}")
    print(f"lease_basis={m.lease_basis} formula={m.formula_version} snapshot={m.snapshot_id}")
    if not m.periods:
        print("no periods with data available at this cutoff")
    for period in m.periods:
        print(f"\n{period.period_label} (period end {period.period_end})")
        for name, value in period.metrics.items():
            shown = "null" if value.value is None else f"{value.value:.4f}"
            warn = f"  [{', '.join(value.warnings)}]" if value.warnings else ""
            print(f"  {name:<18} {shown:>22} {value.unit:<4} {value.calculation_id}{warn}")
    print("\ncoverage:")
    for note in m.coverage.notes:
        print(f"  - {note}")
    if m.coverage.rejection_reasons:
        print(f"  - rejected: {m.coverage.rejection_reasons}")
    return 0


def explain_main(argv: Sequence[str]) -> int:
    from aegis.data.repository import create_repository

    parser = argparse.ArgumentParser(prog="aegis explain")
    parser.add_argument("calculation_id")
    args = parser.parse_args(list(argv))
    repo = create_repository(Settings(_env_file=".env"))
    try:
        calc = repo.get_calculation(args.calculation_id)
        if calc is None:
            print("calculation not found (run `aegis metrics --save` first)", file=sys.stderr)
            return 2
        print(f"{calc.metric} {calc.period_label} = {calc.output} {calc.unit}")
        print(f"formula: {calc.formula}  ({calc.formula_version})")
        if calc.warnings:
            print(f"warnings: {', '.join(calc.warnings)}")
        for inp in calc.inputs:
            print(f"  {inp.name} = {inp.value} {inp.unit}  concepts={list(inp.concepts)}")
            if inp.derivation:
                print(f"      derivation: {inp.derivation}")
        for evidence_id in calc.evidence_ids:
            detail = repo.get_evidence(evidence_id)
            if detail is None:
                print(f"  evidence {evidence_id}: MISSING")
                continue
            f = detail.fact
            print(
                f"  evidence {evidence_id[:20]}…  {f.concept} {f.period_start}..{f.period_end}"
                f" = {f.value} {f.unit}  {f.form} {f.accession}"
                f" accepted {f.available_at.isoformat()}"
            )
            print(f"      artifact sha256 {detail.artifact.sha256}  locator {f.locator}")
            print(f"      {detail.source_url}")
    finally:
        repo.dispose()
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if not args or args[0] in {"-h", "--help"}:
        print(USAGE)
        return 0 if args else 2
    command, rest = args[0], args[1:]
    if command == "ingest" and rest[:1] == ["esef"]:
        from aegis.data.esef_ingest import esef_ingest_main

        return esef_ingest_main(rest[1:])
    if command == "ingest":
        from aegis.data.ingest import ingest_main

        return ingest_main(rest)
    if command == "load":
        from aegis.data.loader import load_main

        return load_main(rest)
    if command == "metrics":
        return metrics_main(rest)
    if command == "explain":
        return explain_main(rest)
    if command == "coverage":
        from aegis.analytics.coverage import coverage_main

        return coverage_main(rest)
    if command == "worker":
        from aegis.runs.worker import worker_main

        return worker_main(rest)
    print(USAGE, file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
