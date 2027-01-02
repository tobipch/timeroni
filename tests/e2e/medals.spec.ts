import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, openSettings, openTimer, seedSolves, setSetting } from "./helpers";

// Sample values in the server's format, not real WCA records.
const RECORDS = {
  sCountryIso2: "CH",
  sCountryName: "Switzerland",
  sContinentName: "Europe",
  sContinentRecordName: "ER",
  events: { "333": { nr: { single: 548, average: 630 }, cr: { single: 406, average: 458 }, wr: { single: 305, average: 395 } } },
};
test.use({ serviceWorkers: "block" });

const problems = (page: Page) => consoleProblems(page).filter((s) => !/service worker registration/i.test(s));
/** 999 solves around 12 s. */
const A_TIMES = Array.from({ length: 999 }, (_, i) => 11_500 + ((i * 7919) % 1500));

async function enterTime(page: Page, sTime: string) {
  await page.getByLabel("Enter time").fill(sTime);
  await page.getByRole("button", { name: "Save time" }).click();
}

test("medals on the account page: rail, next upgrades, all medals and one with its steps", async ({ page }) => {
  // No fade-in of the sheets: its half-way colours are no finding.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/records?*", (route) => route.fulfill({ json: RECORDS }));
  await openTimer(page);
  await seedSolves(page, [...A_TIMES, 5400]);
  await setSetting(page, "Record Country", "Switzerland");
  await openSettings(page, "WCA Sync");

  const card = page.getByTestId("account-medals");
  await expect(card.getByTestId("medal-counts")).toContainText("1 Silver");
  await expect(card.getByTestId("medal-counts")).toContainText("2 Bronze");
  await expect(card.getByRole("button", { name: /^Record breaker\s?, Silver$/ })).toBeVisible();
  // The last card of the page.
  expect(await card.evaluate((el) => el.parentElement?.lastElementChild === el)).toBe(true);

  await card.getByRole("button", { name: "All medals" }).click();
  const all = page.getByTestId("medals-all");
  await expect(all.locator("[data-tier]")).toHaveCount(14);
  await expect(all.getByTestId("medal-rec")).toHaveAttribute("data-tier", "1");
  await expect(all.getByTestId("medal-n")).toHaveAttribute("data-tier", "0");
  await expect(all.getByTestId("medal-n")).toContainText("Silver: 10,000 solves");
  await expect(all.getByTestId("medal-week")).toContainText("Sign in with WCA to take part.");
  expect(await all.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const axe = async () => {
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  };
  expect(await axe()).toEqual([]);

  await all.getByTestId("medal-rec").click();
  const detail = page.getByTestId("medal-detail");
  await expect(detail).toContainText("starts higher");
  await expect(detail.getByRole("button", { name: /^Silver 1 National Record/ })).toHaveAttribute("aria-pressed", "true");
  await detail.getByRole("button", { name: /^Diamond/ }).click();
  await expect(detail.getByRole("button", { name: /^Diamond/ })).toHaveAttribute("aria-pressed", "true");
  await expect(detail.getByTestId("medal-table").locator("tbody tr").first()).toContainText("5.40");
  expect(await detail.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await axe()).toEqual([]);
  expect(problems(page)).toEqual([]);
});

test("medals on the timer: nothing by default", async ({ page }) => {
  await openTimer(page);
  await seedSolves(page, A_TIMES);
  await openSettings(page, "General");
  await expect(page.getByLabel("Show medals on timer", { exact: true })).not.toBeChecked();
  await page.getByRole("link", { name: "Timer" }).click();
  await setSetting(page, "Timer Mode", "Typing");
  await enterTime(page, "1200");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1000");
  await page.waitForTimeout(1500);
  await expect(page.getByTestId("medal-toast")).toHaveCount(0);
});

test("medals on the timer: with the setting the 1,000th solve shows it once", async ({ page }) => {
  await openTimer(page);
  await seedSolves(page, A_TIMES.slice(0, 998));
  await setSetting(page, "Timer Mode", "Typing");
  await setSetting(page, "Show medals on timer", true);
  await enterTime(page, "1200");
  await page.waitForTimeout(1500);
  await expect(page.getByTestId("medal-toast")).toHaveCount(0);
  await enterTime(page, "1200");
  const toast = page.getByTestId("medal-toast");
  await expect(toast).toContainText(/(Solves|Thousand club): Bronze/);
  await expect(toast).toContainText("And 1 more medal");
  await toast.click();
  await expect(toast).toHaveCount(0);
  await enterTime(page, "1200");
  await page.waitForTimeout(1500);
  await expect(toast).toHaveCount(0);
  expect(problems(page)).toEqual([]);
});
