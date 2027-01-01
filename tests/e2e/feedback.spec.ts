import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, openTimer, swipe } from "./helpers";

// The API is mocked (the server rules are covered by tests/unit/feedback.test.ts).
test.use({ serviceWorkers: "block" });

const S_KEY = "timeroni.feedback.v1";

const patchSettings = (page: Page, patch: Record<string, unknown>) =>
  page.evaluate((patch) => {
    const sKey = "timeroni.settings.v1";
    localStorage.setItem(sKey, JSON.stringify({ ...(JSON.parse(localStorage.getItem(sKey) ?? "{}") as object), ...patch }));
  }, patch);

/** 100 solves in the first session, which was created 8 days ago; the install banner is snoozed. */
async function seedRegularUser(page: Page) {
  await patchSettings(page, { nInstallHintHiddenUntil: Number.MAX_SAFE_INTEGER });
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("timeroni");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const tx = db.transaction(["sessions", "solves"], "readwrite");
    const nStart = Date.now() - 8 * 24 * 3600_000;
    const all = tx.objectStore("sessions").getAll();
    all.onsuccess = () => {
      const session = all.result[0] as { id: string };
      tx.objectStore("sessions").put({ ...session, createdAt: nStart });
      for (let i = 0; i < 100; i++) {
        const nAt = nStart + i * 60_000;
        tx.objectStore("solves").put({ id: crypto.randomUUID(), sessionId: session.id, timeMs: 10_000 + i, penalty: "none", scramble: "R U R' U'", event: "333", createdAt: nAt, updatedAt: nAt, deleted: false });
      }
    };
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
}

const state = (page: Page) => page.evaluate((sKey) => JSON.parse(localStorage.getItem(sKey) ?? "{}") as { nAnsweredAt?: number; nDismissed?: number }, S_KEY);

test("settings: feedback is sent without sign-in; a failed send keeps the text", async ({ page }) => {
  const aBodies: unknown[] = [];
  let nStatus = 429;
  await page.route("**/api/feedback", (route) => {
    aBodies.push(route.request().postDataJSON());
    return route.fulfill({ status: nStatus });
  });
  await page.goto("/settings");
  await page.getByTestId("feedback-row").click();
  const sheet = page.getByRole("dialog", { name: "What would you improve?" });
  await expect(sheet.getByRole("button", { name: "Send" })).toBeDisabled();
  await sheet.getByLabel("Your feedback").fill("A dark blue theme");
  await sheet.getByRole("button", { name: "Send" }).click();
  await expect(sheet.getByRole("alert")).toContainText("limit for today");
  // Closed and opened again: the text is still there.
  await sheet.getByRole("button", { name: "Close" }).click();
  await page.getByTestId("feedback-row").click();
  await expect(sheet.getByLabel("Your feedback")).toHaveValue("A dark blue theme");
  nStatus = 204;
  await sheet.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("dialog", { name: "Thank you!" })).toBeVisible();
  expect(aBodies).toHaveLength(2);
  expect(aBodies[1]).toMatchObject({ text: "A dark blue theme", bWithAccount: false });
});

test("signed in: the form says that the WCA account is sent along", async ({ page }) => {
  let body: unknown = null;
  await page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: { id: "1", name: "Anna", image: null, wcaId: "2016ABCD01" } } }));
  await page.route("**/api/sync", (route) => route.fulfill({ json: { v: 2, rejected: [], records: [], nRev: 0, bMore: false, nInvalid: 0 } }));
  await page.route("**/api/feedback", (route) => {
    body = route.request().postDataJSON();
    return route.fulfill({ status: 204 });
  });
  await page.goto("/settings");
  await expect(page.getByTestId("account-row")).toContainText("Anna");
  await page.getByTestId("feedback-row").click();
  const sheet = page.getByRole("dialog", { name: "What would you improve?" });
  await expect(sheet).toContainText("Sent with your WCA name and ID");
  await expect(sheet).not.toContainText("without your name");
  await sheet.getByLabel("Your feedback").fill("Keep the screen on");
  await sheet.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("dialog", { name: "Thank you!" })).toBeVisible();
  expect(body).toMatchObject({ text: "Keep the screen on", bWithAccount: true });
});

test("banner: for regular users on opening the timer, gone with the next solve, X pauses it", async ({ page }) => {
  await openTimer(page);
  const hint = page.getByTestId("feedback-hint");
  await expect(hint).toHaveCount(0);
  await seedRegularUser(page);
  await patchSettings(page, { timerMode: "typing" });
  await page.reload();
  await expect(hint).toBeVisible();
  await page.getByLabel("Enter time").fill("12.34");
  await page.getByRole("button", { name: "Save time" }).click();
  await expect(hint).toHaveCount(0);
  expect((await state(page)).nDismissed ?? 0).toBe(0);
  // Not answered: back on the next start.
  await page.reload();
  await hint.getByRole("button", { name: "Dismiss" }).click();
  await expect(hint).toHaveCount(0);
  expect((await state(page)).nDismissed).toBe(1);
  await page.reload();
  await expect(page.getByTestId("session-picker")).not.toHaveText("Loading...");
  await page.waitForTimeout(500);
  await expect(hint).toHaveCount(0);
});

