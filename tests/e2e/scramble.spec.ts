import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, expectPhase, openTimer, pointer, startSolve, swipe } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openTimer(page);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

async function solve(page: Page) {
  await startSolve(page);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
}

async function longPress(page: Page) {
  const box = await page.getByTestId("scramble").boundingBox();
  if (!box) throw new Error("scramble not visible");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
}

test("tap opens the Scramble sheet with text size buttons; Done closes it", async ({ page }) => {
  const sScramble = (await page.getByTestId("scramble").textContent()) ?? "";
  await page.getByTestId("scramble").click();
  const sheet = page.getByRole("dialog", { name: "Scramble", exact: true });
  await expect(sheet.getByTestId("scramble-sheet-text")).toHaveText(sScramble);
  const nBefore = await sheet.getByTestId("scramble-sheet-text").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  await sheet.getByRole("button", { name: "Larger text" }).click();
  const nAfter = await sheet.getByTestId("scramble-sheet-text").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(nAfter).toBeGreaterThan(nBefore);
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(sheet).toBeHidden();
});

test("long press: lock keeps the scramble across solves; swipe right asks to unlock", async ({ page }) => {
  const scramble = page.getByTestId("scramble");
  const sScramble = (await scramble.textContent()) ?? "";
  await longPress(page);
  const menu = page.getByRole("dialog", { name: "Scramble options" });
  // The long press opens the menu only, not the sheet.
  await expect(page.getByRole("dialog", { name: "Scramble", exact: true })).toBeHidden();
  await menu.getByRole("button", { name: "Lock Scramble" }).click();
  // The menu fades out (sheet motion) before it is gone.
  await expect(menu).toBeHidden();
  await expect(page.getByRole("button", { name: "Unlock scramble" })).toBeVisible();

  await solve(page);
  await page.waitForTimeout(300);
  await expect(scramble).toHaveText(sScramble);

  const dialog = page.getByRole("dialog", { name: "Unlock scramble?" });
  await swipe(page, "right");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(scramble).toHaveText(sScramble);
  await swipe(page, "right");
  await dialog.getByRole("button", { name: "Unlock!" }).click();
  await expect(scramble).not.toHaveText(sScramble);
  await expect(page.getByRole("button", { name: "Unlock scramble" })).toHaveCount(0);
});

test("right click menu: Copy Scramble writes the scramble to the clipboard", async ({ page, browserName, context }) => {
  test.skip(browserName !== "chromium", "clipboard permissions are Chromium-only in Playwright");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const sScramble = (await page.getByTestId("scramble").textContent()) ?? "";
  await page.getByTestId("scramble").click({ button: "right" });
  const menu = page.getByRole("dialog", { name: "Scramble options" });
  await menu.getByRole("button", { name: "Copy Scramble" }).click();
  await expect(menu).toBeHidden();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(sScramble);
});
