import { expect, test } from "@playwright/test";
import { consoleProblems } from "./helpers";

// The admin page with mocked server answers (the real queries are covered by tests/unit/admin.test.ts).
test.use({ serviceWorkers: "block" });

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

const STATS = {
  nGeneratedAt: Date.UTC(2026, 11, 6, 12),
  accounts: { nTotal: 1234, nWithData: 1000, nNew1: 3, nNew7: 12, nNew30: 40, nActive1: 55, nActive7: 210, nActive30: 480 },
  data: { nSolves: 2_500_000, nDeletedSolves: 3000, nSessions: 4200, nSolves1: 9_400, nSolves7: 81_000, nSolves30: 310_000 },
  trend: { nStart: Date.UTC(2026, 10, 29), aAccounts: [1, 5, 9, 9, 14, 15, 16, 16], aSolves: [120, 900, 2400, 4100, 7300, 9000, 12_500, 14_200], nSolvesBefore: 40_000 },
  storage: { nDatabaseBytes: 850_000_000, nSyncBytes: 830_000_000, nLimitBytes: 1e9 },
  rooms: { nPrestigeRooms: 2, nPrestigePlayers: 7, nBattleRooms: 1, nBattlePlayers: 2 },
  vitals: {
    last7: { nVisits: 40, lcp: 1200, fcp: 900, ttfb: 120, inp: 240, cls: 0.02, scramble: 3100 },
    last28: { nVisits: 150, lcp: 1300, fcp: 950, ttfb: 130, inp: 180, cls: 0.03, scramble: null },
    aDevices: [{ sDevice: "mobile", nVisits: 100, lcp: 1500, fcp: 1000, ttfb: 140, inp: 220, cls: 0.03, scramble: 900 }],
    aRoutes: [{ sRoute: "/", nVisits: 120, lcp: 1250, fcp: 940, ttfb: 125, inp: 190, cls: 0.02, scramble: 850 }],
    aSolves: [{ sSolves: "10k-49k", nVisits: 9, lcp: 1300, fcp: 950, ttfb: 130, inp: 200, cls: 0.02, scramble: 1700 }],
  },
  signals: {
    aCounts: [
      { sCounter: "visit", n7: 400, nBefore: 380 },
      { sCounter: "save_failed", n7: 2, nBefore: 0 },
      { sCounter: "deleted_fast", n7: 11, nBefore: 10 },
    ],
    aErrors: [
      { sArea: "sync", nCode: 42, n7: 12, nBefore: 3, sFirstVersion: "2026-12-20 abc1234", aWhere: ["Safari, iOS"] },
      { sArea: "pwa", nCode: 7, n7: 4, nBefore: 5, sFirstVersion: "2026-12-10 abc1234", aWhere: ["Firefox, Android"] },
      { sArea: "sync", nCode: 6041, n7: 5, nBefore: 5, sFirstVersion: "2026-12-30 abc1234", aWhere: ["Safari, iOS"], sPlace: "UnknownError a.js:1:2" },
    ],
  },
  limit: { nRecordLimit: 500_000, aAccounts: [{ sWcaId: "2016ABCD01", sName: "Heavy User", nRecords: 500_000 }, { sWcaId: null, sName: "Near", nRecords: 460_000 }] },
};

const RESULT = { nWeek: 20261228, event: "333", sUserId: "a", sName: "Fast One", sWcaId: null, status: "review", sValue: "5.91", aAttempts: ["5.62"], sOfficial: null, sUsual: "10.02" };

