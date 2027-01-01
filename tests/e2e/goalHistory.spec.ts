import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { consoleProblems, openTimer } from "./helpers";

/** Solves of the last days (0 = today): the times of each day, one per minute from 10:00. */
async function seed(page: import("@playwright/test").Page, M_days: Record<number, number[]>): Promise<void> {
  await page.evaluate(async (M_days) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("timeroni");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const sessions = await new Promise<{ id: string }[]>((resolve, reject) => {
      const request = db.transaction("sessions").objectStore("sessions").getAll();
      request.onsuccess = () => resolve(request.result as { id: string }[]);
      request.onerror = () => reject(request.error);
    });
    const sessionId = sessions[0]?.id ?? "";
    const tx = db.transaction("solves", "readwrite");
    for (const [sAgo, aTimes] of Object.entries(M_days)) {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - Number(sAgo));
      aTimes.forEach((timeMs, i) => {
        const createdAt = date.getTime() + i * 1000;
        tx.objectStore("solves").put({ id: crypto.randomUUID(), sessionId, timeMs, penalty: "none", scramble: "R U", event: "333", createdAt, updatedAt: createdAt, deleted: false });
      });
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    localStorage.setItem("timeroni.settings.v1", JSON.stringify({ goals: [{ id: "g1", type: "single", nCount: 1, nTargetMs: 10_000, event: "333", aSessionIds: [sessionId] }] }));
  }, M_days);
}

test("goals: how many solves a time goal took, today and before", async ({ page }) => {
  await openTimer(page);
  // Today after 3, yesterday missed, two days ago after 5, 60 days ago after 1.
  await seed(page, { 0: [12_000, 11_000, 9500, 9000], 1: [12_000, 11_500], 2: [12_000, 12_000, 12_000, 12_000, 10_000], 60: [9900] });
  await page.goto("/tools");
  await page.getByRole("button", { name: /^Goals/ }).click();
  const open = page.getByTestId("goal-history-open");
  await expect(open).toContainText("Reached after 3 solves");
  await open.click();

  const sheet = page.getByRole("dialog", { name: "Single sub 10.00" });
  const summary = sheet.getByTestId("goal-history-summary");
  await expect(summary).toContainText("2 of 3");
  await expect(summary.locator("dd")).toHaveText(["2 of 3", "4", "3"]);
  const rows = sheet.getByTestId("goal-history-list").getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("TodayReached after 3 solves");
  await expect(rows.nth(1)).toContainText("Not reached: 2 solves, best 11.500");

  // Reading a bar.
  const chart = sheet.getByTestId("goal-history-chart");
  await chart.press("ArrowLeft");
  await expect(sheet.getByTestId("goal-history-readout")).toContainText("Today: Reached after 3 solves");
  const box = await chart.boundingBox();
  await chart.click({ position: { x: ((box?.width ?? 0) * 27.5) / 30, y: 60 } });
  await expect(sheet.getByTestId("goal-history-readout")).toContainText("Reached after 5 solves");

  // A longer period has the day 60 days ago too.
  await expect(sheet.getByRole("button", { name: "1 year" })).toHaveCount(0);
  await sheet.getByRole("button", { name: "3 months" }).click();
  await expect(summary.locator("dd")).toHaveText(["3 of 4", "3", "1"]);
  const results = await new AxeBuilder({ page }).include("[data-testid=goal-history]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(results.violations).toEqual([]);
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
  expect(consoleProblems(page)).toEqual([]);
});
