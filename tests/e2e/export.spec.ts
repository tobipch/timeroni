import { readFile } from "node:fs/promises";
import { expect, test, type Download, type Page } from "@playwright/test";
import { consoleProblems, createSession, openTimer, setSetting } from "./helpers";

async function enterTimes(page: Page, aTimes: string[]) {
  const input = page.getByLabel("Enter time");
  for (const sTime of aTimes) {
    await input.fill(sTime);
    await page.getByRole("button", { name: "Save time" }).click();
  }
}

/** Playwright's WebKit build saves downloads with spaces turned into underscores; compare with spaces. */
function fileName(download: Download): string {
  return download.suggestedFilename().replace(/_/g, " ");
}

async function text(download: Download): Promise<string> {
  return readFile(await download.path(), "utf8");
}

async function openExport(page: Page) {
  await page.getByRole("button", { name: "Import & Export" }).click();
  await page.getByTestId("import-export-menu").getByRole("link", { name: "Export Sessions" }).click();
}

test.beforeEach(async ({ page }) => {
  await openTimer(page);
  await setSetting(page, "Timer Mode", "Typing");
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

test("export: pick sessions and formats, files are downloaded", async ({ page }) => {
  await enterTimes(page, ["1234", "950+"]);
  await createSession(page, "Second", "Standard", "2x2");
  await enterTimes(page, ["DNF"]);

  await page.getByRole("link", { name: "Sessions" }).click();
  await openExport(page);
  await expect(page.getByRole("heading", { name: "Select Sessions for Export" })).toBeVisible();
  const next = page.getByRole("button", { name: "Continue" });
  await expect(next).toBeDisabled();
  const sessions = page.getByRole("list", { name: "Sessions" });
  await sessions.getByRole("button", { name: /^Second/ }).click();
  await sessions.getByRole("button", { name: /^Session 1/ }).click();
  await next.click();

  await expect(page.getByRole("heading", { name: "Select Export Types" })).toBeVisible();
  const confirm = page.getByRole("button", { name: "Confirm Export" });
  await expect(confirm).toBeDisabled();
  const types = page.getByRole("list", { name: "Export types" });
  await types.getByRole("button", { name: "JSON (csTimer)" }).click();
  await types.getByRole("button", { name: "JSON (Timeroni backup)" }).click();
  await expect(types.getByRole("button", { name: "JSON (csTimer)" })).toHaveAttribute("aria-pressed", "true");

  const aDownloads: Download[] = [];
  page.on("download", (d) => aDownloads.push(d));
  await confirm.click();
  await expect(page.getByText("Successfully exported!")).toBeVisible();
  await expect.poll(() => aDownloads.length).toBe(2);
  const [cstimer, backup] = aDownloads as [Download, Download];
  expect(fileName(cstimer)).toBe("Timeroni Export (csTimer).json");
  expect(fileName(backup)).toBe("Timeroni Backup.json");

  // Sessions in list order (Second, Session 1): csTimer penalties and scramble types.
  const parsed = JSON.parse(await text(cstimer)) as { session1: [[number, number]][]; session2: [[number, number]][]; properties: { sessionData: string } };
  expect(parsed.session1.map((s) => s[0])).toEqual([[-1, 0]]);
  expect(parsed.session2.map((s) => s[0])).toEqual([
    [0, 12340],
    [2000, 9500],
  ]);
  expect(JSON.parse(parsed.properties.sessionData)).toEqual({ "1": { name: "Second", scrType: "222so" }, "2": { name: "Session 1", scrType: "333" } });

  const parsedBackup = JSON.parse(await text(backup)) as { format: string; sessions: { name: string }[]; solves: unknown[] };
  expect(parsedBackup.format).toBe("timeroni-backup");
  expect(parsedBackup.sessions.map((s) => s.name)).toEqual(["Second", "Session 1"]);
  expect(parsedBackup.solves).toHaveLength(3);

  await page.getByRole("link", { name: "Take me home" }).click();
  await expect(page.getByRole("heading", { name: "Sessions" })).toBeVisible();
});

test("export: one session as CSV", async ({ page }) => {
  await enterTimes(page, ["1234"]);
  await page.getByRole("link", { name: "Sessions" }).click();
  await openExport(page);
  await page.getByRole("list", { name: "Sessions" }).getByRole("button").first().click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "CSV (generic)" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Confirm Export" }).click();
  const file = await download;
  expect(fileName(file)).toBe("Timeroni - Session 1.csv");
  const aLines = (await text(file)).trim().split("\r\n");
  expect(aLines[0]).toBe("Time,Penalty,Comment,Scramble,Date");
  expect(aLines[1]).toMatch(/^12\.340,OK,,[^,]+,\d{4}-\d\d-\d\dT/);
});
