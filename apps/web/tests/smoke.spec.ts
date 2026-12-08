import { expect, test } from "@playwright/test";

test("shell loads with fixture and synthetic labels", async ({ page }) => {
  const blocked: string[] = [];
  const consoleErrors: string[] = [];

  await page.route("**/*", (route) => {
    const { hostname } = new URL(route.request().url());
    if (hostname === "127.0.0.1" || hostname === "localhost") return route.continue();
    blocked.push(route.request().url());
    return route.abort();
  });
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => consoleErrors.push(String(e)));

  await page.goto("/");

  await expect(page.getByTestId("mode-badge")).toHaveText("FIXTURE MODE");
  await expect(page.getByTestId("synthetic-badge")).toHaveText("SYNTHETIC DATA");
  await expect(page.getByTestId("api-status")).toContainText("ok");

  await page.keyboard.press("Tab");
  const focus = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return null;
    const s = getComputedStyle(el);
    return {
      inScope: !!el.closest("nav") || el.textContent?.trim() === "Skip to content",
      outline: s.outlineStyle,
      shadow: s.boxShadow,
    };
  });
  expect(focus).not.toBeNull();
  expect(focus!.inScope).toBe(true);
  expect(focus!.outline !== "none" || focus!.shadow !== "none").toBe(true);

  expect(blocked).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("shell shows unreachable state without faking status", async ({ page }) => {
  await page.goto("http://127.0.0.1:3001/");
  await expect(page.getByTestId("mode-badge")).toHaveText("MODE UNKNOWN");
  await expect(page.getByTestId("synthetic-badge")).toHaveText("SYNTHETIC DATA (UNVERIFIED)");
  await expect(page.getByTestId("api-status")).toContainText("API: unreachable");
  await expect(page.getByTestId("api-status")).not.toContainText("ok");
});

test("page has a single top-level heading", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Aegis");
});
