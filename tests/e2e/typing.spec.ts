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

test("computer: the last times stand beside it with their averages, a click opens the solve", async ({ page, isMobile }) => {
  test.skip(isMobile, "wide screens only");
  for (const sTime of ["1000", "1100", "1200", "1300", "1400"]) {
    await page.keyboard.type(sTime);
    await page.keyboard.press("Enter");
  }
  const list = page.getByRole("complementary", { name: "Last times" });
  await expect(list.getByRole("listitem").first()).toHaveText("514.00012.000");
  await list.getByRole("button").first().click();
  await expect(page.getByRole("dialog")).toContainText("14.000");
});

test("phone: the app's own keys type, change and save a time", async ({ page, isMobile }) => {
  test.skip(!isMobile, "touch only");
  const pad = page.getByTestId("typing-pad");
  const key = (sName: string) => pad.getByRole("button", { name: sName, exact: true });
  const typed = page.getByTestId("typed-time");
  const time = page.getByTestId("time");
  await expect(key("Save time")).toBeDisabled();
  for (const s of ["1", "2", "8", "9"]) await key(s).tap();
  await key("Delete digit").tap();
  await key("7").tap();
  await expect(typed).toHaveText("12.87");
  // +2 belongs to the typed time, a second tap takes it back.
  await key("+2").tap();
  await expect(typed).toHaveText("12.87+");
  await key("+2").tap();
  await key("Save time").tap();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await expect(time).toHaveText("12.870");
  await expect(typed).toHaveCount(0);
  // Nothing typed: the keys change the time on the screen.
  await key("+2").tap();
  await expect(time).toHaveText("14.870+");
  await key("DNF").tap();
  await expect(time).toHaveText("DNF");
  await key("DNF").tap();
  await expect(time).toHaveText("12.870");
  // A DNF keeps its time.
  for (const s of ["1", "5", "0", "0", "DNF", "Save time"]) await key(s).tap();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 2");
  await expect(page.getByTestId("dnf-time")).toHaveText("(15.000)");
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
