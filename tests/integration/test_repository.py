from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest

from aegis.contracts.evidence import filing_index_url
from aegis.contracts.ids import content_id
from aegis.contracts.metrics import CalculationInput, CalculationRecord
from aegis.data.loader import load_issuer
from aegis.data.repository import Repository
from tests.integration.conftest import ACC_Q2, TEST_DB, make_issuer, make_store

pytestmark = [
    pytest.mark.db,
    pytest.mark.skipif(not TEST_DB, reason="AEGIS_TEST_DATABASE_URL not set"),
]


def make_calculation(output: Decimal | None = None) -> CalculationRecord:
    return CalculationRecord(
        calculation_id=content_id("calc", {"k": "v"}),
        issuer_id="TST",
        metric="gross_leverage",
        period_end=date(2026, 6, 30),
        period_label="Q2 2026",
        formula_version="credit-metrics/1",
        formula="total_debt / ebitda",
        inputs=(
            CalculationInput(
                name="total_debt",
                value=Decimal("123456789012345.678901"),
                unit="USD",
                fact_ids=("fct_a",),
                concepts=("LongTermDebt",),
            ),
            CalculationInput(
                name="ebitda_ltm",
                value=None,
                unit="USD",
                fact_ids=(),
                concepts=(),
                derivation="missing",
            ),
        ),
        output=output,
        unit="x",
        warnings=("missing_input",),
        evidence_ids=("evd_a",),
    )


def test_calculation_round_trip_with_null_output(repo: Repository) -> None:
    repo.upsert_issuers([make_issuer()])
    calc = make_calculation()
    assert repo.insert_calculations([calc]) == 1
    assert repo.insert_calculations([calc]) == 0
    got = repo.get_calculation(calc.calculation_id)
    assert got == calc
    assert got is not None and got.output is None
    assert got.inputs[0].value == Decimal("123456789012345.678901")
    assert repo.get_calculation("calc_missing") is None


def test_calculation_decimal_output_exact(repo: Repository) -> None:
    repo.upsert_issuers([make_issuer()])
    calc = make_calculation(Decimal("2.123456789012345678"))
    repo.insert_calculations([calc])
    got = repo.get_calculation(calc.calculation_id)
    assert got is not None and got.output == Decimal("2.123456789012345678")


def test_get_evidence_joined_detail(repo: Repository) -> None:
    load_issuer(repo, make_store(), make_issuer())
    fact = next(f for f in repo.facts_for_issuer("TST") if f.accession == ACC_Q2)
    evidence_id = content_id("evd", {"fact_id": fact.fact_id})
    detail = repo.get_evidence(evidence_id)
    assert detail is not None
    assert detail.fact == fact
    assert detail.evidence.fact_id == fact.fact_id
    assert detail.filing.accession == ACC_Q2
    assert detail.filing.accepted_at == fact.available_at
    assert detail.artifact.sha256 == fact.artifact_sha256
    assert detail.filing_index_url == filing_index_url("0000000001", ACC_Q2)
    assert detail.filing_index_url == (
        "https://www.sec.gov/Archives/edgar/data/1/000000000126000002/"
    )
    assert repo.get_evidence("evd_missing") is None


def test_empty_batches_are_noops(repo: Repository) -> None:
    assert repo.insert_artifacts([]) == 0
    assert repo.insert_filings([]) == 0
    assert repo.insert_facts([]) == 0
    assert repo.insert_evidence([]) == 0
    assert repo.insert_calculations([]) == 0
    assert repo.upsert_issuers([]) == 0
