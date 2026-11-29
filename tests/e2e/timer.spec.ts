import { expect, test } from "@playwright/test";
import { consoleProblems, expectPhase, format, openTimer, pointer, setSessionToggle, startSolve, swipe } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openTimer(page);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

test("hold too short does not start", async ({ page }) => {
  await pointer(page, "pointerdown");
  await expectPhase(page, "holding");
  await page.waitForTimeout(100);
  await pointer(page, "pointerup");
  await expectPhase(page, "idle");
  await page.waitForTimeout(300);
  await expectPhase(page, "idle");
  await expect(page.getByTestId("time")).toHaveText("0.000");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("hold long enough starts, tap stops with the exact timestamp difference", async ({ page }) => {
  const sScramble = await page.getByTestId("scramble").textContent();
  const nStart = await startSolve(page);
  await expect(page.getByTestId("time")).not.toHaveText("0.000");
  await page.waitForTimeout(500);
  const nStop = await pointer(page, "pointerdown");
  await expectPhase(page, "stopped");
  const sExpected = format(nStop - nStart);
  await expect(page.getByTestId("time")).toHaveText(sExpected);
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await expect(page.getByRole("status").filter({ hasText: "Time:" })).toHaveText(`Time: ${sExpected}`);
  // The next scramble is shown after the solve.
  await expect(page.getByTestId("scramble")).not.toHaveText(sScramble ?? "");
});

test("stop guard: holding after the stop does not restart", async ({ page }) => {
  await startSolve(page);
  await pointer(page, "pointerdown");
  await expectPhase(page, "stopped");
  await page.waitForTimeout(600);
  await expectPhase(page, "stopped");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await page.waitForTimeout(200);
  await expectPhase(page, "result");
});

test("second finger stops a running timer; second finger aborts a hold", async ({ page }) => {
  await startSolve(page);
  await pointer(page, "pointerdown", 2);
  await expectPhase(page, "stopped");
  await pointer(page, "pointerup", 2);
  await expectPhase(page, "result");

  await pointer(page, "pointerdown", 1);
  await pointer(page, "pointerdown", 2);
  await expectPhase(page, "idle");
  await page.waitForTimeout(400);
  await expectPhase(page, "idle");
  await pointer(page, "pointerup", 1);
  await pointer(page, "pointerup", 2);
  await expectPhase(page, "idle");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
});

test("pointercancel aborts a hold", async ({ page }) => {
  await pointer(page, "pointerdown");
  await pointer(page, "pointercancel");
  await expectPhase(page, "idle");
});

test("time stays correct after the page goes to the background", async ({ page }) => {
  const nStart = await startSolve(page);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expectPhase(page, "running");
  const nStop = await pointer(page, "pointerdown");
  expect(nStop - nStart).toBeGreaterThan(1200);
  await expect(page.getByTestId("time")).toHaveText(format(nStop - nStart));
  await pointer(page, "pointerup");
});

test("penalty bar: +2, DNF, OK (as in CubeTime, no delete or comment in the bar)", async ({ page }) => {
  await startSolve(page);
  const nStop = await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  const sTime = await page.getByTestId("time").textContent();
  expect(nStop).toBeGreaterThan(0);

  // The bar is hidden until the user swipes down (as in CubeTime).
  const bar = page.getByTestId("post-solve");
  await expect(bar).toHaveCount(0);
  await swipe(page, "down");
  await bar.getByRole("button", { name: "+2" }).click();
  await expect(page.getByTestId("time")).toHaveText(/\+$/);
  await bar.getByRole("button", { name: "DNF" }).click();
  await expect(page.getByTestId("time")).toHaveText("DNF");
  await bar.getByRole("button", { name: "OK" }).click();
  await expect(page.getByTestId("time")).toHaveText(sTime ?? "");
  await expect(bar.getByRole("button", { name: "Delete" })).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Comment" })).toHaveCount(0);
});

test('penalty bar "+": type a time in timer mode', async ({ page }) => {
  // Without any solve the bar offers only "+".
  await swipe(page, "down");
  const bar = page.getByTestId("post-solve");
  await expect(bar.getByRole("button", { name: "+2" })).toHaveCount(0);
  await bar.getByRole("button", { name: "Add time" }).click();
  const input = bar.getByLabel("Add time");
  await expect(input).toBeFocused();
  await expect(bar.getByRole("button", { name: "Done" })).toBeDisabled();
  await input.fill("12a");
  await bar.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Not a valid time" })).toBeVisible();
  await input.fill("12.345");
  await bar.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await expect(page.getByTestId("time")).toHaveText("12.345");
  // The bar stays open with the penalties for the typed solve.
  await bar.getByRole("button", { name: "+2" }).click();
  await expect(page.getByTestId("time")).toHaveText("14.345+");
});

test("inspection: tap starts inspection, hold-to-start follows", async ({ page }) => {
  await setSessionToggle(page, "WCA inspection (15 s)", true);

  await pointer(page, "pointerdown");
  await expectPhase(page, "inspecting");
  await pointer(page, "pointerup");
  await expect(page.getByTestId("time")).toHaveText("0");
  await expect(page.getByTestId("time")).toHaveText("1", { timeout: 3000 });
  await startSolve(page);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
});

test("inspection: Cancel under the time ends the inspection", async ({ page }) => {
  await setSessionToggle(page, "WCA inspection (15 s)", true);
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  await expect(cancel).toBeHidden();
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "inspecting");
  await cancel.click();
  await expectPhase(page, "idle");
  await expect(cancel).toBeHidden();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});
