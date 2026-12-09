"""Verifier text checks: each case is a bypass found in the independent review (2026-12-09)."""

from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal

import pytest

from aegis.contracts.report import CalculationSummary
from aegis.orchestration.verifier import _traced, numbers_in, text_red_flags

AS_OF = datetime(2026, 11, 30, tzinfo=UTC)
ALIASES = {
    "ups": "UPS",
    "united": "UPS",
    "comcast": "CMCSA",
    "cmcsa": "CMCSA",
    "vod": "VOD",
    "vodafone": "VOD",
}


def calc(issuer: str, output: str, unit: str = "x") -> CalculationSummary:
    return CalculationSummary(
        calculation_id="calc_" + format(abs(hash((issuer, output))) % 16**64, "064x"),
        issuer_id=issuer,
        metric="net_leverage",
        period_label="FY2025",
        output=Decimal(output),
        unit=unit,
        warnings=(),
        evidence_ids=(),
    )


UPS, CMCSA = calc("UPS", "2.40"), calc("CMCSA", "3.10")


@pytest.mark.parametrize(
    ("text", "values"),
    [
        ("Gross leverage was 2.50x in FY2025 Q4.", ["2.50x"]),
        ("FCF of USD 6,351m over 8 periods", ["6,351m"]),
        ("3 issuers, FY2024 and H1 2025, period ended 2025-09-30", []),
        ("range 2.5-9.9x", ["2.5", "9.9x"]),  # upper bound no longer hidden
        ("coverage of 9 turns", ["9"]),  # small integers without a count noun are figures
        ("USD9.9bn", ["9.9bn"]),  # glued currency code
        ("deficit of \N{MINUS SIGN}2,100m", ["-2,100m"]),  # unicode minus keeps the sign
        ("deficit of (2,100m)", ["-2,100m"]),  # accounting negative
    ],
)
def test_numbers_in(text: str, values: list[str]) -> None:
    assert [f.text for f in numbers_in(text)] == values


def test_swapped_issuer_values_fail() -> None:
    assert _traced("UPS 2.40x vs Comcast 3.10x", [UPS, CMCSA], ALIASES) == []
    assert _traced("UPS 3.10x vs Comcast 2.40x", [UPS, CMCSA], ALIASES) == ["3.10x", "2.40x"]


def test_figure_without_issuer_mention_fails_in_multi_issuer_text() -> None:
    assert _traced("Leverage of 2.40x and 3.10x", [UPS, CMCSA], ALIASES) == ["2.40x", "3.10x"]


def test_currency_code_must_match_calculation_unit() -> None:
    fcf = calc("VOD", "7906000000", unit="EUR")
    assert _traced("FCF of EUR 7,906m", [fcf]) == []
    assert _traced("FCF of USD 7,906m", [fcf]) == ["7,906m"]


def test_ratio_needs_two_decimals() -> None:
    assert _traced("leverage of 2x", [calc("UPS", "2.00")]) == ["2x (ratios need two decimals)"]


@pytest.mark.parametrize(
    "text",
    [
        "leverage rose 12% year on year",
        "about three times EBITDA",
        "following its 2027 downgrade",
        "as reported on 2026-12-15",
    ],
)
def test_red_flags(text: str) -> None:
    assert text_red_flags(text, AS_OF)


def test_years_and_fiscal_labels_up_to_as_of_are_fine() -> None:
    assert text_red_flags("FY2026 H1, period ended 2026-09-30, in 2026", AS_OF) == []
