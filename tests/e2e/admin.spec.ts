import { expect, test } from "@playwright/test";
import { consoleProblems } from "./helpers";

// The admin page with mocked server answers (the real queries are covered by tests/unit/admin.test.ts).
test.use({ serviceWorkers: "block" });

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

const STATS = {
  nGeneratedAt: Date.UTC(2026, 11, 6, 12),
  accounts: { nTotal: 1234, nWithData: 1000, nNew7: 12, nNew30: 40, nActive1: 55, nActive7: 210, nActive30: 480 },
  data: { nSolves: 2_500_000, nDeletedSolves: 3000, nSessions: 4200, nSolves1: 9_400, nSolves7: 81_000 },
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
    aErrors: [{ sArea: "sync", nCode: 42, n7: 12, nBefore: 3, sFirstVersion: "2026-12-20 abc1234", aWhere: ["Safari, iOS"] }],
  },
  limit: { nRecordLimit: 500_000, aAccounts: [{ sWcaId: "2016ABCD01", sName: "Heavy User", nRecords: 500_000 }, { sWcaId: null, sName: "Near", nRecords: 460_000 }] },
};

test("admin page: link in the account card for admins, basic numbers, storage meter", async ({ page }) => {
  await page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: { id: "1", name: "Admin", image: null, wcaId: "2016ABCD01", bAdmin: true } } }));
  await page.route("**/api/sync", (route) => route.fulfill({ json: { v: 2, rejected: [], records: [], nRev: 0, bMore: false, nInvalid: 0 } }));
  await page.route("**/api/admin", (route) => route.fulfill({ json: STATS }));
  await page.route("**/api/admin/weekly", (route) => route.fulfill({ json: { aItems: [] } }));
  await page.route("**/api/admin/feedback", (route) => route.fulfill({ json: { nOpen: 0, nArchived: 0, aItems: [] } }));
  await page.goto("/settings#sync");
  await page.getByRole("link", { name: "Admin" }).click();
  await expect(page.getByRole("heading", { name: "Admin" })).toBeVisible();
  await expect(page.getByTestId("admin-accounts")).toContainText("1,234");
  await expect(page.getByTestId("admin-active-7")).toContainText("210");
  await expect(page.getByTestId("admin-solves")).toContainText("2,500,000");
  await expect(page.getByTestId("admin-solves-1")).toContainText("9,400");
  await expect(page.getByTestId("admin-solves-7")).toContainText("81,000");
  // Trends: the total today; a tap or the mouse on the line shows that day.
  await expect(page.getByTestId("admin-trend-accounts").getByRole("status")).toHaveText("16");
  const solveTrend = page.getByTestId("admin-trend-solves");
  await expect(solveTrend).toContainText("Without 40,000 imported solves");
  const chart = solveTrend.getByRole("img");
  await chart.scrollIntoViewIfNeeded();
  await chart.hover({ position: { x: 1, y: 40 } });
  await expect(solveTrend.getByRole("status")).toHaveText("120 (+120)");
  await expect(page.getByTestId("admin-db-size")).toContainText("850.0 MB");
  await expect(page.getByTestId("admin-db-size")).toContainText("85.0 % of 1.00 GB");
  await expect(page.getByRole("meter", { name: "Database storage used" })).toHaveAttribute("aria-valuenow", "85");
  await expect(page.getByTestId("admin-limit")).toContainText("Heavy User (2016ABCD01): 500,000 of 500,000 records, limit reached");
  await expect(page.getByTestId("admin-limit")).toContainText("Near: 460,000 of 500,000 records");
  // Problems: rising ones are marked, normal changes are not.
  await expect(page.getByTestId("admin-error")).toContainText("sync #0042");
  await expect(page.getByTestId("admin-error")).toContainText("since 2026-12-20 abc1234; Safari, iOS");
  await expect(page.getByTestId("admin-error").locator("[data-rising]")).toContainText("12");
  await expect(page.getByTestId("admin-signal-save_failed").locator("[data-rising]")).toHaveCount(1);
  await expect(page.getByTestId("admin-signal-deleted_fast").locator("[data-rising]")).toHaveCount(0);
  await expect(page.getByTestId("admin-signal-visit")).toContainText("400");
  // Speed of real visits: p75 with a rating per value.
  await expect(page.getByTestId("admin-vitals-lcp")).toContainText("1.20 s");
  await expect(page.getByTestId("admin-vitals-inp").getByLabel("240 ms, needs improvement")).toBeVisible();
  await expect(page.getByTestId("admin-vitals-scramble").getByLabel("3.10 s, poor")).toBeVisible();
  await expect(page.getByTestId("admin-vitals-cls")).toContainText("0.020");
  await expect(page.getByTestId("admin-vitals")).toContainText("10k-49k");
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
  for (const error of aBodies[0]?.errors ?? []) expect(Object.keys(error as object).sort()).toEqual(["area", "code", "n"]);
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
