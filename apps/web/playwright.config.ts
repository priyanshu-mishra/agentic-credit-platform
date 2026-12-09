import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: { baseURL: "http://127.0.0.1:3000" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "uv run uvicorn aegis.api.app:create_app --factory --host 127.0.0.1 --port 8000",
      cwd: path.resolve(__dirname, "../.."),
      url: "http://127.0.0.1:8000/healthz",
      env: { AEGIS_MODE: "fixture" },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    // Requires a prior `next build` (scripts/check.sh and CI build before running e2e).
    {
      command: "node ./node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000",
      cwd: __dirname,
      url: "http://127.0.0.1:3000",
      env: { API_BASE_URL: "http://127.0.0.1:8000" },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    // Same build pointed at a closed port: exercises the API-unreachable state.
    {
      command: "node ./node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3001",
      cwd: __dirname,
      url: "http://127.0.0.1:3001",
      env: { API_BASE_URL: "http://127.0.0.1:9" },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    // Workbench component tests: stub API with SYNTHETIC recorded fixtures (tests/stub-api.mjs) behind the same build.
    {
      command: "node ./tests/stub-api.mjs",
      cwd: __dirname,
      url: "http://127.0.0.1:8100/healthz",
      env: { STUB_PORT: "8100" },
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: "node ./node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3002",
      cwd: __dirname,
      url: "http://127.0.0.1:3002",
      env: { API_BASE_URL: "http://127.0.0.1:8100" },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
