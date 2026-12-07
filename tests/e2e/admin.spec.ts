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
  data: { nSolves: 2_500_000, nDeletedSolves: 3000, nSessions: 4200, nSolvesChanged7: 81_000 },
  storage: { nDatabaseBytes: 850_000_000, nSyncBytes: 830_000_000, nLimitBytes: 1e9 },
  rooms: { nPrestigeRooms: 2, nPrestigePlayers: 7, nBattleRooms: 1, nBattlePlayers: 2 },
  limit: { nRecordLimit: 500_000, aAccounts: [{ sWcaId: "2016ABCD01", sName: "Heavy User", nRecords: 500_000 }, { sWcaId: null, sName: "Near", nRecords: 460_000 }] },
};

test("admin page: link in the account card for admins, basic numbers, storage meter", async ({ page }) => {
  await page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: { id: "1", name: "Admin", image: null, wcaId: "2016ABCD01", bAdmin: true } } }));
  await page.route("**/api/sync", (route) => route.fulfill({ json: { v: 2, rejected: [], records: [], nRev: 0, bMore: false, nInvalid: 0 } }));
  await page.route("**/api/admin", (route) => route.fulfill({ json: STATS }));
  await page.goto("/settings");
  await page.getByRole("link", { name: "Admin" }).click();
  await expect(page.getByRole("heading", { name: "Admin" })).toBeVisible();
  await expect(page.getByTestId("admin-accounts")).toContainText("1,234");
  await expect(page.getByTestId("admin-active-7")).toContainText("210");
  await expect(page.getByTestId("admin-solves")).toContainText("2,500,000");
  await expect(page.getByTestId("admin-db-size")).toContainText("850.0 MB");
  await expect(page.getByTestId("admin-db-size")).toContainText("85.0 % of 1.00 GB");
  await expect(page.getByRole("meter", { name: "Database storage used" })).toHaveAttribute("aria-valuenow", "85");
  await expect(page.getByTestId("admin-limit")).toContainText("Heavy User (2016ABCD01): 500,000 of 500,000 records, limit reached");
  await expect(page.getByTestId("admin-limit")).toContainText("Near: 460,000 of 500,000 records");
});

test("admin page: others see the server's refusal and no link", async ({ page }) => {
  await page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: { id: "2", name: "User", image: null, wcaId: null } } }));
  await page.route("**/api/sync", (route) => route.fulfill({ json: { v: 2, rejected: [], records: [], nRev: 0, bMore: false, nInvalid: 0 } }));
  await page.route("**/api/admin", (route) => route.fulfill({ status: 403, json: { error: "This page is only for admins." } }));
  await page.goto("/settings");
  await expect(page.getByTestId("account-name")).toHaveText("User");
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page.getByRole("alert").filter({ hasText: /./ })).toHaveText("This page is only for admins.");
});
