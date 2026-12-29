import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, openTimer, setSetting } from "./helpers";

async function enterTimes(page: Page, aTimes: string[]) {
  const input = page.getByLabel("Enter time");
  for (const sTime of aTimes) {
    await input.fill(sTime);
    await page.getByRole("button", { name: "Save time" }).click();
  }
}

async function openMenuEntry(page: Page, sEntry: "Export Sessions" | "Import Sessions") {
  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("button", { name: "Import & Export" }).click();
  await page.getByTestId("import-export-menu").getByRole("link", { name: sEntry }).click();
}

/** WebKit logs prefetches that a reload cancels as console errors; reload only once the page is idle. */
async function reloadWhenIdle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.reload();
}

async function chooseFile(page: Page, sName: string, sContent: string) {
  await page.getByLabel("Import file").setInputFiles({ name: sName, mimeType: "application/json", buffer: Buffer.from(sContent) });
}

const S_CSTIMER = JSON.stringify({
  session1: [
    [[0, 12345], "R U R' U'", "first", 1714564800],
    [[2000, 9870], "F2 B2", "", 1714564900],
    "broken",
  ],
  session2: [[[-1, 30000], "R' U'", "", 1714565000]],
  properties: { sessionData: JSON.stringify({ "1": { name: "From csTimer", opt: { scrType: "333" } }, "2": { name: "Pyra", opt: { scrType: "pyrso" } } }) },
});

test.beforeEach(async ({ page }) => {
  await openTimer(page);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

test("csTimer import: preview, import, then the same file again finds only duplicates", async ({ page }) => {
  await openMenuEntry(page, "Import Sessions");
  await expect(page.getByRole("heading", { name: "Import Sessions" })).toBeVisible();
  await chooseFile(page, "cstimer.txt", S_CSTIMER);
  const items = page.getByTestId("import-session");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("From csTimer");
  await expect(items.nth(0)).toContainText("New session");
  await expect(items.nth(0)).toContainText("2 new solves");
  await expect(items.nth(1)).toContainText("Pyraminx");
  await expect(page.getByTestId("import-invalid")).toHaveText("1 invalid entry will be skipped.");
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByTestId("import-finished")).toContainText("3 solves in 2 sessions.");

  await page.getByRole("link", { name: "Take me home" }).click();
  const list = page.getByRole("list", { name: "Sessions" });
  await expect(list.getByRole("button", { name: /^From csTimer,/ })).toBeVisible();
  await list.getByRole("button", { name: /^From csTimer,/ }).click();
  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByRole("list", { name: "Solves" })).toContainText("12.345");
  await expect(page.getByRole("list", { name: "Solves" })).toContainText("11.870+");

  await openMenuEntry(page, "Import Sessions");
  await chooseFile(page, "cstimer.txt", S_CSTIMER);
  await expect(page.getByTestId("import-session").nth(0)).toContainText("Adds to the existing session");
  await expect(page.getByTestId("import-session").nth(0)).toContainText("2 duplicates skipped");
  await expect(page.getByRole("button", { name: "Nothing new to import" })).toBeDisabled();
});

test("import rejects files it cannot read", async ({ page }) => {
  await openMenuEntry(page, "Import Sessions");
  // (The page's own alert; Next.js has a route announcer with the same role.)
  const alert = page.getByRole("main").getByRole("alert");
  await chooseFile(page, "x.json", "{not json");
  await expect(alert).toHaveText("The file is not valid JSON.");
  await chooseFile(page, "x.json", '{"hello": 1}');
  await expect(alert).toHaveText("This file contains no csTimer sessions.");
});

