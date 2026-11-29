import { expect, test } from "@playwright/test";
import { consoleProblems, expectPhase, openTimer, pointer, startSolve, swipe } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openTimer(page);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

async function solve(page: import("@playwright/test").Page) {
  await startSolve(page);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("solve-count")).not.toHaveText("Solves: 0");
}

test("swipe left: new scramble, never starts the timer", async ({ page }) => {
  const sBefore = await page.getByTestId("scramble").textContent();
  await swipe(page, "left");
  await expect(page.getByTestId("scramble")).not.toHaveText(sBefore ?? "");
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await page.waitForTimeout(400);
  await expectPhase(page, "idle");
  await expect(page.getByTestId("time")).toHaveText("0.00");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("swipe right: deletes the last solve with undo", async ({ page }) => {
  await solve(page);
  const sTime = await page.getByTestId("time").textContent();
  await swipe(page, "right");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
  await expect(page.getByTestId("time")).toHaveText("0.00");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await expect(page.getByTestId("time")).toHaveText(sTime ?? "");
  // Nothing to delete: a second swipe without a shown solve does nothing harmful.
  await swipe(page, "right");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("swipe down shows the penalty bar, swipe up and a tap hide it", async ({ page }) => {
  await solve(page);
  const bar = page.getByTestId("post-solve");
  await expect(bar).toHaveCount(0);
  await swipe(page, "down");
  await expect(bar).toBeVisible();
  await swipe(page, "up");
  await expect(bar).toHaveCount(0);
  await swipe(page, "down");
  await pointer(page, "pointerdown");
  await expect(bar).toHaveCount(0);
  await pointer(page, "pointerup");
});

test("the last solve stays shown after a reload and can be swiped away", async ({ page }) => {
  await solve(page);
  const sTime = await page.getByTestId("time").textContent();
  await page.reload();
  await expect(page.getByTestId("time")).toHaveText(sTime ?? "");
  await swipe(page, "right");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("keyboard shortcuts: + new scramble, 2 = +2, Backspace deletes", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard shortcuts are a desktop feature");
  await solve(page);
  const sScramble = await page.getByTestId("scramble").textContent();
  await page.keyboard.press("+");
  await expect(page.getByTestId("scramble")).not.toHaveText(sScramble ?? "");
  await page.keyboard.press("2");
  await expect(page.getByTestId("time")).toHaveText(/\+$/);
  await page.keyboard.press("1");
  await expect(page.getByTestId("time")).not.toHaveText(/\+$/);
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("penalty right after the stop goes to the new solve, not the previous one", async ({ page }) => {
  await solve(page);
  const sFirst = await page.getByTestId("time").textContent();
  await startSolve(page);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  // Swipe down immediately (the save may still be in flight), then +2.
  await swipe(page, "down");
  await page.getByTestId("post-solve").getByRole("button", { name: "+2" }).click();
  await expect(page.getByTestId("time")).toHaveText(/\+$/);
  await page.getByRole("link", { name: "Times" }).click();
  const items = page.getByRole("list", { name: "Solves" }).getByRole("listitem");
  await expect(items.nth(0)).toContainText("+");
  await expect(items.nth(1)).toContainText(sFirst ?? "");
  await expect(items.nth(1)).not.toContainText("+");
});
