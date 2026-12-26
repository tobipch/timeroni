import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { consoleProblems, openSettings, openTimer, seedSolves } from "./helpers";

test("account overview: numbers over the solves, flames, days, clock and bests", async ({ page }) => {
  await openTimer(page);
  // Yesterday evening: 20 s, then 4 faster than the mean of their moment, then a slow one.
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const nStart = yesterday.setHours(20, 0, 0, 0);
  const aTimes = [20000, 14000, 13000, 12000, 11000, 19000];
  await seedSolves(page, aTimes, aTimes.length, aTimes.map((_, i) => nStart + i * 60_000));
  await openSettings(page, "WCA Sync");

  await expect(page.getByTestId("account-name")).toHaveText("Your cubing");
  await expect(page.getByTestId("account-total")).toHaveText("6");
  await expect(page.getByTestId("account-hero")).toContainText("solves on 1 day");
  await expect(page.getByTestId("account-hero").locator("dl")).toContainText("24");
  await expect(page.getByTestId("account-day-streak")).toHaveText("1");
  // 14 (mean 17), 13 (15.7), 12 (14.75: the 14 stays under it), 11 (mean 14.0: the 14 is not faster any more).
  await expect(page.getByTestId("account-flame-count")).toHaveText("3");
  await expect(page.getByTestId("account-flames")).toContainText("Best tier: 1 flame. Next: 2 flames from 6 in a row.");

  const days = page.getByTestId("account-days");
  await expect(days.getByTestId("account-day")).toContainText("no solves");
  if (yesterday.getFullYear() === new Date().getFullYear()) {
    await days.locator('[aria-label*=": 6 solves"]').click();
    await expect(days.getByTestId("account-day")).toContainText("6 solves, 1 min with the timer running");
  }

  const clock = page.getByRole("slider", { name: "Hour of the day" });
  await expect(clock).toHaveAttribute("aria-valuetext", "20:00, 6 solves");
  await clock.press("ArrowRight");
  await expect(clock).toHaveAttribute("aria-valuetext", "21:00, 0 solves");

  await expect(page.getByTestId("account-events").getByRole("button", { name: "3x3" })).toHaveAttribute("aria-pressed", "true");
  const bests = page.getByTestId("account-bests");
  await expect(bests).toContainText("Single11.000");
  await expect(bests).toContainText("ao513.000");
  await expect(bests).toContainText("sub 12");

  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  // The page itself never scrolls sideways.
  expect(await page.locator(".page-pad").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(consoleProblems(page)).toEqual([]);
});

test("account overview without solves shows the sign-in card and no statistics", async ({ page }) => {
  await openTimer(page);
  await openSettings(page, "WCA Sync");
  await expect(page.getByTestId("account-total")).toHaveText("0");
  await expect(page.getByTestId("account-card")).toBeVisible();
  await expect(page.getByTestId("account-stats")).toHaveCount(0);
});

test.describe("signed in", () => {
  // The service worker would pass the faked /api/account on past page.route (WebKit).
  test.use({ serviceWorkers: "block" });

  test("account overview signed in: name, WCA ID and the official single", async ({ page }) => {
    await page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: { id: "1", name: "Cuber", image: null, wcaId: "2020TEST01" } } }));
    await page.route("**/api/sync", (route) => route.fulfill({ status: 503, json: {} }));
    const none = { nr: {}, cr: {}, wr: {} };
    await page.route("**/api/records?*", (route) =>
      route.fulfill({ json: { sCountryIso2: "CH", sCountryName: "Switzerland", sContinentName: "Europe", sContinentRecordName: "ER", events: { "333": none }, personal: { "333": { single: 1250 } } } }),
    );
    await openTimer(page);
    await seedSolves(page, [20000, 12000, 12500, 11000]);
    await openSettings(page, "WCA Sync");
    await expect(page.getByTestId("account-hero")).toContainText("Cuber");
    await expect(page.getByTestId("account-hero")).toContainText("2020TEST01");
    await expect(page.getByTestId("account-official")).toHaveText("Your official WCA single is 12.50. You beat it at home 2 times.");
  });
});
