from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient
from pydantic import SecretStr

from aegis.analytics.pipeline import MetricsComputation
from aegis.api.app import create_app
from aegis.config import Settings
from aegis.contracts.evidence import EvidenceDetail
from aegis.contracts.financial import (
    ArtifactRecord,
    EvidenceRecord,
    FactRecord,
    FilingRecord,
    IssuerConfig,
    SnapshotRecord,
)
from aegis.contracts.metrics import (
    CalculationInput,
    CalculationRecord,
    Coverage,
    IssuerMetrics,
    MetricValue,
    PeriodMetrics,
)
from aegis.data.mapping import StandardMapping

SHA = "a" * 64
CALC_ID = "calc_" + "1" * 64
EVD_ID = "evd_" + "2" * 64
AS_OF = "2026-11-30T00:00:00Z"
WHEN = datetime(2026, 11, 4, 12, 0, tzinfo=UTC)
ERROR_KEYS = {"code", "message", "retryable", "request_id"}

ISSUER = IssuerConfig(
    issuer_id="UPS",
    name="United Parcel Service",
    cik="0001090727",
    country="US",
    accounting_standard="us-gaap",
    reporting_currency="USD",
    fiscal_year_end="12-31",
    frequency="quarterly",
    allowed_forms=("10-K", "10-Q"),
)

CALC = CalculationRecord(
    calculation_id=CALC_ID,
    issuer_id="UPS",
    metric="gross_leverage",
    period_end=date(2026, 9, 30),
    period_label="Q3 2026",
    formula_version="credit-metrics/1",
    formula="total_debt / ebitda_ltm",
    inputs=(
        CalculationInput(
            name="total_debt",
            value=Decimal("100.5"),
            unit="USD",
            fact_ids=("f1",),
            concepts=("LongTermDebt",),
        ),
    ),
    output=Decimal("3.1416"),
    unit="x",
    warnings=(),
    evidence_ids=(EVD_ID,),
)

METRICS = IssuerMetrics(
    issuer_id="UPS",
    as_of=datetime(2026, 11, 30, tzinfo=UTC),
    currency="USD",
    frequency="quarterly",
    lease_basis="finance_leases_only",
    formula_version="credit-metrics/1",
    periods=(
        PeriodMetrics(
            period_end=date(2026, 9, 30),
            period_label="Q3 2026",
            metrics={
                "gross_leverage": MetricValue(
                    value=Decimal("3.1416"), unit="x", calculation_id=CALC_ID, warnings=()
                ),
                "net_leverage": MetricValue(
                    value=None,
                    unit="x",
                    calculation_id=CALC_ID,
                    warnings=("missing_input",),
                ),
            },
        ),
    ),
    snapshot_id="snp_" + "3" * 64,
    coverage=Coverage(
        artifacts=(SHA,),
        latest_filing_accepted_at=WHEN,
        facts_considered=10,
        facts_rejected=1,
        rejection_reasons={"no_acceptance_time": 1},
        notes=(),
    ),
)

SNAPSHOT = SnapshotRecord(
    snapshot_id="snp_" + "3" * 64,
    issuer_id="UPS",
    cutoff=datetime(2026, 11, 30, tzinfo=UTC),
    manifest_hash="m" * 8,
    artifact_sha256s=(SHA,),
    normalizer_version="norm/1",
)

FACT = FactRecord(
    fact_id="f1",
    issuer_id="UPS",
    taxonomy="us-gaap",
    concept="LongTermDebt",
    unit="USD",
    period_start=None,
    period_end=date(2026, 9, 30),
    value=Decimal("100.5"),
    accession="0001090727-26-000010",
    form="10-Q",
    available_at=WHEN,
    artifact_sha256=SHA,
    locator="/facts/us-gaap/LongTermDebt",
)

ARTIFACT = ArtifactRecord(
    sha256=SHA,
    uri="https://data.sec.gov/api/xbrl/companyfacts/CIK0001090727.json",
    issuer_id="UPS",
    kind="sec_companyfacts",
    fetched_at=WHEN,
    media_type="application/json",
    byte_size=10,
    storage_key="data/raw/sec/x.json.gz",
    license_note="SEC public data",
)

