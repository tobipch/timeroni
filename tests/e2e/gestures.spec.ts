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

test("swipe right: new scramble, never starts the timer", async ({ page }) => {
  const sBefore = await page.getByTestId("scramble").textContent();
  await swipe(page, "right");
  await expect(page.getByTestId("scramble")).not.toHaveText(sBefore ?? "");
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await page.waitForTimeout(400);
  await expectPhase(page, "idle");
  await expect(page.getByTestId("time")).toHaveText("0.000");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("swipe left: asks, then deletes the shown solve (kept in the trash)", async ({ page }) => {
  await solve(page);
  const sTime = await page.getByTestId("time").textContent();
  const dialog = page.getByRole("dialog", { name: "Delete solve?" });

  await swipe(page, "left");
  await expect(dialog).toContainText("Are you sure you want to delete this solve?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await expect(page.getByTestId("time")).toHaveText(sTime ?? "");

  await swipe(page, "left");
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
  await expect(page.getByTestId("time")).toHaveText("0.000");
  // Nothing shown any more: another swipe asks nothing.
  await swipe(page, "left");
  await expect(dialog).toBeHidden();
  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByRole("button", { name: "Trash (1)" })).toBeVisible();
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
  await swipe(page, "left");
  await page.getByRole("dialog", { name: "Delete solve?" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("keyboard shortcuts: + new scramble, 2 = +2, Backspace deletes without asking", async ({ page, isMobile }) => {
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
