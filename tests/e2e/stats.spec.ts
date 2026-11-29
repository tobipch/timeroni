import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, openTimer, setSessionToggle } from "./helpers";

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

test("timer stats, BPA/WPA and target time", async ({ page }) => {
  await enterTimes(page, ["1000", "1200", "1100", "1300"]);
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 4");
  await expect(page.getByTestId("stat-bpa-wpa")).toHaveText("11.00 / 12.00");
  await expect(page.getByTestId("stat-ao5")).toHaveText("-");

  await enterTimes(page, ["900", "DNF"]);
  // ao5 of 12, 11, 13, 9, DNF -> 11, 12, 13 = 12.00; mean excludes the DNF.
  await expect(page.getByTestId("stat-ao5")).toHaveText("12.00");
  await expect(page.getByTestId("stat-mean")).toHaveText("11.00");
  await expect(page.getByTestId("stat-bpa-wpa")).toHaveText("11.00 / DNF");

  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByLabel("Target ao5").fill("11.50");
  await page.getByLabel("Target ao5").press("Enter");
  await expect(page.getByLabel("Target ao5")).toHaveValue("11.50");
  await page.getByRole("link", { name: "Timer" }).click();
  // Last four: DNF, 9, 13, 11 -> (x + 11 + 13) / 3 must round to <= 11.50 -> x <= 10.51
  await expect(page.getByTestId("stat-target")).toHaveText("next <= 10.51");
});

test("stats page: averages, session values, graph and calculator", async ({ page }) => {
  await enterTimes(page, ["1000", "1200", "1100", "1300", "900", "DNF", "1150+"]);
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("best-single")).toHaveText("9.00");
  await expect(page.getByTestId("current-single")).toHaveText("13.50");
  // ao5 windows: [10,12,11,13,9] 11.00; [12,11,13,9,DNF] 12.00; [11,13,9,DNF,13.5] 12.50
  await expect(page.getByTestId("best-ao5")).toHaveText("11.00");
  await expect(page.getByTestId("current-ao5")).toHaveText("12.50");
  await expect(page.getByTestId("current-mo3")).toHaveText("DNF");
  await expect(page.getByTestId("best-mo3")).toHaveText("11.00");
  await expect(page.getByTestId("current-ao12")).toHaveText("-");
  // Mean of 10, 12, 11, 13, 9, 13.5 = 68.5 / 6 = 11.4166 -> 11.42
  await expect(page.getByTestId("stats-mean")).toHaveText("11.42");
  await expect(page.getByTestId("stats-dnf")).toHaveText("1 (14.3 %)");
  await expect(page.getByTestId("histogram")).toBeVisible();

  await page.getByTestId("best-single").click();
  await expect(page.getByTestId("solve-detail")).toContainText("9.00");
  await page.getByTestId("solve-detail").getByRole("button", { name: "Done" }).click();

  const over = page.getByTestId("time-graph").locator(".u-over");
  await expect(over).toBeVisible();
  await over.click();
  await expect(page.getByTestId("solve-detail")).toBeVisible();
  await page.getByTestId("solve-detail").getByRole("button", { name: "Done" }).click();

  const calculator = page.getByTestId("average-calculator");
  for (const [i, sTime] of ["1000", "1200", "1100", "1300", "DNF"].entries()) {
    await calculator.getByLabel(`Time ${i + 1}`).fill(sTime);
  }
  await expect(page.getByTestId("calculator-result")).toHaveText("ao5 12.00 · mean DNF");
});
