import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, expectPhase, openSettings, openTimer, pointer, seedSolves, setSetting, startSolve, swipe } from "./helpers";

// Record crowns: /api/records is mocked (sample values in the server's format, not real WCA records).
const RECORDS = {
  sCountryIso2: "CH",
  sCountryName: "Switzerland",
  sContinentName: "Europe",
  sContinentRecordName: "ER",
  events: { "333": { nr: { single: 548, average: 630 }, cr: { single: 406, average: 458 }, wr: { single: 305, average: 395 } } },
};

// WebKit does not route requests of pages a service worker controls: the mock needs it off.
test.use({ serviceWorkers: "block" });

async function enterTimes(page: Page, aTimes: string[]) {
  const input = page.getByLabel("Enter time");
  for (const sTime of aTimes) {
    await input.fill(sTime);
    await page.getByRole("button", { name: "Save time" }).click();
  }
}

test("record crowns: NR / CR / WR crown and pop-up on the timer, nothing in Times or Stats", async ({ page }) => {
  const aQueries: string[] = [];
  await page.route("**/api/records?*", (route) => {
    aQueries.push(new URL(route.request().url()).search);
    return route.fulfill({ json: RECORDS });
  });
  await openTimer(page);
  await setSetting(page, "Timer Mode", "Typing");
  await setSetting(page, "Record Country", "Switzerland");
  await expect.poll(() => aQueries).toContain("?country=CH");
  await openSettings(page, "General");
  await expect(page.getByTestId("records-info")).toContainText("Records of Switzerland, updated today.");
  await page.getByRole("link", { name: "Timer" }).click();

  await enterTimes(page, ["700", "650"]);
  await expect(page.getByTestId("record-toast")).toHaveCount(0);
  await expect(page.getByTestId("record-crown-single")).toHaveCount(0);

  // 5.21 is under the NR 5.48: green crown above the time (instead of the PB crown) and the pop-up.
  await enterTimes(page, ["521"]);
  await expect(page.getByTestId("record-crown-single")).toHaveAttribute("data-tier", "nr");
  await expect(page.getByTestId("best-single-crown")).toHaveCount(0);
  await expect(page.getByTestId("record-toast")).toHaveAttribute("data-tier", "nr");
  await expect(page.getByTestId("record-line-single")).toHaveText("Single 5.210 \u00b7 Switzerland NR 5.48");
  await page.getByTestId("record-toast").click();
  await expect(page.getByTestId("record-toast")).toHaveCount(0);

  // A tie with the ER counts; then a WR single completes an Ao5 under the NR.
  await enterTimes(page, ["406"]);
  await expect(page.getByTestId("record-crown-single")).toHaveAttribute("data-tier", "cr");
  await enterTimes(page, ["300"]);
  await expect(page.getByTestId("record-toast")).toHaveAttribute("data-tier", "wr");
  await expect(page.getByTestId("record-toast")).toContainText("World Record");
  await expect(page.getByTestId("record-line-average")).toHaveText("Ao5 5.257 \u00b7 Switzerland NR 6.30");
  await expect(page.getByTestId("record-crown-stat-ao5")).toHaveAttribute("data-tier", "nr");

  // Not in the times list or the Stats tab (user request).
  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByRole("button", { name: /^3\.000(, PR \d+)?$/ })).toBeVisible();
  await expect(page.locator(".record-crown")).toHaveCount(0);
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("best-single")).toHaveText("3.000");
  await expect(page.locator(".record-crown")).toHaveCount(0);

  // Turned off: no crowns at all.
  await setSetting(page, "Record Crowns", false);
  await expect(page.getByTestId("record-crown-single")).toHaveCount(0);
  await expect(page.getByTestId("record-crown-stat-ao5")).toHaveCount(0);
  // Service workers are blocked so the route mock applies: their registration errors are expected here.
  expect(consoleProblems(page).filter((s) => !/service worker registration/i.test(s))).toEqual([]);
});

