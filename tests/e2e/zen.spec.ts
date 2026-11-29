import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, expectPhase, openTimer, pointer, setSessionToggle, startSolve } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openTimer(page);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

async function setGlobalToggle(page: Page, sLabel: string, bOn: boolean) {
  await page.getByRole("link", { name: "Settings" }).click();
  const toggle = page.getByLabel(sLabel);
  if ((await toggle.isChecked()) !== bOn) await toggle.click();
  await expect(toggle).toBeChecked({ checked: bOn });
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
}

test("zen mode hides everything but the time; the close button ends it", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Zen Mode" })).toHaveCount(0);
  await setGlobalToggle(page, "Show zen mode button", true);
  await page.getByRole("button", { name: "Zen Mode" }).click();
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav).toBeHidden();
  await expect(page.getByTestId("scramble")).toBeHidden();
  await expect(page.getByTestId("session-pill")).toBeHidden();
  await expect(page.getByTestId("time")).toBeVisible();

  // Timing works as usual in zen mode.
  await startSolve(page);
  await expect(page.getByRole("button", { name: "Exit zen mode" })).toBeHidden();
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");

  await page.getByRole("button", { name: "Exit zen mode" }).click();
  await expect(nav).toBeVisible();
  await expect(page.getByTestId("scramble")).toBeVisible();
});

test("confetti on a new best single (ties count), not on slower solves, off by setting", async ({ page }) => {
  await setSessionToggle(page, "Manual time entry", true);
  const confetti = page.getByTestId("confetti");
  const enter = async (sTime: string) => {
    await page.getByLabel("Enter time").fill(sTime);
    await page.getByRole("button", { name: "Save time" }).click();
  };
  await enter("1000");
  await expect(confetti).toHaveCount(1);
  await expect(confetti).toHaveCount(0, { timeout: 5000 });
  await enter("1200");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 2");
  await page.waitForTimeout(300);
  await expect(confetti).toHaveCount(0);
  await enter("1000");
  await expect(confetti).toHaveCount(1);
  await expect(confetti).toHaveCount(0, { timeout: 5000 });

  await setGlobalToggle(page, "Show Confetti", false);
  await enter("900");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 4");
  await page.waitForTimeout(300);
  await expect(confetti).toHaveCount(0);
});
