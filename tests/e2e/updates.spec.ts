import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, openTimer } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openTimer(page);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

/** The first session dates from before the first entry of the list. */
async function makeOldUser(page: Page) {
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("timeroni");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction("sessions", "readwrite");
    const all = tx.objectStore("sessions").getAll();
    all.onsuccess = () => tx.objectStore("sessions").put({ ...(all.result[0] as object), createdAt: Date.UTC(2026, 10, 1) });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
}

test("Updates: the red dot leads to the new features and is gone after the visit", async ({ page }) => {
  await makeOldUser(page);
  const dot = page.getByTestId("nav-updates-dot");
  await expect(dot).toBeVisible();
  await page.getByRole("link", { name: "Settings, new updates" }).click();
  await expect(page.getByTestId("updates-dot")).toBeVisible();
  await page.getByTestId("updates-row").click();
  await expect(page).toHaveURL(/\/settings#updates$/);
  await expect(page.getByRole("heading", { level: 1, name: "Updates" })).toBeVisible();

  const days = page.getByTestId("update-day");
  await expect(days).toHaveCount(10);
  await expect(days.first().getByText("New", { exact: true })).toBeVisible();
  await expect(days.nth(1).getByText("New", { exact: true })).toHaveCount(0);
  await expect(dot).toHaveCount(0);
  await page.getByRole("button", { name: "Show older updates" }).click();
  await expect(days.last().getByRole("heading", { level: 2 })).toHaveText(/^December 2(, 2026)?Wednesday$/);
  await expect(days.last()).toContainText("Manchester Prestige");

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByTestId("updates-row")).toBeVisible();
  await expect(page.getByTestId("updates-dot")).toHaveCount(0);
  await page.reload();
  await page.getByTestId("updates-row").click();
  await expect(days).toHaveCount(10);
  await expect(page.getByText("New", { exact: true })).toHaveCount(0);
});

test("Updates: no dot for somebody who has just started", async ({ page }) => {
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByTestId("updates-row")).toBeVisible();
  await expect(page.getByTestId("nav-updates-dot")).toHaveCount(0);
  await expect(page.getByTestId("updates-dot")).toHaveCount(0);
});
