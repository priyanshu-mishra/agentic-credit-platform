from __future__ import annotations

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from aegis.data.loader import load_issuer
from aegis.data.repository import Repository
from tests.integration.conftest import TEST_DB, make_issuer, make_store
from tests.integration.test_repository import make_calculation

pytestmark = [
    pytest.mark.db,
    pytest.mark.skipif(not TEST_DB, reason="AEGIS_TEST_DATABASE_URL not set"),
]


@pytest.mark.parametrize(
    "statement",
    [
        "UPDATE financial_fact SET unit = 'EUR'",
        "DELETE FROM financial_fact",
        "UPDATE source_artifact SET uri = uri",
        "DELETE FROM source_artifact",
        "UPDATE filing SET form = '10-K'",
        "DELETE FROM filing",
        "UPDATE evidence SET locator = '/x'",
        "DELETE FROM evidence",
        "UPDATE calculation SET unit = 'EUR'",
        "DELETE FROM calculation",
    ],
)
def test_mutation_is_forbidden(repo: Repository, statement: str) -> None:
    load_issuer(repo, make_store(), make_issuer())
    repo.insert_calculations([make_calculation()])
    with pytest.raises(DBAPIError, match="immutable"), repo.engine.begin() as conn:
        conn.execute(text(statement))
    with repo.engine.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM financial_fact")).scalar_one() == 3


def test_issuer_config_remains_updatable(repo: Repository) -> None:
    repo.upsert_issuers([make_issuer()])
    renamed = make_issuer().model_copy(update={"name": "Renamed Inc"})
    repo.upsert_issuers([renamed])
    got = repo.get_issuer("TST")
    assert got is not None and got.name == "Renamed Inc"
