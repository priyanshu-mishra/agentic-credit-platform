import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

// Runs against the stub API (SYNTHETIC fixtures) behind a build on :3002. See tests/stub-api.mjs for scenarios.
const WEB = "http://127.0.0.1:3002";
const STUB = "http://127.0.0.1:8100";
const rid = (n: number) => `run_${n.toString(16).padStart(32, "0")}`;
test.use({ baseURL: WEB });
test.describe.configure({ mode: "serial" });

function guard(page: Page) {
  const blocked: string[] = [];
  const consoleErrors: string[] = [];
  void page.route("**/*", (route) => {
    const { hostname } = new URL(route.request().url());
    if (hostname === "127.0.0.1" || hostname === "localhost") return route.continue();
    blocked.push(route.request().url());
    return route.abort();
  });
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("pageerror", (e) => consoleErrors.push(String(e)));
  return { blocked, consoleErrors };
}
const stubLog = async (page: Page) => (await (await page.request.get(`${STUB}/__control/requests`)).json()) as Array<Record<string, unknown>>;

test.beforeEach(async ({ page }) => { await page.request.post(`${STUB}/__control/reset`); });

test("research composer posts with an Idempotency-Key and opens the run", async ({ page }) => {
  const g = guard(page);
  await page.goto("/research");
  await expect(page.getByRole("heading", { name: "Research", level: 2 })).toBeVisible();
  for (const id of ["UPS", "VOD", "CMCSA"]) await expect(page.getByRole("checkbox", { name: new RegExp(id) })).toBeChecked();
  await expect(page.getByLabel("Question")).toHaveValue(/Compare the credit profiles of UPS, Vodafone and Comcast/);
  await expect(page.getByLabel("As-of (UTC)")).toHaveValue("2026-11-30T00:00");
  await expect(page.getByRole("table", { name: "Recent runs" })).toContainText("PUBLISHED");
  await page.getByRole("button", { name: "Start research run" }).click();
  await expect(page).toHaveURL(new RegExp(`/research/${rid(1)}$`));
  const post = (await stubLog(page)).find((r) => r.method === "POST" && r.path === "/v1/runs");
  expect(post).toBeTruthy();
  expect(String(post!.idempotencyKey).length).toBeGreaterThanOrEqual(8);
  const body = JSON.parse(String(post!.body));
  expect(body.issuer_ids).toEqual(["UPS", "VOD", "CMCSA"]);
  expect(body.as_of).toBe("2026-11-30T00:00:00.000Z");
  expect(g.blocked).toEqual([]);
  expect(g.consoleErrors).toEqual([]);
});

test("run view renders plan, parallel lanes, report, verification and trace from events", async ({ page }) => {
  const g = guard(page);
  await page.goto(`/research/${rid(1)}`);
  await expect(page.getByTestId("run-status")).toHaveText("WAITING FOR APPROVAL");
  await expect(page.getByTestId("run-mode")).toHaveText("FIXTURE MODE");
  await expect(page.getByTestId("conn-state")).toContainText("live");
  // Plan
  await expect(page.getByTestId("plan-step")).toHaveCount(4);
  await expect(page.getByTestId("focus-chip")).toHaveCount(4);
  await expect(page.getByTestId("plan-rationale")).toContainText("analyse each issuer in parallel");
  await expect(page.getByTestId("plan-step").last()).toContainText("depends on analyze-ups, analyze-vod, analyze-cmcsa");
  // Lanes side by side: three analyst lanes share the same top coordinate.
  const tops = await Promise.all(["UPS", "VOD", "CMCSA"].map(async (b) => (await page.getByTestId(`lane-${b}`).boundingBox())!.y));
  expect(new Set(tops.map(Math.round)).size).toBe(1);
  await expect(page.getByTestId("lane-UPS").getByTestId("tool-card")).toHaveCount(2);
  await expect(page.getByTestId("lane-VOD")).toContainText("Warning: Lease basis unverified");
  await expect(page.getByTestId("lane-coordinator").getByTestId("model-card")).toHaveCount(3);
  await expect(page.getByTestId("budget-calls")).toHaveText("6 / 16");
  await expect(page.getByTestId("budget-tokens")).toHaveText("19,750 / 150,000");
  // Report numbers come only from calculations: ratio 2dp + x, currency in millions, null = n/a with warning, raw in title.
  const ups = page.locator('[data-claim-id="m-ups-gross"] [data-testid="num"]');
  await expect(ups).toHaveText("1.85x");
  await expect(ups).toHaveAttribute("title", "1.85 x");
  await expect(page.locator('[data-claim-id="m-ups-fcf"] [data-testid="num"]')).toHaveText("USD 4,200.0m");
  const vod = page.locator('[data-claim-id="m-vod-cover"]');
  await expect(vod.getByTestId("num")).toHaveText("n/a");
  await expect(vod).toContainText("Warning: Missing input: value not computed");
  await expect(page.getByTestId("report-state")).toContainText("VERIFIED");
  // Verification and trace
  await expect(page.getByTestId("verification-result")).toHaveText("PASSED");
  await expect(page.getByTestId("verification-history")).toContainText("Cycle 0: failed");
  await expect(page.getByTestId("verification-history")).toContainText("Cycle 1: passed");
  await expect(page.getByRole("region", { name: "Failed" }).or(page.getByLabel("Failed"))).toContainText("advisory");
  await expect(page.getByTestId("trace-timeline")).toContainText("cost unknown");
  expect(await page.getByTestId("trace-row").count()).toBeGreaterThan(15);
  await expect(page.getByTestId("log-row").first()).toBeVisible();
  expect(g.blocked).toEqual([]);
  expect(g.consoleErrors).toEqual([]);
});

