import { expect, test } from "@playwright/test";
import { consoleProblems, openSettings, openTimer, pointer, startSolve } from "./helpers";

test("a solve survives a reload", async ({ page }) => {
  await openTimer(page);
  await startSolve(page);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  const sTime = await page.getByTestId("time").textContent();
  await page.reload();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByRole("list", { name: "Solves" })).toContainText(sTime ?? "");
  expect(consoleProblems(page)).toEqual([]);
});

test("a solve survives closing the tab right after the stop", async ({ page, context }) => {
  await openTimer(page);
  await startSolve(page);
  await pointer(page, "pointerdown");
  // Close immediately: the write-ahead log or the transaction must have it.
  await page.close({ runBeforeUnload: false });
  const page2 = await context.newPage();
  await page2.goto("/");
  await expect(page2.getByTestId("solve-count")).toHaveText("Solves: 1");
});

test("timer settings are global (as in CubeTime) and survive a reload", async ({ page }) => {
  await openTimer(page);
  await openSettings(page, "General");
  await page.getByLabel("Use Inspection", { exact: true }).check();
  await page.getByLabel("Timer Mode", { exact: true }).selectOption({ label: "Typing" });
  await page.reload();
  await expect(page.getByLabel("Use Inspection", { exact: true })).toBeChecked();
  await expect(page.getByLabel("Timer Mode", { exact: true })).toHaveValue("typing");
  // Reset General Settings restores CubeTime's defaults.
  await page.getByRole("button", { name: "Reset General Settings" }).click();
  await expect(page.getByLabel("Use Inspection", { exact: true })).not.toBeChecked();
  await expect(page.getByText("Hold Down Time: 0.50 s")).toBeVisible();
  await openSettings(page, "About");
  await expect(page.getByTestId("persist-status")).toContainText(/yes|no|unknown/);
});

test("Phase 1 settings keep their event, hold time and inspection", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("timeroni.settings.v1", JSON.stringify({ eventId: "222", nHoldMs: 300, bInspection: true }));
      sessionStorage.setItem("seeded", "1");
    }
  });
  await page.goto("/");
  await expect(page.getByTestId("session-picker")).toContainText("Session 1");
  await expect(page.getByTestId("session-picker")).toContainText("2x2");
  await openSettings(page, "General");
  await expect(page.getByLabel("Use Inspection", { exact: true })).toBeChecked();
  await expect(page.getByText("Hold Down Time: 0.30 s")).toBeVisible();
});

test.describe("prepared scramble", () => {
  // The route below must see the request (the worker would answer it from its cache).
  test.use({ serviceWorkers: "block" });

  test("the next start keeps the scramble, and the prepared one follows without waiting for cubing.js", async ({ page, context }) => {
    await openTimer(page);
    const stored = () => page.evaluate(() => localStorage.getItem("timeroni.nextScrambles.v1") ?? "");
    await expect.poll(stored, { timeout: 20_000 }).toMatch(/333/);
    const sNext = (JSON.parse(await stored()) as [string, string][])[0]?.[1] ?? "";
    const sShown = (await page.getByTestId("scramble").textContent()) ?? "";
    // cubing.js never arrives: the scrambles can only come from the store.
    await context.route("**/vendor/cubing/scramble.js", () => undefined);
    await page.reload();
    await expect(page.getByTestId("scramble")).toHaveText(sShown);
    await startSolve(page);
    await pointer(page, "pointerdown");
    await pointer(page, "pointerup");
    await expect(page.getByTestId("scramble")).toHaveText(sNext);
    expect(await stored()).not.toContain(sNext);
  });
});