DETAIL = EvidenceDetail(
    evidence=EvidenceRecord(
        evidence_id=EVD_ID,
        fact_id="f1",
        artifact_sha256=SHA,
        locator=FACT.locator,
        accession=FACT.accession,
        available_at=WHEN,
    ),
    fact=FACT,
    filing=FilingRecord(
        accession=FACT.accession,
        issuer_id="UPS",
        form="10-Q",
        accepted_at=WHEN,
        filed_date=date(2026, 11, 4),
        artifact_sha256=SHA,
    ),
    artifact=ARTIFACT,
    filing_index_url="https://www.sec.gov/Archives/edgar/data/1090727/000109072726000010/",
)


class FakeRepo:
    def __init__(self) -> None:
        self.calculations: list[CalculationRecord] = []
        self.snapshots: list[SnapshotRecord] = []
        self.facts: tuple[FactRecord, ...] = (FACT,)
        self.fact_calls: list[str] = []

    def list_issuers(self) -> tuple[IssuerConfig, ...]:
        return (ISSUER,)

    def get_issuer(self, issuer_id: str) -> IssuerConfig | None:
        return ISSUER if issuer_id == "UPS" else None

    def facts_for_issuer(self, issuer_id: str) -> tuple[FactRecord, ...]:
        self.fact_calls.append(issuer_id)
        return self.facts

    def artifacts_for_issuer(self, issuer_id: str) -> tuple[ArtifactRecord, ...]:
        return (ARTIFACT,)

    def insert_calculations(self, records: Sequence[CalculationRecord]) -> int:
        self.calculations.extend(records)
        return len(records)

    def insert_snapshot(self, record: SnapshotRecord) -> int:
        self.snapshots.append(record)
        return 1

    def get_calculation(self, calculation_id: str) -> CalculationRecord | None:
        return CALC if calculation_id == CALC_ID else None

    def get_evidence(self, evidence_id: str) -> EvidenceDetail | None:
        return DETAIL if evidence_id == EVD_ID else None


class FakeCompute:
    def __init__(self) -> None:
        self.calls: list[tuple[int, datetime]] = []

    def __call__(
        self,
        issuer: IssuerConfig,
        facts: Sequence[FactRecord],
        artifacts: Sequence[ArtifactRecord],
        as_of: datetime,
        mapping: StandardMapping,
    ) -> MetricsComputation:
        self.calls.append((len(facts), as_of))
        return MetricsComputation(metrics=METRICS, calculations=(CALC,), snapshot=SNAPSHOT)


def _setup() -> tuple[TestClient, FakeRepo, FakeCompute]:
    settings = Settings(database_url=SecretStr("postgresql+psycopg://u:p@127.0.0.1:1/x"))
    app = create_app(settings)
    repo, compute = FakeRepo(), FakeCompute()
    app.state.repository = repo
    app.state.compute_issuer_metrics = compute
    return TestClient(app, raise_server_exceptions=False), repo, compute


def _assert_typed(response_json: dict[str, object], code: str) -> None:
    assert set(response_json) == ERROR_KEYS
    assert response_json["code"] == code
    assert response_json["retryable"] is False


def test_list_issuers() -> None:
    client, _, _ = _setup()
    response = client.get("/v1/issuers")
    assert response.status_code == 200
    body = response.json()
    assert [i["issuer_id"] for i in body] == ["UPS"]
    assert body[0]["cik"] == "0001090727"


def test_metrics_ok_decimals_as_strings_and_persisted() -> None:
    client, repo, compute = _setup()
    response = client.get(f"/v1/issuers/UPS/metrics?as_of={AS_OF}", headers={"X-Request-ID": "r-1"})
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    assert response.headers["X-Request-ID"] == "r-1"
    period = response.json()["periods"][0]
    assert period["metrics"]["gross_leverage"]["value"] == "3.1416"
    assert period["metrics"]["net_leverage"]["value"] is None
    assert period["metrics"]["net_leverage"]["warnings"] == ["missing_input"]
    assert repo.calculations == [CALC]
    assert repo.snapshots == [SNAPSHOT]
    assert compute.calls == [(1, datetime(2026, 11, 30, tzinfo=UTC))]