test("banner: writing and sending in place never starts the timer", async ({ page, isMobile }) => {
  await page.route("**/api/feedback", (route) => route.fulfill({ status: 204 }));
  await openTimer(page);
  await seedRegularUser(page);
  await page.reload();
  const hint = page.getByTestId("feedback-hint");
  // On phones it stands above the bottom cards: the averages stay readable (user request).
  if (isMobile) {
    const [banner, card] = await Promise.all([hint.boundingBox(), page.getByTestId("timer-stats").boundingBox()]);
    expect((banner?.y ?? 0) + (banner?.height ?? 0)).toBeLessThanOrEqual(card?.y ?? 0);
  }
  await hint.getByLabel("Your feedback").click();
  await page.keyboard.type("Bigger scramble text please");
  await expect(page.locator("[data-phase]").first()).toHaveAttribute("data-phase", "idle");
  await hint.getByRole("button", { name: "Send" }).click();
  await expect(hint).toContainText("Thank you!");
  await expect(hint).toHaveCount(0, { timeout: 8000 });
  expect((await state(page)).nAnsweredAt).toBeGreaterThan(0);
});

test("banner: gives way to the penalty bar on the low screen of a phone browser", async ({ page, isMobile }) => {
  test.skip(!isMobile, "phones only");
  await page.setViewportSize({ width: 390, height: 664 });
  await openTimer(page);
  await seedRegularUser(page);
  await page.reload();
  const hint = page.getByTestId("feedback-hint");
  await expect(hint).toBeVisible();
  await swipe(page, "down");
  await expect(hint).toBeHidden();
  await page.getByTestId("post-solve").getByRole("button", { name: "+2" }).click();
  await expect(page.getByTestId("time")).toHaveText(/\+$/);
  await swipe(page, "up");
  await expect(hint).toBeVisible();
});

test("banner: never together with another banner", async ({ page }) => {
  await openTimer(page);
  await seedRegularUser(page);
  await page.reload();
  const hint = page.getByTestId("feedback-hint");
  await expect(hint).toBeVisible();
  await page.evaluate(() => {
    const el = document.createElement("div");
    el.className = "app-banners";
    document.querySelector("[data-testid=feedback-hint]")?.before(el);
  });
  await expect(hint).toBeHidden();
});

test("admin page: archiving empties the inbox; the archive opens in place, read only", async ({ page }) => {
  const aAll = [
    { id: 2, at: Date.UTC(2026, 11, 22, 18), text: "Second idea", device: "iPhone", bInstalled: true, sName: "Anna", sWcaId: "2016ABCD01" },
    { id: 1, at: Date.UTC(2026, 11, 21, 18), text: "First idea", device: "Computer", bInstalled: false, sName: null, sWcaId: null },
  ];
  const setArchived = new Set<number>();
  await page.route("**/api/admin/feedback*", (route) => {
    if (route.request().method() === "POST") setArchived.add((route.request().postDataJSON() as { id: number }).id);
    const bArchive = route.request().url().endsWith("?archive=1");
    return route.fulfill({ json: { nOpen: aAll.length - setArchived.size, nArchived: setArchived.size, aItems: aAll.filter((item) => setArchived.has(item.id) === bArchive) } });
  });
  const none = { nVisits: 0, lcp: null, fcp: null, ttfb: null, inp: null, cls: null, scramble: null };
  await page.route("**/api/admin", (route) =>
    route.fulfill({
      json: {
        nGeneratedAt: Date.now(),
        accounts: { nTotal: 1, nWithData: 1, nNew1: 0, nNew7: 0, nNew30: 0, nActive1: 0, nActive7: 0, nActive30: 0 },
        data: { nSolves: 0, nDeletedSolves: 0, nSessions: 0, nSolves1: 0, nSolves7: 0, nSolves30: 0 },
        trend: { nStart: Date.UTC(2026, 10, 29), aAccounts: [1], aSolves: [0], nSolvesBefore: 0 },
        storage: { nDatabaseBytes: 1, nSyncBytes: 1, nLimitBytes: 1e9 },
        rooms: { nPrestigeRooms: 0, nPrestigePlayers: 0, nBattleRooms: 0, nBattlePlayers: 0 },
        signals: { aCounts: [], aErrors: [] },
        vitals: { last7: none, last28: none, aDevices: [], aRoutes: [], aSolves: [] },
        limit: { nRecordLimit: 500_000, aAccounts: [] },
      },
    }),
  );
  await page.goto("/admin");
  const card = page.getByTestId("admin-feedback");
  const item = card.getByRole("listitem");
  const tabs = page.getByRole("group", { name: "Section" });
  await expect(item).toHaveCount(2);
  await expect(tabs.getByRole("button", { name: "Inbox 2" })).toBeVisible();
  await expect(item.first()).toContainText("iPhone, installed");
  await expect(item.first().getByRole("link", { name: "2016ABCD01" })).toHaveAttribute("href", "https://www.worldcubeassociation.org/persons/2016ABCD01");
  await expect(item.last().getByRole("link")).toHaveCount(0);
  // The way to the archive is always there, also with open entries and nothing archived (user request).
  await card.getByRole("button", { name: "Archive (0)" }).click();
  await expect(card).toContainText("The archive is empty.");
  await card.getByRole("button", { name: "Back" }).click();
  await expect(item).toHaveCount(2);
  await item.first().getByRole("button", { name: "Archive" }).click();
  await expect(item).toHaveCount(1);
  await item.first().getByRole("button", { name: "Archive" }).click();
  await expect(card).toContainText("No new feedback.");
  await expect(tabs.getByRole("button", { name: "Inbox", exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Archive (2)" }).click();
  await expect(card.getByRole("heading", { name: "Feedback archive" })).toBeVisible();
  await expect(item).toHaveCount(2);
  await expect(item.getByRole("button")).toHaveCount(0);
  await card.getByRole("button", { name: "Back" }).click();
  await expect(card).toContainText("No new feedback.");
  expect(consoleProblems(page)).toEqual([]);
});
