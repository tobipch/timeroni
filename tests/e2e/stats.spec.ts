import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, createSession, openTimer, setSessionToggle } from "./helpers";

async function enterTimes(page: Page, aTimes: string[]) {
  const input = page.getByLabel("Enter time");
  for (const sTime of aTimes) {
    await input.fill(sTime);
    await page.getByRole("button", { name: "Save time" }).click();
  }
}

test.beforeEach(async ({ page }) => {
  await openTimer(page);
  await setSessionToggle(page, "Manual time entry", true);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

test("timer stats card: ao5 and mean", async ({ page }) => {
  await enterTimes(page, ["1000", "1200", "1100", "1300"]);
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 4");
  await expect(page.getByTestId("stat-ao5")).toHaveText("-");
  await enterTimes(page, ["900", "DNF"]);
  // ao5 of 12, 11, 13, 9, DNF -> 11, 12, 13 = 12.00; mean excludes the DNF.
  await expect(page.getByTestId("stat-ao5")).toHaveText("12.000");
  await expect(page.getByTestId("stat-mean")).toHaveText("11.000");
  await expect(page.getByTestId("stat-ao12")).toHaveText("-");
});

test("Times Displayed To: 2 d.p. truncates singles and rounds averages", async ({ page }) => {
  await enterTimes(page, ["10.005", "10.006", "10.007", "10.008", "10.009"]);
  await expect(page.getByTestId("time")).toHaveText("10.009");
  await expect(page.getByTestId("stat-ao5")).toHaveText("10.007");
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByLabel("Times Displayed To").selectOption("2");
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("time")).toHaveText("10.00");
  await expect(page.getByTestId("stat-ao5")).toHaveText("10.01");
  await page.reload();
  await expect(page.getByTestId("stat-ao5")).toHaveText("10.01");
});

test("comp sim: SOLVE n and target in the header; card shows BPA, WPA and the time to reach the target", async ({ page }) => {
  await createSession(page, "Comp", "Comp sim");
  await setSessionToggle(page, "Manual time entry", true);
  const pill = page.getByTestId("session-pill");
  const target = pill.getByLabel("Target ao5");
  await target.fill("11.50");
  await target.press("Enter");
  await expect(target).toHaveValue("11.500");
  await expect(pill.getByTestId("compsim-solve")).toHaveText("SOLVE 1");
  await expect(page.getByTestId("stat-target")).toHaveText("...");

  await enterTimes(page, ["1000", "1200", "1100", "1300"]);
  await expect(page.getByTestId("stat-bpa")).toHaveText("11.000");
  await expect(page.getByTestId("stat-wpa")).toHaveText("12.000");
  // (x + 11 + 12) / 3 <= 11.500 -> x <= 11.500
  await expect(page.getByTestId("stat-target")).toHaveText("11.500");
  await expect(pill.getByTestId("compsim-solve")).toHaveText("SOLVE 5");
  await target.fill("12.50");
  await target.press("Enter");
  await expect(page.getByTestId("stat-target")).toHaveText("Guaranteed");
  await target.fill("10.50");
  await target.press("Enter");
  await expect(page.getByTestId("stat-target")).toHaveText("Not Possible");
  // The same target is shown in Settings.
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByLabel("Target ao5")).toHaveValue("10.500");
  await page.getByRole("link", { name: "Timer" }).click();

  await enterTimes(page, ["900"]);
  await expect(page.getByTestId("round-info")).toHaveText(/Round 1 . Ao5 11\.000/);
  await expect(pill.getByTestId("compsim-solve")).toHaveText("SOLVE 1");
  await expect(page.getByTestId("stat-bpa")).toHaveText("...");
});

test("stats page: averages, session values, graph; calculator in settings", async ({ page }) => {
  await enterTimes(page, ["1000", "1200", "1100", "1300", "900", "DNF", "1150+"]);
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("best-single")).toHaveText("9.000");
  await expect(page.getByTestId("current-single")).toHaveText("13.500");
  // ao5 windows: [10,12,11,13,9] 11.00; [12,11,13,9,DNF] 12.00; [11,13,9,DNF,13.5] 12.50
  await expect(page.getByTestId("best-ao5")).toHaveText("11.000");
  await expect(page.getByTestId("current-ao5")).toHaveText("12.500");
  await expect(page.getByTestId("current-mo3")).toHaveText("DNF");
  await expect(page.getByTestId("best-mo3")).toHaveText("11.000");
  await expect(page.getByTestId("current-ao12")).toHaveText("-");
  // Mean of 10, 12, 11, 13, 9, 13.5 = 68.5 / 6 = 11.41666 -> 11.417
  await expect(page.getByTestId("stats-mean")).toHaveText("11.417");
  await expect(page.getByTestId("stats-dnf")).toHaveText("1 (14.3 %)");
  await expect(page.getByTestId("histogram")).toBeVisible();

  await page.getByTestId("best-single").click();
  await expect(page.getByTestId("solve-detail")).toContainText("9.000");
  await page.getByTestId("solve-detail").getByRole("button", { name: "Done" }).click();

  const over = page.getByTestId("time-graph").locator(".u-over");
  await expect(over).toBeVisible();
  await over.click();
  await expect(page.getByTestId("solve-detail")).toBeVisible();
  await page.getByTestId("solve-detail").getByRole("button", { name: "Done" }).click();

  // The average calculator lives in Settings > Tools.
  await page.getByRole("link", { name: "Settings" }).click();
  const calculator = page.getByTestId("average-calculator");
  for (const [i, sTime] of ["1000", "1200", "1100", "1300", "DNF"].entries()) {
    await calculator.getByLabel(`Time ${i + 1}`).fill(sTime);
  }
  await expect(page.getByTestId("calculator-result")).toHaveText("ao5 12.000 · mean DNF");
});

test("stats page works with a single solve and with only DNFs", async ({ page }) => {
  await enterTimes(page, ["26"]);
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("best-single")).toHaveText("0.260");
  await expect(page.getByTestId("time-graph").locator("canvas")).toBeVisible();
  await expect(page.getByTestId("histogram")).toBeVisible();

  await page.getByRole("link", { name: "Timer" }).click();
  await enterTimes(page, ["DNF"]);
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("stats-dnf")).toHaveText("1 (50.0 %)");
  await expect(page.getByTestId("time-graph").locator("canvas")).toBeVisible();
  // afterEach checks that no error reached the console.
});
