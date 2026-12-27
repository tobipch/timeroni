import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, expectPhase, openSettings, openTimer, pointer, seedSolves } from "./helpers";

// The service worker would pass the faked API answers on past page.route (WebKit).
test.use({ serviceWorkers: "block" });

const N_DAY_MS = 86_400_000;
const key = (nDaysAgo: number) => new Date(Date.now() - nDaysAgo * N_DAY_MS).toISOString().slice(0, 10);
const NONE = { nr: {}, cr: {}, wr: {} };

/** Signed in, with official PRs of a competition a week ago; returns the calls for the PRs. */
async function mockWca(page: Page): Promise<string[]> {
  const aCalls: string[] = [];
  await page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: { id: "1", name: "Cuber", image: null, wcaId: "2020TEST01" } } }));
  await page.route("**/api/sync", (route) => route.fulfill({ status: 503, json: {} }));
  await page.route("**/api/records?*", (route) =>
    route.fulfill({
      json: { sCountryIso2: "CH", sCountryName: "Switzerland", sContinentName: "Europe", sContinentRecordName: "ER", events: { "333": NONE }, personal: { "333": { single: 941, average: 1105 } } },
    }),
  );
  const competition = { sCompetition: "Test Open 2026", sStart: key(7), sEnd: key(7) };
  await page.route("**/api/records/prs?*", (route) => {
    aCalls.push(route.request().url());
    return route.fulfill({
      json: {
        aPrs: [
          { sEvent: "333", kind: "single", nValue: 941, previous: { nValue: 1020, sDate: key(200) }, ...competition },
          { sEvent: "333", kind: "average", nValue: 1105, ...competition },
          { sEvent: "222", kind: "single", nValue: 200, ...competition },
        ],
      },
    });
  });
  return aCalls;
}

test("a new official PR in a practised event: congratulation once, then on the account page", async ({ page }) => {
  const aCalls = await mockWca(page);
  await openTimer(page);
  // 40 solves from 9.0 to 12.9 on four days before the competition; nothing in 2x2.
  await seedSolves(page, Array.from({ length: 40 }, (_, i) => 9000 + ((i * 7) % 40) * 100), 40, Array.from({ length: 40 }, (_, i) => Date.now() - (10 + (i % 4)) * N_DAY_MS + i * 1000));

  const popup = page.getByRole("dialog", { name: "Congratulations!" });
  await expect(popup).toBeVisible({ timeout: 15_000 });
  await expect(popup).toContainText("Two new official PRs in 3x3 at Test Open 2026");
  await expect(popup.getByTestId("official-single")).toContainText("9.41");
  await expect(popup.getByTestId("official-single")).toContainText("0.79 faster than 10.20");
  await expect(popup.getByTestId("official-average")).toContainText("Your first official average");
  await expect(popup.getByTestId("official-practice")).toContainText("40 solves on 4 of the 30 days before");
  await expect(popup.getByTestId("official-home-single")).toContainText("87%of your solves");
  // 2x2 was not practised.
  await expect(popup.getByRole("group", { name: "Event" })).toHaveCount(0);
  await expect(page.getByTestId("confetti")).toHaveCount(0, { timeout: 10_000 });
  expect((await new AxeBuilder({ page }).include("[data-testid=official-pr]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);
  await popup.getByRole("button", { name: "Back to cubing" }).click();
  await expect(popup).toBeHidden();
  await pointer(page, "pointerdown");
  await expectPhase(page, "ready");
  await pointer(page, "pointercancel");

  // Not again after a restart, and the WCA is not asked again.
  await page.reload();
  await expectPhase(page, "idle");
  await page.waitForTimeout(2500);
  await expect(popup).toBeHidden();
  expect(aCalls).toHaveLength(1);

  await openSettings(page, "WCA Sync");
  await page.getByTestId("official-pr-card").click();
  await expect(popup).toBeVisible();
  await popup.getByRole("button", { name: "Done" }).click();
  await expect(popup).toBeHidden();
  expect(consoleProblems(page).filter((s) => !/service worker registration|503/i.test(s))).toEqual([]);
});

test("no congratulation without practice", async ({ page }) => {
  const aCalls = await mockWca(page);
  await openTimer(page);
  await expect.poll(() => aCalls.length).toBe(1);
  await page.waitForTimeout(2500);
  await expect(page.getByTestId("official-pr")).toHaveCount(0);
});