test("backup round trip: export, import into an empty app gives the same sessions and times", async ({ page, browser }) => {
  await setSetting(page, "Timer Mode", "Typing");
  await enterTimes(page, ["1234", "950+"]);
  await openMenuEntry(page, "Export Sessions");
  await page.getByRole("list", { name: "Sessions" }).getByRole("button").first().click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "JSON (Timeroni backup)" }).click();
  const pDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Confirm Export" }).click();
  const sBackup = await readFile(await (await pDownload).path(), "utf8");

  // Importing into the same app: everything is already there.
  await openMenuEntry(page, "Import Sessions");
  await chooseFile(page, "Timeroni Backup.json", sBackup);
  await expect(page.getByTestId("import-session").first()).toContainText("2 duplicates skipped");

  // A fresh app (own storage): the session comes back with its id, so it replaces nothing.
  const context = await browser.newContext();
  const fresh = await context.newPage();
  await openTimer(fresh);
  await openMenuEntry(fresh, "Import Sessions");
  await chooseFile(fresh, "Timeroni Backup.json", sBackup);
  await expect(fresh.getByTestId("import-session").first()).toContainText("2 new solves");
  await fresh.getByRole("button", { name: "Import" }).click();
  await expect(fresh.getByTestId("import-finished")).toContainText("2 solves in 1 session.");
  await fresh.getByRole("link", { name: "Take me home" }).click();
  // Both apps start with a "Session 1"; the imported one has a different id, so there are two now.
  const list = fresh.getByRole("list", { name: "Sessions" });
  await expect(list.getByRole("button", { name: /^Session 1,/ })).toHaveCount(2);
  await context.close();
});

test("backup reminder: shown after 30 days with solves; Not Now hides it, Back Up Now saves a backup", async ({ page }) => {
  await setSetting(page, "Timer Mode", "Typing");
  await enterTimes(page, ["1234"]);
  await page.getByRole("link", { name: "Sessions" }).click();
  // The first visit starts the 30 days (asynchronously); only then the test may change them.
  const reminderAt = () => page.evaluate(() => (JSON.parse(localStorage.getItem("timeroni.settings.v1") ?? "{}") as { nBackupReminderAt?: number }).nBackupReminderAt ?? 0);
  await expect.poll(reminderAt).toBeGreaterThan(Date.now() + 29 * 24 * 3600 * 1000);
  await expect(page.getByTestId("backup-reminder")).toHaveCount(0);

  // Pretend the 30 days are over.
  await page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem("timeroni.settings.v1") ?? "{}") as Record<string, unknown>;
    localStorage.setItem("timeroni.settings.v1", JSON.stringify({ ...settings, nBackupReminderAt: 1 }));
  });
  await reloadWhenIdle(page);
  const reminder = page.getByTestId("backup-reminder");
  await expect(reminder).toContainText("Last backup: never.");
  await reminder.getByRole("button", { name: "Not Now" }).click();
  await expect(reminder).toHaveCount(0);
  await reloadWhenIdle(page);
  await expect(page.getByRole("heading", { name: "Sessions" })).toBeVisible();
  await expect(page.getByTestId("backup-reminder")).toHaveCount(0);

  await page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem("timeroni.settings.v1") ?? "{}") as Record<string, unknown>;
    localStorage.setItem("timeroni.settings.v1", JSON.stringify({ ...settings, nBackupReminderAt: 1 }));
  });
  await reloadWhenIdle(page);
  const pDownload = page.waitForEvent("download");
  await page.getByTestId("backup-reminder").getByRole("button", { name: "Back Up Now" }).click();
  expect((await pDownload).suggestedFilename().replace(/_/g, " ")).toBe("Timeroni Backup.json");
  await expect(page.getByTestId("backup-reminder")).toHaveCount(0);
  const nLast = await page.evaluate(() => (JSON.parse(localStorage.getItem("timeroni.settings.v1") ?? "{}") as { nLastBackupAt?: number }).nLastBackupAt ?? 0);
  expect(nLast).toBeGreaterThan(0);
});

test("import next to a session of the same kind: the end screen offers to merge them", async ({ page }) => {
  await openMenuEntry(page, "Import Sessions");
  await chooseFile(page, "cstimer.txt", S_CSTIMER);
  await page.getByRole("button", { name: "Import" }).click();
  await page.getByTestId("import-finished").getByRole("link", { name: "Merge Sessions" }).click();
  // Two 3x3 sessions (the import's and "Session 1"): both are ticked.
  const sheet = page.getByRole("dialog", { name: "Merge Sessions" });
  await sheet.getByRole("button", { name: "Merge 2 Sessions" }).click();
  await expect(page.getByRole("button", { name: "From csTimer, WCA, 2 solves" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Session 1,/ })).toHaveCount(0);
});
