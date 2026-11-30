import { expect, test } from "@playwright/test";
import { consoleProblems, expectPhase, openTimer, pointer, setSetting, startSolve } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openTimer(page);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

test("Settings has CubeTime's sections", async ({ page }) => {
  await page.getByRole("link", { name: "Settings" }).click();
  for (const sTitle of ["General", "Appearance", "Help & About Us"]) {
    await expect(page.getByRole("heading", { name: sTitle, exact: true })).toBeVisible();
  }
  await expect(page.getByTestId("licenses")).toContainText("Recursive font: SIL OFL 1.1");
  await expect(page.getByTestId("licenses")).toContainText("Puzzle icons (cubing/icons): MIT");
  // Device values for diagnosing layout gaps (browser tab here, no safe areas).
  await expect(page.getByTestId("display-info")).toContainText(/browser · \d+x\d+ of \d+ · safe 0\/0/);
  // Inspection options only appear with inspection on.
  await expect(page.getByLabel("Inspection Counts Down")).toHaveCount(0);
  await page.getByLabel("Use Inspection", { exact: true }).check();
  await expect(page.getByLabel("Inspection Counts Down")).toBeVisible();
});

test("Timer Update: None shows ... while running", async ({ page }) => {
  await setSetting(page, "Timer Update", "None");
  await startSolve(page);
  await expect(page.getByTestId("time")).toHaveText("...");
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("time")).toHaveText(/^\d+\.\d{3}$/);
});

test("without the deletion prompt a swipe left deletes at once (also right after the stop)", async ({ page }) => {
  await setSetting(page, "Show Solve Deletion Prompt", false);
  await startSolve(page);
  // Stop and swipe left in the same task, so the swipe always happens while the save is in flight.
  await page.evaluate(() => {
    const el = document.querySelector("[data-testid=timer-surface]");
    if (!el) throw new Error("timer surface missing");
    const fire = (sType: string, nId: number, nX = 200) =>
      el.dispatchEvent(new PointerEvent(sType, { pointerId: nId, pointerType: "touch", isPrimary: true, bubbles: true, cancelable: true, clientX: nX, clientY: 400 }));
    fire("pointerdown", 1);
    fire("pointerup", 1);
    fire("pointerdown", 9);
    for (const nX of [185, 165, 140, 110]) fire("pointermove", 9, nX);
    fire("pointerup", 9, 110);
  });
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
  await expect(page.getByRole("dialog", { name: "Delete solve?" })).toHaveCount(0);
});

test("Font Weight changes the Recursive weight; Reset Appearance Settings restores it", async ({ page }) => {
  const time = page.getByTestId("time");
  await expect(time).toHaveCSS("font-weight", "716");
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByLabel(/^Font Weight/).fill("600");
  await expect(page.getByText("Font Weight: 600")).toBeVisible();
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(time).toHaveCSS("font-weight", "800");
  await page.reload();
  await expect(time).toHaveCSS("font-weight", "800");
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Reset Appearance Settings" }).click();
  await expect(page.getByText("Font Weight: 516")).toBeVisible();
});

test("without a sync server the account card says sign-in is not available", async ({ page }) => {
  test.skip(!!process.env.E2E_DATABASE_URL, "this server has sync configured");
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByTestId("account-card")).toContainText("Sign-in is not available yet.");
  expect((await page.request.post("/api/sync", { data: { lastRev: 0, records: [] } })).status()).toBe(503);
  expect((await page.request.get("/api/account")).status()).toBe(200);
});
