# Dependency license inventory (M0)

Generated 2026-12-08 from installed package metadata (`importlib.metadata`, `node_modules/*/package.json`) after `uv sync` and `pnpm install`. This is a metadata review, not legal clearance. Re-run on every dependency change.

Project license: MIT (see `LICENSE`).

## Copyleft / notable
| Package | Version | License | Use | Assessment |
|---|---|---|---|---|
| psycopg, psycopg-binary | 3.3.9 | LGPL-3.0-only | Runtime DB driver, used unmodified as a library | Compatible with MIT distribution of our source; do not vendor or modify. If ever shipped as a bundled binary/image, include LGPL notice and allow relinking. |
| certifi | 2026.11.20 | MPL-2.0 | Transitive (httpx) | File-level copyleft; unmodified use is fine. |
| pathspec | 1.1.1 | MPL-2.0 | Transitive (mypy, dev) | Dev only. |
| typing_extensions | 4.16.0 | PSF-2.0 | Transitive | Permissive. |
| @fontsource-variable/archivo | 5.3.1 | OFL-1.1 | Self-hosted display/UI variable font | Permissive open font license; bundled locally in `apps/web` with zero external font CDN calls. |
| @fontsource-variable/fraunces | 5.3.1 | OFL-1.1 | Self-hosted editorial display serif variable font | Permissive open font license; bundled locally in `apps/web` with zero external font CDN calls. |
| @fontsource-variable/plus-jakarta-sans | 5.3.1 | OFL-1.1 | Self-hosted UI sans-serif variable font | Permissive open font license; bundled locally in `apps/web` with zero external font CDN calls. |
| @fontsource-variable/martian-mono | 5.3.1 | OFL-1.1 | Self-hosted monospace readout variable font | Permissive open font license; bundled locally in `apps/web` with zero external font CDN calls. |

## Python runtime (direct)
fastapi 0.165.2 MIT · pydantic 2.14.4 MIT · pydantic-settings 2.16.4 MIT · uvicorn 0.56.0 BSD-3-Clause · sqlalchemy 2.1.10 MIT · alembic 1.20.1 MIT · psycopg 3.3.9 LGPL-3.0-only.
Notable transitive: starlette 1.10.0 BSD-3-Clause · opentelemetry-api 1.46.1 Apache-2.0 (required by fastapi 0.165; API only, no exporter configured) · uvloop 0.23.0 MIT/Apache-2.0 · httptools 0.9.0 MIT · watchfiles 1.3.0 MIT · websockets 17.4 BSD-3-Clause · mako 1.4.3 MIT.

## Python dev
pytest 9.2.0 MIT · httpx 0.29.0 BSD-3-Clause · ruff 0.17.6 MIT · mypy 2.4.1 MIT.

## Web (direct)
next 16.5.1 MIT · react / react-dom 19.3.1 MIT · class-variance-authority 0.7.1 Apache-2.0 · clsx 2.1.1 MIT · tailwind-merge 3.7.3 MIT · server-only 0.0.1 MIT · tailwindcss / @tailwindcss/postcss 4.3.5 MIT · typescript 6.0.3 Apache-2.0 · eslint 9.39.5 MIT · eslint-config-next 16.5.1 MIT · @playwright/test 1.65.2 Apache-2.0.
UI component source for Badge/Card is hand-written in the style of shadcn/ui (MIT), credited in the files.

## Infrastructure (not redistributed)
pgvector/pgvector:0.8.7-pg18 image: PostgreSQL License (PostgreSQL and pgvector). Colima (recommended local runtime): MIT. OrbStack: proprietary, free for non-commercial use only.

## Data
No external datasets are included in M0. SEC EDGAR and FRED/ALFRED terms must be reviewed per source before M1/M2 ingestion; redistribution of raw data is an open decision.
