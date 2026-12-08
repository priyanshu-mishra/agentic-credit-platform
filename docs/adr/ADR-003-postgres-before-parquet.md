# ADR-003: Postgres for normalized facts before Parquet/DuckDB

Status: Proposed, 2026-12-08 (owner chose "Postgres now, Parquet in M2" during M1 planning; text awaits confirmation).

## Context
ARCHITECTURE.md places bulk normalized facts in Parquet read by DuckDB. M1 covers two issuers (UPS, Vodafone): a few tens of thousands of facts. The kernel needs immutability, content-addressed keys, joins from calculation to evidence to artifact, and a single migration owner (Alembic).

## Decision
- M1 stores issuers, source artifacts, filings, facts, evidence, snapshots and calculations in PostgreSQL (migration `0002_financial_kernel`).
- Values are `NUMERIC` (exact); periods are dates; acceptance times are `timestamptz` (UTC).
- Row triggers forbid `UPDATE`/`DELETE` on every table except `issuer` (configuration). Corrections are new rows with new content IDs.
- Raw SEC bytes stay as content-addressed gzip files (`data/raw/sec/<sha256>.json.gz`) with a manifest; the sha256 covers the *uncompressed* bytes exactly as served.
- Parquet/DuckDB is introduced in M2 only if measured load or query time on the five-plus-issuer universe needs it. Any move keeps Postgres as the system of record for evidence and calculations.

## Consequences
+ One database, one migration tool, transactional idempotent loads (`ON CONFLICT DO NOTHING`).
+ Evidence drilldown is a primary-key lookup chain.
- Postgres is not a columnar store; cross-issuer scans in M2+ may need Parquet (to be measured, not assumed).

## Verification
`tests/integration/test_immutability.py` (UPDATE/DELETE raise), `test_loader_idempotent.py` (second load inserts 0 rows), `test_metrics_drilldown.py` (metric -> calculation -> evidence -> artifact hash; 34-digit value survives the round trip).
