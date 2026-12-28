import { expect, test, type Browser, type Page } from "@playwright/test";
import { consoleProblems, openSettings, openTimer, setSetting } from "./helpers";
import { sessionCookie } from "./syncAuth";

test.skip(!process.env.E2E_DATABASE_URL, "needs E2E_DATABASE_URL (MariaDB) for the sync server");

async function device(browser: Browser, sUserId: string): Promise<Page> {
  const context = await browser.newContext();
  await context.addCookies([await sessionCookie(sUserId, "E2E Cuber")]);
  const page = await context.newPage();
  await openTimer(page);
  return page;
}

async function syncNow(page: Page) {
  await openSettings(page, "WCA Sync");
  const card = page.getByTestId("account-card");
  await expect(page.getByTestId("account-name")).toHaveText("E2E Cuber");
  await card.getByRole("button", { name: "Sync Now" }).click();
  await expect(card.getByTestId("sync-status")).toHaveText("Synced", { timeout: 15_000 });
}

test("two devices of one account: solves, deletes and settings sync through the server", async ({ browser }, testInfo) => {
  const sUser = `e2e-${testInfo.project.name}-${Date.now()}`;
  const a = await device(browser, sUser);
  await setSetting(a, "Show BLD memo letters", true);
  await setSetting(a, "Timer Mode", "Typing");
  for (const sTime of ["1234", "950"]) {
    await a.getByLabel("Enter time").fill(sTime);
    await a.getByRole("button", { name: "Save time" }).click();
  }
  await syncNow(a);

  const b = await device(browser, sUser);
  await syncNow(b);
  // Settings came across too, but not the Timer Mode: it stays on its device.
  await openSettings(b, "General");
  await expect(b.getByLabel("Show BLD memo letters", { exact: true })).toBeChecked();
  await expect(b.getByLabel("Timer Mode", { exact: true })).toHaveValue("timer");
  // B's own empty "Session 1" was dropped: only A's session is left, already active.
  await b.getByRole("link", { name: "Sessions" }).click();
  const list = b.getByRole("list", { name: "Sessions" });
  await expect(list.getByRole("button", { name: /^Session 1,/ })).toHaveCount(1);
  await b.getByRole("link", { name: "Times" }).click();
  const solves = b.getByRole("list", { name: "Solves" });
  await expect(solves).toContainText("12.340");
  await expect(solves).toContainText("9.500");

  // Delete on B, sync both: A has it in the trash.
  await solves.getByText("9.500").click({ button: "right" });
  await b.getByTestId("solve-menu").getByRole("button", { name: "Delete" }).click();
  // "Show Solve Deletion Prompt" is on by default.
  await b.getByRole("dialog", { name: "Confirm Delete" }).getByRole("button", { name: "Delete" }).click();
  await expect(solves).not.toContainText("9.500");
  await syncNow(b);
  await syncNow(a);
  await a.getByRole("link", { name: "Times" }).click();
  await expect(a.getByRole("list", { name: "Solves" })).toContainText("12.340");
  await expect(a.getByRole("list", { name: "Solves" })).not.toContainText("9.500");

  expect(consoleProblems(a)).toEqual([]);
  expect(consoleProblems(b)).toEqual([]);
});

test("signed out: the account card offers WCA sign-in and nothing is synced", async ({ page }) => {
  await openTimer(page);
  await openSettings(page, "WCA Sync");
  const card = page.getByTestId("account-card");
  await expect(card.getByRole("button", { name: "Sign in with WCA" })).toBeVisible();
  const response = await page.request.post("/api/sync", { data: { lastRev: 0, records: [] } });
  expect(response.status()).toBe(401);
});
