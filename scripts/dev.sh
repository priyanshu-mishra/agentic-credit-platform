#!/usr/bin/env bash
# Local development: Postgres via Compose, migrations, API + web on the host.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
PNPM="${PNPM:-corepack pnpm}"

if ! command -v docker >/dev/null 2>&1; then
  echo "docker not found. On macOS install Colima:" >&2
  echo "  brew install colima docker docker-compose && colima start" >&2
  exit 1
fi

docker compose up -d --wait db
uv sync --frozen
uv run alembic upgrade head
$PNPM install --frozen-lockfile

pids=()
cleanup() {
  trap - EXIT INT TERM
  for pid in "${pids[@]:-}"; do
    [ -n "$pid" ] && kill "$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

uv run uvicorn aegis.api.app:create_app --factory --host 127.0.0.1 --port 8000 &
pids+=("$!")
$PNPM --filter @aegis/web dev &
pids+=("$!")

echo "API: http://127.0.0.1:8000  (health: /healthz, /readyz)"
echo "Web: http://localhost:3000"
echo "Press Ctrl-C to stop both."

# Exit when either process ends; the trap then stops the other.
# (Poll instead of `wait -n`, which needs bash >= 4.3; macOS ships 3.2.)
while kill -0 "${pids[0]}" 2>/dev/null && kill -0 "${pids[1]}" 2>/dev/null; do
  sleep 1
done
echo "A dev process exited; shutting down." >&2