def test_metrics_with_no_facts_still_computes() -> None:
    client, repo, compute = _setup()
    repo.facts = ()
    response = client.get(f"/v1/issuers/UPS/metrics?as_of={AS_OF}")
    assert response.status_code == 200
    assert compute.calls[0][0] == 0


def test_metrics_offset_as_of_accepted() -> None:
    client, _, compute = _setup()
    response = client.get("/v1/issuers/UPS/metrics", params={"as_of": "2026-11-30T01:00:00+01:00"})
    assert response.status_code == 200
    assert compute.calls[0][1] == datetime(2026, 11, 30, tzinfo=UTC)


def test_missing_as_of_is_typed_422() -> None:
    client, repo, _ = _setup()
    response = client.get("/v1/issuers/UPS/metrics")
    assert response.status_code == 422
    _assert_typed(response.json(), "invalid_request")
    assert repo.calculations == []


def test_naive_as_of_is_422() -> None:
    client, repo, _ = _setup()
    response = client.get("/v1/issuers/UPS/metrics?as_of=2026-11-30T00:00:00")
    assert response.status_code == 422
    _assert_typed(response.json(), "invalid_request")
    assert response.json()["message"] == "as_of must include a timezone offset"
    assert repo.calculations == []


def test_future_as_of_is_422() -> None:
    client, repo, _ = _setup()
    future = (datetime.now(UTC) + timedelta(days=2)).isoformat()
    response = client.get("/v1/issuers/UPS/metrics", params={"as_of": future})
    assert response.status_code == 422
    _assert_typed(response.json(), "invalid_request")
    assert response.json()["message"] == "as_of must not be in the future"
    assert repo.calculations == []


def test_garbage_as_of_is_422_and_not_echoed() -> None:
    client, _, _ = _setup()
    response = client.get("/v1/issuers/UPS/metrics", params={"as_of": "<script>x</script>"})
    assert response.status_code == 422
    _assert_typed(response.json(), "invalid_request")
    assert "script" not in response.text


def test_bad_issuer_id_is_422() -> None:
    client, _, _ = _setup()
    response = client.get(f"/v1/issuers/ups/metrics?as_of={AS_OF}")
    assert response.status_code == 422
    _assert_typed(response.json(), "invalid_request")


def test_unknown_issuer_is_typed_404() -> None:
    client, _, _ = _setup()
    response = client.get(f"/v1/issuers/ZZZ/metrics?as_of={AS_OF}")
    assert response.status_code == 404
    _assert_typed(response.json(), "not_found")


def test_calculation_ok_and_decimal_string() -> None:
    client, _, _ = _setup()
    response = client.get(f"/v1/calculations/{CALC_ID}")
    assert response.status_code == 200
    body = response.json()
    assert body["output"] == "3.1416"
    assert body["inputs"][0]["value"] == "100.5"


def test_calculation_404_and_422() -> None:
    client, _, _ = _setup()
    missing = client.get("/v1/calculations/calc_" + "f" * 64)
    assert missing.status_code == 404
    _assert_typed(missing.json(), "not_found")
    malformed = client.get("/v1/calculations/calc_xyz")
    assert malformed.status_code == 422
    _assert_typed(malformed.json(), "invalid_request")


def test_evidence_round_trip() -> None:
    client, _, _ = _setup()
    response = client.get(f"/v1/evidence/{EVD_ID}")
    assert response.status_code == 200
    assert EvidenceDetail.model_validate(response.json()) == DETAIL
    assert response.json()["fact"]["value"] == "100.5"


def test_evidence_404_and_422() -> None:
    client, _, _ = _setup()
    missing = client.get("/v1/evidence/evd_" + "f" * 64)
    assert missing.status_code == 404
    _assert_typed(missing.json(), "not_found")
    malformed = client.get("/v1/evidence/not-an-id")
    assert malformed.status_code == 422
    _assert_typed(malformed.json(), "invalid_request")


def test_request_id_present_on_all_responses() -> None:
    client, _, _ = _setup()
    for path in ("/v1/issuers", f"/v1/calculations/{CALC_ID}", f"/v1/evidence/{EVD_ID}"):
        assert client.get(path).headers["X-Request-ID"]
