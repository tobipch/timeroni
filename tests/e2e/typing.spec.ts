import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, openTimer, setSetting } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openTimer(page);
  await setSetting(page, "Timer Mode", "Typing");
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

const field = (page: Page) => page.getByLabel("Enter time");

/** A horizontal swipe from the time, where a hold would start in timer mode. */
async function swipeTyping(page: Page, nDx: number): Promise<void> {
  await page.getByTestId("time").evaluate((el, nDelta) => {
    const fire = (type: string, nX: number) =>
      el.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, bubbles: true, cancelable: true, clientX: nX, clientY: 300 }));
    fire("pointerdown", 200);
    fire("pointermove", 200 + nDelta / 2);
    fire("pointerup", 200 + nDelta);
  }, nDx);
}

test("computer: a time can be typed from the start, after Save time and after a penalty", async ({ page, isMobile }) => {
  test.skip(isMobile, "iOS and Android open their keyboard only from a tap");
  await page.reload();
  await expect(field(page)).toBeFocused();
  await page.keyboard.type("1234");
  await page.getByRole("button", { name: "Save time" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await expect(field(page)).toBeFocused();
  await page.getByTestId("post-solve").getByRole("button", { name: "+2" }).click();
  await expect(page.getByTestId("time")).toContainText("14.340");
  // The focus is somewhere else: the digits still arrive, all of them.
  await field(page).blur();
  await page.keyboard.type("1500");
  await expect(field(page)).toHaveValue("1500");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 2");
});

test("phone: a tap beside the field opens it, Save time keeps it open", async ({ page, isMobile }) => {
  test.skip(!isMobile, "touch only");
  await expect(field(page)).not.toBeFocused();
  await page.getByTestId("time").tap();
  await expect(field(page)).toBeFocused();
  await field(page).fill("1234");
  await page.getByRole("button", { name: "Save time" }).tap();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await expect(field(page)).toBeFocused();
  // A typed time and a tap beside it: saved once, ready for the next one.
  await field(page).fill("1300");
  await page.getByTestId("time").tap();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 2");
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue("");
});

test("swipes: right gives a new scramble, left deletes after the prompt", async ({ page }) => {
  const scramble = page.getByTestId("scramble");
  await expect(scramble).not.toHaveText(/Generating/, { timeout: 20_000 });
  const sBefore = (await scramble.textContent()) ?? "";
  await swipeTyping(page, 90);
  await expect(scramble).not.toHaveText(sBefore);
  await field(page).fill("1234");
  await field(page).press("Enter");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await swipeTyping(page, -90);
  const dialog = page.getByRole("dialog", { name: "Delete solve?" });
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
  await expect(page.getByTestId("time")).toHaveText("0.000");
});