test("record crowns: a practice scramble type gives no record", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/api/records?*", (route) => route.fulfill({ json: RECORDS }));
  await openTimer(page);
  await setSetting(page, "Timer Mode", "Typing");
  await setSetting(page, "Record Country", "Switzerland");
  await page.getByRole("link", { name: "Timer" }).click();
  await page.getByTestId("scramble-type").click();
  await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: /^Edges only/ }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("Edges only");
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 60_000 });

  // 3.00 would be a WR single, and five of them a WR Ao5: not with edges-only scrambles (user request).
  await enterTimes(page, ["300", "300", "300", "300", "300"]);
  await expect(page.getByTestId("best-single-crown")).toBeVisible();
  await expect(page.getByTestId("record-crown-single")).toHaveCount(0);
  await expect(page.getByTestId("record-crown-stat-ao5")).toHaveCount(0);
  await expect(page.getByTestId("record-toast")).toHaveCount(0);
});

test("record crowns: deleting the record solve hides the pop-up at once", async ({ page }) => {
  await page.route("**/api/records?*", (route) => route.fulfill({ json: RECORDS }));
  await openTimer(page);
  await setSetting(page, "Record Country", "Switzerland");
  await page.getByRole("link", { name: "Timer" }).click();
  // A synthetic solve takes milliseconds: a WR single.
  await startSolve(page);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("record-toast")).toHaveAttribute("data-tier", "wr");
  await swipe(page, "left");
  await page.getByRole("dialog", { name: "Delete solve?" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
  // Well before the pop-up's own 5 s.
  await expect(page.getByTestId("record-toast")).toHaveCount(0, { timeout: 1000 });
  await expect(page.getByTestId("record-crown-single")).toHaveCount(0);
});

const signIn = (page: Page, sWcaId: string | null) =>
  page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: sWcaId ? { id: "1", name: "Me", image: null, wcaId: sWcaId, bAdmin: false } : null } }));

test("PR crowns: a time under the own WCA PR gets a purple crown, also next to a new PB", async ({ page }) => {
  await signIn(page, "2020TEST01");
  await page.route("**/api/sync", (route) => route.fulfill({ status: 503, json: {} }));
  const aQueries: string[] = [];
  await page.route("**/api/records?*", (route) => {
    aQueries.push(new URL(route.request().url()).search);
    return route.fulfill({ json: { ...RECORDS, personal: { "333": { single: 980, average: 1000 } } } });
  });
  await openTimer(page);
  await setSetting(page, "Timer Mode", "Typing");
  await expect.poll(() => aQueries).toContain("?wca=2020TEST01");
  await page.getByRole("link", { name: "Timer" }).click();

  // Equal to the PR is not under it.
  await enterTimes(page, ["980"]);
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await expect(page.getByTestId("record-crown-single")).toHaveCount(0);
  await enterTimes(page, ["950"]);
  await expect(page.getByTestId("record-crown-single")).toHaveAttribute("data-tier", "pr");
  await expect(page.getByTestId("record-toast")).toContainText("Under your PR!");
  await expect(page.getByTestId("record-line-single")).toHaveText("Single 9.500 \u00b7 WCA PR 9.80");
  await page.getByTestId("record-toast").click();
  // Under the PR but not the session's best: the crown, no pop-up.
  await enterTimes(page, ["970"]);
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 3");
  await expect(page.getByTestId("record-crown-single")).toHaveAttribute("data-tier", "pr");
  await expect(page.getByTestId("record-toast")).toHaveCount(0);
  // The Ao5 of 9.70, 9.80, 9.60 is under the PR average.
  await enterTimes(page, ["1200", "960"]);
  await expect(page.getByTestId("record-crown-stat-ao5")).toHaveAttribute("data-tier", "pr");
  await expect(page.getByTestId("record-line-average")).toContainText("WCA PR 10.00");
});

test("Stats shows the number of solves of the session", async ({ page }) => {
  await openTimer(page);
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("stats-solve-count")).toHaveText("0 solves");
  await page.getByRole("link", { name: "Timer" }).click();
  await seedSolves(page, Array.from({ length: 1234 }, (_, i) => 10_000 + i));
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("stats-solve-count")).toHaveText("1,234 solves");
});
