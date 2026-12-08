# ADR-001: Modular monolith with a separate worker process

Status: Proposed in the approved M0 plan, 2026-12-08; owner to confirm this text.

## Context
Aegis has two products (analyst Platform and execution Harness) sharing one financial kernel. Requirements stress reproducibility, immutable snapshots, durable approvals and auditability. It is a single-owner portfolio project with no measured scale requirement.

## Decision
- One Python package `aegis` (src layout) deployed as two processes: the FastAPI API and (from M4) a worker. Both share code and one PostgreSQL database.
- Internal modules and allowed dependency direction:
  `contracts` <- `data`/`analytics` <- `tools` <- `agents`/`orchestration` <- `api`/`worker`; `harness` wraps tools and publication.
- `analytics` and `contracts` never import model, agent, orchestration or API code. This is enforced by an AST test (`tests/unit/test_layering.py`), not by convention.
- PostgreSQL is the single state authority (application state, job queue, checkpoints, outbox, evidence, pgvector later). Alembic is the only migration owner.
- No Redis, Kafka, Kubernetes or microservices until a measured need is recorded in a new ADR.
- Python owns financial calculation, authorization, evidence, execution and persistence. TypeScript owns presentation (see ADR-002).

## Consequences
+ One deployable unit, one lockfile per language, simple local setup, transactional consistency across run state and events.
+ Clear seams allow later extraction if measurements justify it.
- Module discipline depends on the layering test and review; violations must fail CI.
- The worker and API scale together until split by a future ADR.

## Verification
Layering test in CI; `/readyz` checks DB reachability and that migrations are at Alembic head.
