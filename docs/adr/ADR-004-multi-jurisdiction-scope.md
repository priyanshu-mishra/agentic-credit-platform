# ADR-004: Multi-jurisdiction issuer scope (US, UK, Germany)

Status: Proposed, 2026-12-08 (owner widened scope during M1 planning; text awaits confirmation).

## Context
CONTEXT.md originally said "US-only" with five US issuers and eight quarters. The owner asked for UK and European, especially German, issuers. Research on 2026-12-08 found:
- SEC companyfacts/submissions are free to reuse (10 req/s, declared User-Agent) and include foreign private issuers filing in `ifrs-full` (for example Vodafone: 20-F annual, 6-K half-year, EUR, fiscal year ending 31 March). Vodafone's companyfacts stops at data filed 2025-11-14.
- Germany has no free structured, redistributable feed until ESAP (public from July 2027). EU ESEF is annual only. Issuer IR spreadsheets are issuer copyright.

## Decision
- Issuers are configured in `configs/issuers.yaml` with accounting standard, reporting currency, fiscal-year end and native frequency (quarterly or semiannual).
- M1: UPS (US GAAP, quarterly) and Vodafone (IFRS, semiannual), both from SEC data. M2: DHL Group and Deutsche Telekom, source to be decided (ESEF annual via a parser evaluated under its licence, or manual known-answer fixtures). Raw German files are not committed unless redistribution is allowed.
- "Eight quarters" becomes **eight periods at native frequency**. Cross-issuer comparison only on comparable periods (FY or LTM).
- Every debt metric carries the issuer's lease basis (`finance_leases_only` for US GAAP; IFRS 16 bases stay `unverified` until checked). Unverified debt metrics carry a `lease_basis_unverified` warning; comparisons must not mix bases silently.
- Amounts are never converted or combined across currencies in M1.

## Consequences
+ The kernel handles both US GAAP and IFRS, both calendar and March fiscal years.
- Data recency differs by issuer; coverage reports the latest accepted filing in the source.
- German coverage is delayed to M2 and may be annual only.

## Verification
`tests/unit/test_periods.py` (March year-end halves, H2 = FY - H1, LTM at H1), `test_credit_metrics.py` (lease-basis warning only on debt metrics), known-answer tests for UPS and VOD (M1-06).