test("SSE disconnect reconnects with Last-Event-ID and shows no duplicate rows", async ({ page }) => {
  const g = guard(page);
  await page.goto(`/research/${rid(2)}`);
  await expect(page.getByTestId("conn-state")).toContainText("live", { timeout: 15_000 });
  await expect(page.locator("[data-seq]")).toHaveCount(43, { timeout: 15_000 });
  const seqs = await page.locator("[data-seq]").evaluateAll((els) => els.map((e) => e.getAttribute("data-seq")));
  expect(new Set(seqs).size).toBe(seqs.length);
  await expect(page.getByTestId("lane-UPS").getByTestId("tool-card")).toHaveCount(2);
  const conns = (await stubLog(page)).filter((r) => String(r.path).endsWith(`${rid(2)}/events`) && "connection" in r);
  expect(conns.length).toBeGreaterThanOrEqual(2);
  expect(conns[0].lastEventId).toBeNull();
  expect(conns[1].lastEventId).toBe("20");
  expect(g.consoleErrors).toEqual([]);
});

test("evidence drawer opens from a citation chip, is keyboard accessible and returns focus", async ({ page }) => {
  const g = guard(page);
  await page.goto(`/research/${rid(1)}`);
  const chip = page.locator('[data-claim-id="m-ups-gross"]').getByTestId("citation-chip");
  await chip.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Calculation and evidence" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("evidence-body")).toContainText("total_debt / ebitda_ltm");
  await expect(dialog.getByTestId("evidence-item")).toHaveCount(2);
  await expect(dialog).toContainText("DebtLongtermAndShorttermCombinedAmount");
  const link = dialog.getByRole("link").first();
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(link).toHaveAttribute("href", /^https:\/\/www\.sec\.gov\//);
  // Focus is trapped inside the modal dialog.
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("dialog"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(chip).toBeFocused();
  expect(g.consoleErrors).toEqual([]);
});

test("approving a stale revision shows the 409 message", async ({ page }) => {
  const g = guard(page);
  await page.goto(`/research/${rid(1)}`);
  await expect(page.getByTestId("approval-hash")).toContainText(/^rev_[0-9a-f]{64}$/);
  await page.getByRole("button", { name: "Approve revision" }).click();
  await expect(page.getByTestId("approval-message")).toContainText("409");
  await expect(page.getByTestId("approval-message")).toContainText("Revision is stale");
  const post = (await stubLog(page)).find((r) => r.method === "POST" && String(r.path).endsWith("/approvals"));
  expect(String(post!.idempotencyKey).length).toBeGreaterThanOrEqual(8);
  expect(JSON.parse(String(post!.body)).decision).toBe("approve");
  // Reject needs a reason.
  await page.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByTestId("approval-message")).toContainText("reason is required");
  expect(g.consoleErrors.filter((e) => !e.includes("409"))).toEqual([]);
});

test("unknown event type and malformed frame do not break the view", async ({ page }) => {
  const g = guard(page);
  await page.goto(`/research/${rid(3)}`);
  await expect(page.getByTestId("unknown-event-row")).toContainText('unrecognised event type "ext.future_event"');
  await expect(page.getByTestId("run-header")).toContainText("1 malformed event(s) ignored");
  await expect(page.getByTestId("report-view")).toBeVisible();
  await expect(page.getByTestId("lane-CMCSA").getByTestId("tool-card")).toHaveCount(2);
  expect(g.consoleErrors).toEqual([]);
});

test("states: unknown run, failed run, published run", async ({ page }) => {
  await page.goto(`/research/${rid(99)}`);
  await expect(page.getByTestId("run-error")).toContainText("not_found");
  await page.goto(`/research/${rid(6)}`);
  await expect(page.getByTestId("run-status")).toHaveText("FAILED");
  await expect(page.getByRole("alert").filter({ hasText: "Run error" })).toContainText("Model budget exhausted");
  await expect(page.getByTestId("report-empty")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve revision" })).toBeDisabled();
  await page.goto(`/research/${rid(5)}`);
  await expect(page.getByTestId("run-status")).toHaveText("PUBLISHED");
});

test("issuer page: table with calculation links, chart and error state", async ({ page }) => {
  const g = guard(page);
  await page.goto("/issuers");
  await page.getByRole("link", { name: "UPS" }).first().click();
  await expect(page.getByRole("heading", { name: "UPS credit metrics" })).toBeVisible();
  const table = page.getByTestId("metrics-table");
  await expect(table.getByRole("columnheader")).toHaveCount(9);
  await expect(page.getByTestId("leverage-chart")).toHaveAttribute("data-state", "ready");
  await expect(page.getByTestId("leverage-chart").locator("canvas")).toHaveCount(1);
  await table.getByRole("button", { name: "Calculation gross_leverage Q3 2026" }).click();
  await expect(page.getByRole("dialog")).toContainText("total_debt / ebitda_ltm");
  await page.keyboard.press("Escape");
  await page.goto("/issuers/ZZZ");
  await expect(page.getByTestId("issuer-error")).toContainText("not_found");
  expect(g.blocked).toEqual([]);
  expect(g.consoleErrors.filter((e) => !e.includes("404"))).toEqual([]);
});

test("reduced motion uses static constellation fallback with zero console errors", async ({ page }) => {
  const g = guard(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByTestId("constellation-svg-fallback")).toBeVisible({ timeout: 10_000 });
  await page.goto(`/research/${rid(1)}`);
  await expect(page.getByTestId("constellation-svg-fallback")).toBeVisible({ timeout: 10_000 });
  expect(g.blocked).toEqual([]);
  expect(g.consoleErrors).toEqual([]);
});

test("screenshots at 1440x900 and 390x844", async ({ page }) => {
  const dir = path.join(__dirname, "..", "test-results", "screenshots");
  fs.mkdirSync(dir, { recursive: true });
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto("/");
    await expect(page.locator("canvas").or(page.getByTestId("constellation-svg-fallback")).first()).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: path.join(dir, `home-${w}x${h}.png`), fullPage: true });
    await page.goto("/research");
    await expect(page.getByRole("table", { name: "Recent runs" })).toBeVisible();
    await page.screenshot({ path: path.join(dir, `research-${w}x${h}.png`), fullPage: true });
    await page.goto(`/research/${rid(1)}`);
    await expect(page.getByTestId("conn-state")).toContainText("live");
    await expect(page.getByTestId("report-view")).toBeVisible();
    await expect(page.locator("canvas").or(page.getByTestId("constellation-svg-fallback")).first()).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: path.join(dir, `run-${w}x${h}.png`), fullPage: true });
    if (w === 1440) {
      await page.goto("/issuers/UPS");
      await expect(page.getByTestId("leverage-chart")).toHaveAttribute("data-state", "ready");
      await page.screenshot({ path: path.join(dir, `issuer-ups-${w}x${h}.png`), fullPage: true });
    }
    if (w === 390) expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  }
});
