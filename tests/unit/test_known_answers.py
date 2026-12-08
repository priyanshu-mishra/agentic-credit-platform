"""Known-answer tests: committed raw SEC artifacts -> full pipeline -> values read by hand
from the filed statements (tests/fixtures/known_answers/*.yaml). Offline; no database."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal, localcontext
from pathlib import Path
from typing import Any

import pytest
import yaml

from aegis.analytics.pipeline import MetricsComputation, compute_issuer_metrics
from aegis.contracts.financial import FactRecord, FilingRecord
from aegis.data.mapping import get_issuer, load_mapping
from aegis.data.normalize import parse_companyfacts, parse_submissions
from aegis.data.raw_store import RawStore

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "known_answers"
MILLION = Decimal(1_000_000)
STORE = RawStore()


def _fixture(issuer_id: str) -> dict[str, Any]:
    data: dict[str, Any] = yaml.safe_load((FIXTURES / f"{issuer_id}.yaml").read_text())
    return data


def _compute(issuer_id: str, as_of: str) -> MetricsComputation:
    issuer = get_issuer(issuer_id)
    records = [r for r in STORE.records() if r.issuer_id == issuer_id]
    if not records:
        pytest.skip(f"no raw artifacts for {issuer_id}; run `aegis ingest sec`")
    filings: dict[str, FilingRecord] = {}
    for rec in (r for r in records if r.kind == "sec_submissions"):
        for filing in parse_submissions(STORE.read(rec.sha256), issuer, rec.sha256):
            filings.setdefault(filing.accession, filing)
    facts: list[FactRecord] = []
    for rec in (r for r in records if r.kind == "sec_companyfacts"):
        facts.extend(parse_companyfacts(STORE.read(rec.sha256), issuer, rec.sha256, filings).facts)
    cutoff = datetime.fromisoformat(as_of.replace("Z", "+00:00"))
    return compute_issuer_metrics(issuer, facts, records, cutoff, load_mapping(issuer))


def _expected(spec: int | list[int]) -> Decimal:
    if isinstance(spec, list):
        with localcontext() as ctx:
            ctx.prec = 34
            return Decimal(spec[0]) / Decimal(spec[1])
    return Decimal(spec) * MILLION


def test_raw_artifacts_match_manifest_hashes() -> None:
    if not STORE.records():
        pytest.skip("no raw artifacts")
    STORE.verify_all()


@pytest.mark.parametrize("issuer_id", ["UPS", "VOD"])
def test_known_answers(issuer_id: str) -> None:
    fx = _fixture(issuer_id)
    result = _compute(issuer_id, fx["as_of"])
    for period in fx["periods"]:
        got = next(
            (p for p in result.metrics.periods if p.period_end.isoformat() == period["period_end"]),
            None,
        )
        assert got is not None, f"{period['label']} missing"
        assert got.period_label == period["label"]
        for metric, spec in period["expected"].items():
            value = got.metrics[metric].value
            assert value == _expected(spec), f"{period['label']} {metric}: {value}"
        calcs = {
            c.metric: c
            for c in result.calculations
            if c.period_end.isoformat() == period["period_end"]
        }
        seen = {i.name: i.value for c in calcs.values() for i in c.inputs}
        for name, millions in period["expected_inputs"].items():
            assert seen[name] == Decimal(millions) * MILLION, f"{period['label']} {name}"
