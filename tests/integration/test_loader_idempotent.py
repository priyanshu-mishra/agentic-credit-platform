from __future__ import annotations

from decimal import Decimal

import pytest
from sqlalchemy import text

from aegis.data.loader import LoaderError, load_issuer
from aegis.data.repository import Repository
from tests.integration.conftest import (
    ACC_Q1,
    ACC_Q2,
    TEST_DB,
    companyfacts_bytes,
    make_issuer,
    make_store,
    submissions_bytes,
)

pytestmark = [
    pytest.mark.db,
    pytest.mark.skipif(not TEST_DB, reason="AEGIS_TEST_DATABASE_URL not set"),
]

TABLES = ("issuer", "source_artifact", "filing", "financial_fact", "evidence")


def _counts(repo: Repository) -> dict[str, int]:
    out: dict[str, int] = {}
    with repo.engine.connect() as conn:
        for table in TABLES:
            query = text(f"SELECT count(*) FROM {table}")  # noqa: S608
            out[table] = conn.execute(query).scalar_one()
    return out


def test_load_twice_is_idempotent(repo: Repository) -> None:
    issuer, store = make_issuer(), make_store()
    first = load_issuer(repo, store, issuer)
    assert (first.artifacts_inserted, first.filings_inserted) == (2, 2)
    assert first.facts_inserted == first.facts_parsed == 3
    assert first.evidence_inserted == 3
    before = _counts(repo)

    second = load_issuer(repo, store, issuer)
    assert second.artifacts_inserted == 0
    assert second.filings_inserted == 0
    assert second.facts_inserted == 0
    assert second.evidence_inserted == 0
    assert second.facts_parsed == 3
    assert _counts(repo) == before


def test_decimal_round_trips_exactly(repo: Repository) -> None:
    load_issuer(repo, make_store(), make_issuer())
    facts = {f.concept + str(f.period_end): f for f in repo.facts_for_issuer("TST")}
    big = facts["LongTermDebt2026-06-30"]
    assert big.value == Decimal("123456789012345.678901")
    assert big.available_at.utcoffset() is not None
    assert facts["Revenues2026-03-31"].value == Decimal("5.5")
    assert facts["Revenues2026-03-31"].period_start is not None


def test_issuer_round_trip_and_artifacts(repo: Repository) -> None:
    load_issuer(repo, make_store(), make_issuer())
    assert repo.get_issuer("TST") == make_issuer()
    assert repo.get_issuer("NOPE") is None
    assert [i.issuer_id for i in repo.list_issuers()] == ["TST"]
    assert {a.kind for a in repo.artifacts_for_issuer("TST")} == {
        "sec_submissions",
        "sec_companyfacts",
    }


def test_conflicting_accepted_at_fails_closed(repo: Repository) -> None:
    other = submissions_bytes({ACC_Q1: "2026-05-02T00:00:00.000Z"})
    store = make_store(extra_submissions=other)
    with pytest.raises(LoaderError, match="conflicting accepted_at"):
        load_issuer(repo, store, make_issuer())
    assert _counts(repo)["financial_fact"] == 0


def test_unknown_accession_is_rejected_not_loaded(repo: Repository) -> None:
    store = make_store(companyfacts=companyfacts_bytes(extra_unknown_accession=True))
    report = load_issuer(repo, store, make_issuer())
    assert report.rejected["acceptance_unknown"] == 1
    assert report.facts_inserted == 3
    assert {f.accession for f in repo.facts_for_issuer("TST")} <= {ACC_Q1, ACC_Q2}
