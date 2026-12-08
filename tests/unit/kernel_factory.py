"""Builders for hand-made synthetic facts. Values are invented test data, not real filings."""

from __future__ import annotations

from datetime import UTC, date, datetime
from decimal import Decimal

from aegis.contracts.financial import FactRecord, IssuerConfig
from aegis.data.normalize import fact_id_for

QUARTERLY = IssuerConfig(
    issuer_id="SYNQ",
    name="Synthetic Quarterly Co (synthetic test data)",
    cik="0000000001",
    country="US",
    accounting_standard="us-gaap",
    reporting_currency="USD",
    fiscal_year_end="12-31",
    frequency="quarterly",
    allowed_forms=("10-K", "10-Q"),
)

SEMIANNUAL = IssuerConfig(
    issuer_id="SYNH",
    name="Synthetic Half-Year plc (synthetic test data)",
    cik="0000000002",
    country="GB",
    accounting_standard="ifrs-full",
    reporting_currency="EUR",
    fiscal_year_end="03-31",
    frequency="semiannual",
    allowed_forms=("20-F", "6-K"),
)


def ts(text: str) -> datetime:
    return datetime.fromisoformat(text).replace(tzinfo=UTC)


def fact(
    concept: str,
    start: str | None,
    end: str,
    value: int | str,
    accepted: str,
    *,
    issuer: IssuerConfig = QUARTERLY,
    unit: str | None = None,
    accession: str | None = None,
) -> FactRecord:
    unit = unit or issuer.reporting_currency
    digits = "".join(ch for ch in accepted if ch.isdigit())
    accn = accession or f"0000000000-{digits[2:4]}-{digits[4:10]}"
    s = date.fromisoformat(start) if start else None
    e = date.fromisoformat(end)
    v = Decimal(str(value))
    taxonomy = issuer.accounting_standard
    return FactRecord(
        fact_id=fact_id_for(issuer.issuer_id, taxonomy, concept, unit, s, e, accn, v),
        issuer_id=issuer.issuer_id,
        taxonomy=taxonomy,
        concept=concept,
        unit=unit,
        period_start=s,
        period_end=e,
        value=v,
        accession=accn,
        form="10-Q" if issuer is QUARTERLY else "6-K",
        available_at=ts(accepted),
        artifact_sha256="a" * 64,
        locator=f"/facts/{taxonomy}/{concept}",
    )


# Acceptance timestamps for the synthetic quarterly filer.
FY24 = "2025-02-20T16:00:00"
Q1_25 = "2025-04-29T16:00:00"
H1_25 = "2025-07-29T16:00:00"
Q3_25 = "2025-11-04T16:00:00"
FY25 = "2026-02-19T16:00:00"


def ytd_series(concept: str, values: dict[str, int]) -> list[FactRecord]:
    """values keys: FY24, 9M24, Q1, H1, 9M, FY (FY2025 calendar year)."""
    spans = {
        "FY24": ("2024-01-01", "2024-12-31", FY24),
        "9M24": ("2024-01-01", "2024-09-30", Q3_25),  # comparative in the Q3 2025 10-Q
        "H124": ("2024-01-01", "2024-06-30", H1_25),
        "Q124": ("2024-01-01", "2024-03-31", Q1_25),
        "Q1": ("2025-01-01", "2025-03-31", Q1_25),
        "H1": ("2025-01-01", "2025-06-30", H1_25),
        "9M": ("2025-01-01", "2025-09-30", Q3_25),
        "FY": ("2025-01-01", "2025-12-31", FY25),
    }
    return [fact(concept, *spans[k][:2], v, spans[k][2]) for k, v in values.items()]


def instant_series(concept: str, values: dict[str, int]) -> list[FactRecord]:
    ends = {
        "FY24": ("2024-12-31", FY24),
        "Q1": ("2025-03-31", Q1_25),
        "H1": ("2025-06-30", H1_25),
        "9M": ("2025-09-30", Q3_25),
        "FY": ("2025-12-31", FY25),
    }
    return [fact(concept, None, ends[k][0], v, ends[k][1]) for k, v in values.items()]


def full_quarterly_book() -> list[FactRecord]:
    """A complete synthetic US filer: every canonical item for FY2024..FY2025."""
    return [
        *ytd_series(
            "OperatingIncomeLoss",
            {
                "FY24": 400,
                "9M24": 300,
                "H124": 190,
                "Q124": 90,
                "Q1": 110,
                "H1": 230,
                "9M": 350,
                "FY": 480,
            },
        ),
        *ytd_series(
            "DepreciationDepletionAndAmortization",
            {
                "FY24": 100,
                "9M24": 75,
                "H124": 50,
                "Q124": 25,
                "Q1": 25,
                "H1": 50,
                "9M": 75,
                "FY": 100,
            },
        ),
        *ytd_series(
            "InterestExpenseNonoperating",
            {
                "FY24": 40,
                "9M24": 30,
                "H124": 20,
                "Q124": 10,
                "Q1": 10,
                "H1": 20,
                "9M": 30,
                "FY": 40,
            },
        ),
        *ytd_series(
            "NetCashProvidedByUsedInOperatingActivities",
            {
                "FY24": 500,
                "9M24": 350,
                "H124": 200,
                "Q124": 100,
                "Q1": 120,
                "H1": 260,
                "9M": 400,
                "FY": 560,
            },
        ),
        *ytd_series(
            "PaymentsToAcquirePropertyPlantAndEquipment",
            {
                "FY24": 200,
                "9M24": 150,
                "H124": 100,
                "Q124": 50,
                "Q1": 60,
                "H1": 110,
                "9M": 170,
                "FY": 220,
            },
        ),
        *instant_series(
            "DebtAndCapitalLeaseObligations",
            {"FY24": 1000, "Q1": 1000, "H1": 1100, "9M": 1150, "FY": 1100},
        ),
        *instant_series(
            "CashAndCashEquivalentsAtCarryingValue",
            {"FY24": 200, "Q1": 180, "H1": 210, "9M": 250, "FY": 300},
        ),
        *instant_series("DebtCurrent", {"FY24": 100, "Q1": 100, "H1": 120, "9M": 125, "FY": 150}),
    ]
