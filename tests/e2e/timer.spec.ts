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

test("post-solve actions: +2, DNF, delete after confirmation", async ({ page }) => {
  await startSolve(page);
  const nStop = await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  const sTime = await page.getByTestId("time").textContent();
  expect(nStop).toBeGreaterThan(0);

  // The action bar is hidden until the user swipes down (as in CubeTime).
  const actions = page.getByTestId("post-solve");
  await expect(actions).toHaveCount(0);
  await swipe(page, "down");
  await actions.getByRole("button", { name: "+2" }).click();
  await expect(page.getByTestId("time")).toHaveText(/\+$/);
  await actions.getByRole("button", { name: "DNF" }).click();
  await expect(page.getByTestId("time")).toHaveText("DNF");
  await actions.getByRole("button", { name: "DNF" }).click();
  await expect(page.getByTestId("time")).toHaveText(sTime ?? "");

  await actions.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog", { name: "Delete solve?" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
  await expect(actions).toHaveCount(0);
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
