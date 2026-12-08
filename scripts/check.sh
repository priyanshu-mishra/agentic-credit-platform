#!/usr/bin/env bash
# Run all local checks. Usage: scripts/check.sh [--e2e]
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
PNPM="${PNPM:-corepack pnpm}"

E2E=0
for arg in "$@"; do
  case "$arg" in
    --e2e) E2E=1 ;;
    *) echo "unknown argument: $arg (supported: --e2e)" >&2; exit 2 ;;
  esac
done

run() {
  echo "+ $*"
  "$@"
}

# shellcheck disable=SC2086  # $PNPM is intentionally word-split ("corepack pnpm")
pnpm_run() {
  echo "+ $PNPM $*"
  $PNPM "$@"
}

run uv sync --frozen
run uv run ruff check .
run uv run ruff format --check .
run uv run mypy src tests migrations
run uv run pytest -q -m "not db"

if [ -n "${AEGIS_TEST_DATABASE_URL:-}" ]; then
  echo "+ AEGIS_DATABASE_URL=\$AEGIS_TEST_DATABASE_URL uv run alembic upgrade head"
  AEGIS_DATABASE_URL="$AEGIS_TEST_DATABASE_URL" uv run alembic upgrade head
  run uv run pytest -q -m db
else
  echo "SKIPPED db tests (AEGIS_TEST_DATABASE_URL unset)"
fi

pnpm_run install --frozen-lockfile
pnpm_run --filter @aegis/web lint
pnpm_run --filter @aegis/web typecheck
pnpm_run --filter @aegis/web build

if [ "$E2E" -eq 1 ]; then
  pnpm_run --filter @aegis/web exec playwright install chromium
  pnpm_run --filter @aegis/web test:e2e
fi

echo "All checks passed."
