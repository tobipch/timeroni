import { expect, test, type Page } from "@playwright/test";
import { openTimer, setSetting } from "./helpers";

// Sync nudge: /api/account is mocked (sync configured, nobody signed in); WebKit needs service workers off for that.
test.use({ serviceWorkers: "block" });

const S_KEY = "timeroni.syncNudge.v1";

/** 100 solves (10-19 s) in the first session, which was created 8 days ago. */
async function seedRegularUser(page: Page) {
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("timeroni");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const sessions = await new Promise<{ id: string; createdAt: number }[]>((resolve, reject) => {
      const request = db.transaction("sessions").objectStore("sessions").getAll();
      request.onsuccess = () => resolve(request.result as { id: string; createdAt: number }[]);
      request.onerror = () => reject(request.error);
    });
    const session = sessions[0];
    if (!session) throw new Error("no session");
    const nStart = Date.now() - 8 * 24 * 3600_000;
    const tx = db.transaction(["sessions", "solves"], "readwrite");
    tx.objectStore("sessions").put({ ...session, createdAt: nStart });
    for (let i = 0; i < 100; i++) {
      tx.objectStore("solves").put({
        id: crypto.randomUUID(),
        sessionId: session.id,
        timeMs: 10_000 + ((i * 7919) % 9000),
        penalty: "none",
        scramble: "R U R' U'",
        event: "333",
        createdAt: nStart + i * 60_000,
        updatedAt: nStart + i * 60_000,
        deleted: false,
      });
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
}

async function enterTime(page: Page, sTime: string) {
  await page.getByLabel("Enter time").fill(sTime);
  await page.getByRole("button", { name: "Save time" }).click();
}

const nudgeState = (page: Page) => page.evaluate((sKey) => JSON.parse(localStorage.getItem(sKey) ?? "{}") as { nShownAt?: number; nDismissed?: number }, S_KEY);
const resetPause = (page: Page) => page.evaluate((sKey) => localStorage.setItem(sKey, JSON.stringify({ nShownAt: 1, nDismissed: 1 })), S_KEY);

test("sync nudge: after a new best for regular users without an account, rare, Sync now highlights sign-in", async ({ page }) => {
  await page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: null } }));
  await openTimer(page);
  await seedRegularUser(page);
  await page.reload();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 100");
  await setSetting(page, "Timer Mode", "Typing");
  const nudge = page.getByTestId("sync-nudge");

  // Not a best: nothing. A new best: the card follows the confetti.
  await enterTime(page, "1500");
  await page.waitForTimeout(2000);
  await expect(nudge).toHaveCount(0);
  await enterTime(page, "900");
  await expect(nudge).toBeVisible();
  await expect(nudge).toContainText("New best! Keep your solves safe.");
  expect((await nudgeState(page)).nShownAt).toBeGreaterThan(0);

  // Not now: gone, and the next best within 30 days brings nothing.
  await nudge.getByRole("button", { name: "Not now" }).click();
  await expect(nudge).toHaveCount(0);
  expect((await nudgeState(page)).nDismissed).toBe(1);
  await enterTime(page, "800");
  await page.waitForTimeout(2000);
  await expect(nudge).toHaveCount(0);

  // 30 days later: shown again; the next attempt removes it silently (no "Not now").
  await resetPause(page);
  await enterTime(page, "700");
  await expect(nudge).toBeVisible();
  await enterTime(page, "1200");
  await expect(nudge).toHaveCount(0);
  expect((await nudgeState(page)).nDismissed).toBe(1);

  // Sync now: Settings, the Account card ringed and the sign-in button pulsing; the query is removed.
  await resetPause(page);
  await enterTime(page, "600");
  await nudge.getByRole("link", { name: "Sync now" }).click();
  await expect(page).toHaveURL(/\/settings#general$/);
  await expect(page.getByTestId("account-card")).toHaveAttribute("data-highlight", "");
  await expect(page.getByTestId("wca-sign-in")).toHaveClass(/sync-pulse/);
  await expect(page.getByTestId("wca-sign-in")).toBeInViewport();
});

test("sync nudge: never for a signed-in user or a new device", async ({ page }) => {
  let bSignedIn = true;
  await page.route("**/api/account", (route) =>
    route.fulfill({ json: { bConfigured: true, user: bSignedIn ? { id: "1", name: "User", image: null, wcaId: null } : null } }),
  );
  await page.route("**/api/sync", (route) => route.fulfill({ status: 503, json: {} }));
  await openTimer(page);
  await seedRegularUser(page);
  await page.reload();
  await setSetting(page, "Timer Mode", "Typing");
  await enterTime(page, "900");
  await page.waitForTimeout(2000);
  await expect(page.getByTestId("sync-nudge")).toHaveCount(0);

  // Signed out, but the app is only a day old on this device.
  bSignedIn = false;
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open("timeroni");
      request.onsuccess = () => resolve(request.result);
    });
    const sessions = await new Promise<{ createdAt: number }[]>((resolve) => {
      const request = db.transaction("sessions").objectStore("sessions").getAll();
      request.onsuccess = () => resolve(request.result as { createdAt: number }[]);
    });
    const tx = db.transaction("sessions", "readwrite");
    for (const session of sessions) tx.objectStore("sessions").put({ ...session, createdAt: Date.now() - 24 * 3600_000 });
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
    });
    db.close();
  });
  await page.reload();
  await enterTime(page, "800");
  await page.waitForTimeout(2000);
  await expect(page.getByTestId("sync-nudge")).toHaveCount(0);
});
