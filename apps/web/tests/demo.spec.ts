import { expect, test } from "@playwright/test";

// Drives the real stack (API + worker + web). Skipped unless E2E_FULL_STACK=1.
test.skip(!process.env.E2E_FULL_STACK, "set E2E_FULL_STACK=1 with API, worker and web running");
test.setTimeout(300_000);

test("UPS, VOD and CMCSA run to approval and publication", async ({ page }) => {
  await page.goto("/research");
  for (const id of ["UPS", "VOD", "CMCSA"]) await expect(page.getByRole("checkbox", { name: new RegExp(id) })).toBeChecked();
  await page.getByRole("button", { name: "Start research run" }).click();
  await expect(page).toHaveURL(/\/research\/run_[0-9a-f]{32}$/);
  // approval.required: the run waits for a decision and exposes the exact revision hash.
  await expect(page.getByTestId("run-status")).toHaveText("WAITING FOR APPROVAL", { timeout: 240_000 });
  await expect(page.getByTestId("approval-hash")).toContainText(/^rev_[0-9a-f]{64}$/);
  const chip = page.getByTestId("citation-chip").first();
  await chip.click();
  const dialog = page.getByRole("dialog", { name: "Calculation and evidence" });
  await expect(dialog.getByTestId("evidence-item").first()).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Approve revision" }).click();
  await expect(page.getByTestId("run-status")).toHaveText("PUBLISHED", { timeout: 120_000 });
  await expect(page.getByTestId("report-state")).toContainText("PUBLISHED");
});