test("admin page: link in the account card for admins, four tabs with their numbers", async ({ page }) => {
  await page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: { id: "1", name: "Admin", image: null, wcaId: "2016ABCD01", bAdmin: true } } }));
  await page.route("**/api/sync", (route) => route.fulfill({ json: { v: 2, rejected: [], records: [], nRev: 0, bMore: false, nInvalid: 0 } }));
  await page.route("**/api/admin", (route) => route.fulfill({ json: STATS }));
  await page.route("**/api/admin/weekly", (route) => route.fulfill({ json: { aItems: [RESULT, { ...RESULT, sUserId: "b", sName: "Gone One", status: "removed" }] } }));
  await page.route("**/api/admin/feedback", (route) => route.fulfill({ json: { nOpen: 0, nArchived: 0, aItems: [] } }));
  await page.goto("/settings#sync");
  await page.getByRole("link", { name: "Admin" }).click();
  await expect(page.getByRole("heading", { name: "Admin" })).toBeVisible();
  const tabs = page.getByRole("group", { name: "Section" });
  // Inbox: what waits for a decision (1 result, 2 accounts at the limit); removed results are folded.
  await expect(tabs.getByRole("button", { name: "Inbox 3" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("admin-limit")).toContainText("Heavy User (2016ABCD01): 500,000 of 500,000 records, limit reached");
  await expect(page.getByTestId("admin-limit")).toContainText("Near: 460,000 of 500,000 records");
  const weekly = page.getByTestId("admin-weekly");
  await expect(weekly.getByText("Fast One")).toBeVisible();
  await expect(weekly.getByText("Gone One")).toBeHidden();
  await weekly.getByText("Removed results (1)").click();
  await expect(weekly.getByRole("button", { name: "Put back" })).toBeVisible();
  await tabs.getByRole("button", { name: "Usage" }).click();
  await expect(weekly).toBeHidden();
  await expect(page.getByTestId("admin-accounts")).toContainText("1,234");
  await expect(page.getByTestId("admin-active").getByRole("cell")).toHaveText(["55", "210", "480"]);
  await expect(page.getByTestId("admin-new").getByRole("cell")).toHaveText(["3", "12", "40"]);
  await expect(page.getByTestId("admin-solves-done").getByRole("cell")).toHaveText(["9,400", "81,000", "310,000"]);
  await expect(page.getByTestId("admin-solves")).toContainText("2,500,000");
  // Trends: the total today; a tap or the mouse on the line shows that day.
  await expect(page.getByTestId("admin-trend-accounts").getByRole("status")).toHaveText("16");
  const solveTrend = page.getByTestId("admin-trend-solves");
  await expect(solveTrend).toContainText("Without 40,000 imported solves");
  const chart = solveTrend.getByRole("img");
  await chart.scrollIntoViewIfNeeded();
  await chart.hover({ position: { x: 1, y: 40 } });
  await expect(solveTrend.getByRole("status")).toHaveText("120 (+120)");
  await expect(page.getByTestId("admin-signal-visit")).toContainText("400");
  // Problems: rising ones are marked, normal changes are not and are folded.
  await tabs.getByRole("button", { name: "Problems 2" }).click();
  await expect(page.getByTestId("admin-error").first()).toContainText("sync #0042");
  await expect(page.getByTestId("admin-error").first()).toContainText("since 2026-12-20 abc1234; Safari, iOS");
  await expect(page.getByTestId("admin-error").first().locator("[data-rising]")).toContainText("12");
  await expect(page.getByText("pwa #0007")).toBeHidden();
  await page.getByText("Other errors (2)").click();
  await expect(page.getByText("pwa #0007")).toBeVisible();
  const known = page.getByTestId("admin-error").filter({ hasText: "sync #6041" });
  await expect(known).toContainText("Connection to the local database lost");
  await expect(known).toContainText("UnknownError a.js:1:2");
  await expect(page.getByTestId("admin-signal-save_failed").locator("[data-rising]")).toHaveCount(1);
  await expect(page.getByTestId("admin-signal-deleted_fast").locator("[data-rising]")).toHaveCount(0);
  await tabs.getByRole("button", { name: "System" }).click();
  await expect(page.getByTestId("admin-db-size")).toContainText("850.0 MB");
  await expect(page.getByTestId("admin-db-size")).toContainText("85.0 % of 1.00 GB");
  await expect(page.getByRole("meter", { name: "Database storage used" })).toHaveAttribute("aria-valuenow", "85");
  // Speed of real visits: p75 with a rating per value.
  await expect(page.getByTestId("admin-vitals-lcp")).toContainText("1.20 s");
  await expect(page.getByTestId("admin-vitals-inp").getByLabel("240 ms, needs improvement")).toBeVisible();
  await expect(page.getByTestId("admin-vitals-scramble").getByLabel("3.10 s, poor")).toBeVisible();
  await expect(page.getByTestId("admin-vitals-cls")).toContainText("0.020");
  await page.getByText("By device, page and session size").click();
  await expect(page.getByText("10k-49k")).toBeVisible();
});

test("problems of a visit are sent as counts when the page is hidden", async ({ page }) => {
  const aBodies: { counts: { counter: string; n: number }[]; errors: unknown[] }[] = [];
  await page.route("**/api/signals", (route) => {
    aBodies.push(JSON.parse(route.request().postData() ?? "null") as (typeof aBodies)[number]);
    return route.fulfill({ status: 204 });
  });
  await page.goto("/");
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  });
  await expect.poll(() => aBodies.length).toBe(1);
  expect(Object.keys(aBodies[0] ?? {}).sort()).toEqual(["browser", "counts", "errors", "system", "version"]);
  expect(aBodies[0]?.counts).toEqual([{ counter: "visit", n: 1 }]);
  // Only area, number and count (service workers are blocked here, which is an error of its own); never a text.
  for (const error of aBodies[0]?.errors ?? []) expect(Object.keys(error as object).filter((sKey) => sKey !== "place").sort()).toEqual(["area", "code", "n"]);
});

test("every visit reports its speed once, anonymously, when the page is hidden", async ({ page }) => {
  const aBodies: unknown[] = [];
  await page.route("**/api/vitals", (route) => {
    aBodies.push(JSON.parse(route.request().postData() ?? "null"));
    return route.fulfill({ status: 204 });
  });
  await page.goto("/");
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
  const hide = () =>
    page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
    });
  await hide();
  await expect.poll(() => aBodies.length).toBe(1);
  await hide();
  await page.waitForTimeout(300);
  expect(aBodies).toHaveLength(1);
  const report = aBodies[0] as Record<string, unknown>;
  expect(Object.keys(report).sort()).toEqual(["cls", "device", "fcp", "inp", "lcp", "route", "scramble", "solves", "ttfb"]);
  expect(report.route).toBe("/");
  expect(report.solves).toBe("0");
  expect(report.scramble).toEqual(expect.any(Number));
  expect(report.fcp).toEqual(expect.any(Number));
});

test("admin page: others see the server's refusal and no link", async ({ page }) => {
  await page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: { id: "2", name: "User", image: null, wcaId: null } } }));
  await page.route("**/api/sync", (route) => route.fulfill({ json: { v: 2, rejected: [], records: [], nRev: 0, bMore: false, nInvalid: 0 } }));
  await page.route("**/api/admin", (route) => route.fulfill({ status: 403, json: { error: "This page is only for admins." } }));
  await page.goto("/settings#sync");
  await expect(page.getByTestId("account-name")).toHaveText("User");
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page.getByRole("alert").filter({ hasText: /./ })).toHaveText("This page is only for admins.");
});
