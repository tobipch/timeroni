import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { createConnection } from "mysql2/promise";
import { consoleProblems, expectPhase, openTimer, pointer, setSetting } from "./helpers";
import { sessionCookie } from "./syncAuth";

test.use({ serviceWorkers: "block" });

const sDatabase = process.env.E2E_DATABASE_URL;
const N_WEEK = 20261221;
const N_NOW = Date.UTC(2026, 11, 22, 12);
const A_EVENTS = ["333", "222", "444", "555", "666", "777", "333oh", "333bf", "333fm", "clock", "minx", "pyram", "skewb", "sq1", "444bf", "555bf", "333mbf", "fto"];

const shot = async (page: Page, sName: string): Promise<void> => {
  if (!process.env.PLAY_SHOTS) return;
  // Sheets slide in, confetti falls.
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${process.env.PLAY_SHOTS}/${test.info().project.name}-${sName}.png` });
};

async function signedIn(browser: Browser, sUserId: string, sName: string): Promise<Page> {
  const context = await browser.newContext({ serviceWorkers: "block" });
  await context.addCookies([await sessionCookie(sUserId, sName)]);
  const page = await context.newPage();
  await page.goto("/tools");
  await page.getByTestId("weekly-tile").click();
  await expect(page.getByTestId("wc-week")).toBeVisible();
  return page;
}

/** As if the scramble had been shown earlier, so that a typed time fits. */
async function backdate(sUserId: string, nMs: number): Promise<void> {
  const db = await createConnection(sDatabase ?? "");
  await db.query("update wc_attempts set started_at = started_at - ? where user_id = ? and done_at is null", [nMs, sUserId]);
  await db.end();
}

async function sendTyped(page: Page, sTime: string): Promise<void> {
  const field = page.getByRole("textbox", { name: "Enter time" });
  if (!(await field.isVisible())) await page.getByRole("button", { name: "Enter time" }).click();
  await field.fill(sTime);
  await page.getByRole("button", { name: "Send" }).click();
}

async function tapSurface(page: Page, type: "pointerdown" | "pointerup"): Promise<void> {
  await page.getByTestId("wc-surface").dispatchEvent(type, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, bubbles: true });
}

/** Solves in the database of this device, oldest first, with the name of their session. */
const savedSolves = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("timeroni");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error("IndexedDB"));
    });
    const all = <T,>(sStore: string) =>
      new Promise<T[]>((resolve) => {
        const request = db.transaction(sStore).objectStore(sStore).getAll();
        request.onsuccess = () => resolve(request.result as T[]);
      });
    const sessions = await all<{ id: string; name: string }>("sessions");
    const solves = await all<{ sessionId: string; timeMs: number; penalty: string; scramble: string; event: string; comment?: string; multi?: { solved: number; attempted: number }; createdAt: number; deleted: boolean }>("solves");
    db.close();
    return solves.sort((a, b) => a.createdAt - b.createdAt).map((s) => ({ ...s, sSession: sessions.find((x) => x.id === s.sessionId)?.name }));
  });

const attempts = (page: Page) => page.getByTestId("wc-attempts").getByRole("listitem");
const invert = (sScramble: string): string =>
  sScramble
    .trim()
    .split(/\s+/)
    .reverse()
    .map((s) => (s.endsWith("'") ? s.slice(0, -1) : s.endsWith("2") ? s : `${s}'`))
    .join(" ");

test("everyone gets the same scrambles; the ranking shows after the last solve, a tap shows the single solves", async ({ browser }, testInfo) => {
  test.skip(!sDatabase, "needs E2E_DATABASE_URL (MariaDB)");
  test.setTimeout(90_000);
  const sId = `wc-${testInfo.project.name}-${testInfo.retry}-${Date.now()}`;
  const [sAnna, sBen] = [`Anna ${sId.slice(-6)}`, `Ben ${sId.slice(-6)}`];
  const seen: string[][] = [[], []];
  const solveAll = async (page: Page, sUserId: string, aTimes: string[], aSeen: string[]) => {
    await page.getByTestId("wc-event-222").click();
    await expect(page.getByTestId("wc-ranking")).toHaveCount(0);
    await page.getByRole("button", { name: "Show scramble" }).click();
    for (const [i, sTime] of aTimes.entries()) {
      // The next scramble comes by itself.
      await expect(page.getByTestId("wc-scramble")).not.toHaveText(aSeen.at(-1) ?? "", { timeout: 15_000 });
      aSeen.push(await page.getByTestId("wc-scramble").innerText());
      await expect(page.getByTestId("wc-ranking")).toHaveCount(0);
      await backdate(sUserId, 60_000);
      await sendTyped(page, sTime);
      await expect(attempts(page).nth(i)).toHaveText(sTime);
    }
  };

  const anna = await signedIn(browser, `${sId}-a`, sAnna);
  await solveAll(anna, `${sId}-a`, ["12.10", "11.00", "13.30", "DNF", "12.50"], seen[0] ?? []);
  await expect(anna.getByTestId("wc-value")).toHaveText("12.63");
  const ben = await signedIn(browser, `${sId}-b`, sBen);
  await solveAll(ben, `${sId}-b`, ["10.10", "11.00", "10.30", "10.50", "20.00"], seen[1] ?? []);
  expect(seen[0]).toHaveLength(5);
  expect(seen[1]).toEqual(seen[0]);

  const ranking = ben.getByTestId("wc-ranking");
  const row = ranking.getByRole("button", { name: sAnna });
  await expect(row).toContainText("12.63");
  await expect(ranking.getByRole("button", { name: sBen })).toContainText("10.60");
  await row.click();
  await expect(ranking.getByTestId("wc-solves")).toHaveText("12.10(11.00)13.30(DNF)12.50");
  await row.click();
  await expect(ranking.getByTestId("wc-solves")).toHaveCount(0);

  await ben.getByRole("button", { name: "All events" }).click();
  await expect(ben.getByTestId("wc-event-222")).toContainText(/Place \d+/);
  await expect(ben.getByTestId("wc-done")).toContainText("1 / 18");
  await ben.getByRole("button", { name: "Close" }).click();
  await expect(ben.getByTestId("weekly-tile")).toContainText("1 of 18 done");
  expect(consoleProblems(anna)).toEqual([]);
  expect(consoleProblems(ben)).toEqual([]);
});

test("the timer: a result survives a reload, a solve that was left running is a DNF", async ({ browser }, testInfo) => {
  test.skip(!sDatabase, "needs E2E_DATABASE_URL (MariaDB)");
  test.setTimeout(60_000);
  const sId = `wt-${testInfo.project.name}-${testInfo.retry}-${Date.now()}`;
  const page = await signedIn(browser, sId, "Timer");
  const openEvent = async () => {
    await page.goto("/tools?tool=weekly");
    await page.getByTestId("wc-event-clock").click();
  };
  await page.getByTestId("wc-event-clock").click();
  await page.getByRole("button", { name: "Show scramble" }).click();
  await expect(page.getByTestId("wc-scramble")).toContainText("UR", { timeout: 15_000 });
  // Every solve goes to a session too; without one for the event a new one is made.
  await expect(page.getByLabel("Session for my times")).toHaveCount(0);
  await page.getByRole("switch", { name: "Add to my session" }).check();
  await expect(page.getByLabel("Session for my times")).toHaveValue("new");
  const start = async () => {
    await tapSurface(page, "pointerdown");
    await expect(page.getByTestId("wc-timer")).toHaveAttribute("data-phase", "ready");
    await tapSurface(page, "pointerup");
    await expect(page.getByTestId("wc-timer")).toHaveAttribute("data-phase", "running");
  };
  await start();
  await page.waitForTimeout(3300);
  await tapSurface(page, "pointerdown");
  await tapSurface(page, "pointerup");
  // Every solve counts: no "Redo".
  await expect(page.getByTestId("wc-pending").getByRole("button")).toHaveText(["OK", "+2", "DNF", "Send"]);
  await page.getByRole("button", { name: "+2" }).click();
  await openEvent();
  await expect(page.getByRole("button", { name: "+2" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(attempts(page).first()).toHaveText(/^5\.\d\d\+$/);
  await expect(page.getByTestId("wc-save-status")).toHaveText("Saved to Weekly Clock.");

  await expect(page.getByTestId("wc-timer")).toHaveAttribute("data-phase", "idle");
  await start();
  await openEvent();
  await expect(page.getByTestId("wc-problem")).toContainText("solve 2 is a DNF");
  await expect(attempts(page).nth(1)).toHaveText("DNF");
  await expect(page.getByTestId("wc-save-status")).toHaveText("Saved to Weekly Clock.");
  await expect(page.getByLabel("Session for my times").locator("option")).toHaveText(["Weekly Clock", "New: Weekly Clock"]);
  const aSaved = await savedSolves(page);
  expect(aSaved.map((s) => [s.sSession, s.event, s.penalty])).toEqual([
    ["Weekly Clock", "clock", "plus2"],
    ["Weekly Clock", "clock", "dnf"],
  ]);
  expect(aSaved.every((s) => s.scramble.startsWith("UR"))).toBe(true);
  // Off again: nothing more is saved.
  await page.getByRole("switch", { name: "Add to my session" }).uncheck();
  await page.getByRole("button", { name: "Show scramble" }).click();
  await expect(page.getByTestId("wc-scramble")).toBeVisible({ timeout: 15_000 });
  await backdate(sId, 60_000);
  await sendTyped(page, "9.00");
  await expect(attempts(page).nth(2)).toHaveText("9.00");
  expect(await savedSolves(page)).toHaveLength(2);
});

test("FMC counts the moves of the solution, MultiBLD takes cubes and time", async ({ browser }, testInfo) => {
  test.skip(!sDatabase, "needs E2E_DATABASE_URL (MariaDB)");
  test.setTimeout(60_000);
  const sId = `wf-${testInfo.project.name}-${testInfo.retry}-${Date.now()}`;
  const page = await signedIn(browser, sId, "Counter");
  await page.getByTestId("wc-event-333fm").click();
  await page.getByRole("switch", { name: "Add to my session" }).check();
  await page.getByRole("button", { name: "Show scramble" }).click();
  await expect(page.getByTestId("wc-clock")).toHaveText(/^(60:00|59:\d\d)$/, { timeout: 15_000 });
  const sSolution = invert(await page.getByTestId("wc-scramble").innerText());
  await page.getByRole("textbox", { name: "Solution" }).fill("R U");
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
  await page.getByRole("textbox", { name: "Solution" }).fill(sSolution);
  await expect(page.getByTestId("wc-solution-note")).toContainText("solves the scramble");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(attempts(page).first()).toHaveText(String(sSolution.split(" ").length));
  await expect(page.getByRole("button", { name: "Show scramble" })).toBeVisible();

  await page.getByRole("button", { name: "All events" }).click();
  await page.getByTestId("wc-event-333mbf").click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Cubes minus one" }).click();
  await page.getByRole("button", { name: "Show scrambles" }).click();
  await expect(page.getByTestId("wc-scramble").getByRole("listitem")).toHaveCount(2, { timeout: 15_000 });
  await page.getByRole("button", { name: "Start the clock" }).click();
  await expect(page.getByTestId("event-clock-time")).toHaveText("0:01");
  await page.getByTestId("event-clock").click();
  await backdate(sId, 20 * 60_000);
  await page.getByRole("textbox", { name: /^Time/ }).fill("12:30");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("wc-value")).toHaveText("2/2 12:30");
  await expect(page.getByTestId("wc-save-status")).toHaveText("Saved to Weekly MultiBLD.");
  const [fmc, multi] = await savedSolves(page);
  expect(fmc).toMatchObject({ sSession: "Weekly FMC", event: "333fm", timeMs: sSolution.split(" ").length * 1000, penalty: "none", comment: sSolution });
  expect(multi).toMatchObject({ sSession: "Weekly MultiBLD", event: "333mbf", timeMs: 750_000, penalty: "none", multi: { solved: 2, attempted: 2 } });
  expect(multi?.scramble.split("\n")).toHaveLength(2);
  expect(consoleProblems(page)).toEqual([]);
});

/** WCAG 2.1 A/AA, as in a11y.spec.ts. */
async function violations(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return result.violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

const signIn = (page: Page, bIn: boolean) => page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: bIn ? { id: "1", name: "Me", image: null, wcaId: null, bAdmin: false } : null } }));
const mockSync = (page: Page) => page.route("**/api/sync", (route) => route.fulfill({ json: { v: 2, rejected: [], records: [], nRev: 0, bMore: false, nInvalid: 0 } }));

test("signed out: sign in to take part", async ({ page }) => {
  await signIn(page, false);
  await page.goto("/tools");
  await expect(page.getByTestId("weekly-tile")).toContainText("sign in to take part");
  await page.getByTestId("weekly-tile").click();
  await expect(page.getByRole("heading", { name: "Sign in to take part" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in with WCA" })).toBeVisible();
  expect(consoleProblems(page)).toEqual([]);
});

test("a result that is checked, last week's winners, and no connection", async ({ page }) => {
  await signIn(page, true);
  await mockSync(page);
  let bOffline = false;
  await page.route("**/api/weekly", (route) => {
    if (bOffline) return route.abort();
    const request = route.request().postDataJSON() as { action: string; week?: number };
    const nWeek = request.week ?? N_WEEK + 7;
    const nNow = N_NOW + 7 * 86_400_000;
    if (request.action === "list") {
      const events = A_EVENTS.map((event) => ({ event, nDone: event === "333" ? 5 : 0, nPlace: event === "444" ? 4 : null, status: event === "333" ? "review" : "ok", sWinner: nWeek === N_WEEK && event === "222" ? "Lena Muster" : null }));
      return route.fulfill({ json: { kind: "list", nWeek, nNow, events } });
    }
    const aRanking = [{ nPlace: 1, sName: "Lena Muster", sWcaId: "2016LENA01", sValue: "9.36", aAttempts: ["9.10", "(8.90)", "9.50", "(10.20)", "9.48"], bMe: false }];
    return route.fulfill({ json: { kind: "event", nWeek, nNow, event: "333", aAttempts: ["6.81", "6.42", "7.15", "6.59", "7.02"], sValue: "6.81", sOfficial: "12.60", status: "review", open: null, aRanking } });
  });
  await page.goto("/tools#weekly");
  await expect(page.getByTestId("wc-week")).toHaveText("Week 53");
  await expect(page.getByTestId("wc-event-444")).toContainText("Place 4");
  const both = async () => {
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      expect(await violations(page)).toEqual([]);
    }
  };
  await both();
  await page.getByTestId("wc-event-333").click();
  await expect(page.getByTestId("wc-notice")).toContainText("Your 6.81 is much better than your official 12.60. An admin will check it.");
  await page.getByRole("button", { name: /Lena Muster/ }).click();
  await expect(page.getByRole("link", { name: "WCA profile" })).toHaveAttribute("href", "https://www.worldcubeassociation.org/persons/2016LENA01");
  await both();
  await page.getByRole("button", { name: "All events" }).click();
  await expect(page.getByTestId("wc-event-333")).toContainText("Being checked");
  await page.getByRole("button", { name: "Week before" }).click();
  await expect(page.getByTestId("wc-week")).toHaveText("Week 52");
  await expect(page.getByTestId("wc-event-222")).toContainText("Won by Lena");
  await expect(page.getByRole("button", { name: "Week before" })).toBeDisabled();
  bOffline = true;
  await page.getByRole("button", { name: "Week after" }).click();
  await expect(page.getByText("No connection. Check your internet and try again.")).toBeVisible();
  bOffline = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("wc-week")).toHaveText("Week 53");
});

/** One 2x2 event on a server of its own: five attempts, the ranking after the last one. */
async function mockEvent(page: Page): Promise<{ nTimeMs: number; penalty: string }[]> {
  const aResults: { nTimeMs: number; penalty: string }[] = [];
  let bOpen = false;
  const text = (r: { nTimeMs: number; penalty: string }) => (r.penalty === "dnf" ? "DNF" : `${((r.nTimeMs + (r.penalty === "plus2" ? 2000 : 0)) / 1000).toFixed(2)}${r.penalty === "plus2" ? "+" : ""}`);
  await page.route("**/api/weekly", (route) => {
    const request = route.request().postDataJSON() as { action: string; nTimeMs: number; penalty: string };
    if (request.action === "list") {
      const events = A_EVENTS.map((event) => ({ event, nDone: event === "222" ? aResults.length : 0, nPlace: null, status: "ok", sWinner: null }));
      return route.fulfill({ json: { kind: "list", nWeek: N_WEEK, nNow: N_NOW, events } });
    }
    if (request.action === "result") {
      if (request.penalty !== "dnf" && request.nTimeMs < 400) return route.fulfill({ status: 400, json: { error: "record" } });
      aResults.push({ nTimeMs: request.nTimeMs, penalty: request.penalty });
      bOpen = false;
    }
    if (request.action === "start") bOpen = true;
    const bDone = aResults.length === 5;
    const aAttempts = aResults.map(text);
    const open = bOpen ? { n: aResults.length + 1, nStartedAt: N_NOW, nCubes: null, aScrambles: [`R U F R${"2".repeat(aResults.length % 2)} U2`] } : null;
    const row = (nPlace: number, sName: string, sValue: string, bMe: boolean) => ({ nPlace, sName, sWcaId: null, sValue, aAttempts, bMe });
    const aRanking = bDone ? [row(1, "Lena Muster", "3.10", false), row(2, "Anna Muster", "8.00", true)] : null;
    return route.fulfill({ json: { kind: "event", nWeek: N_WEEK, nNow: N_NOW, event: "222", aAttempts, sValue: bDone ? "8.00" : null, sOfficial: null, status: "ok", open, aRanking } });
  });
  return aResults;
}

test("an event in the normal timer: own session or a temporary one, +2 before sending, ranking at the end", async ({ page }) => {
  await signIn(page, true);
  await mockSync(page);
  const aResults = await mockEvent(page);
  await openTimer(page);
  await page.goto("/tools?tool=weekly");
  await page.getByTestId("wc-event-222").click();
  await expect(page.getByLabel("Solve in")).toHaveValue("new");
  await shot(page, "weekly-1-start");
  await page.getByRole("button", { name: "Solve in my timer" }).click();
  await expect(page.getByTestId("scramble")).toHaveText("R U F R U2");
  await expect(page.getByTestId("session-picker")).toContainText("Weekly 2x2");
  const board = page.getByTestId("weekly-board");
  await expect(board).toContainText("now");
  await shot(page, "weekly-2-turn");

  // The normal timer: hold, let go, stop. The time waits for "Send", so the penalty can be set.
  await pointer(page, "pointerdown");
  await expectPhase(page, "ready");
  await pointer(page, "pointerup");
  await expectPhase(page, "running");
  await page.waitForTimeout(600);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expect(page.getByRole("button", { name: /^Send \d\.\d\d$/ })).toBeVisible();
  await page.getByRole("button", { name: "+2" }).click();
  await expect(page.getByRole("button", { name: /^Send \d\.\d\d\+$/ })).toBeVisible();
  await shot(page, "weekly-3-send");
  // No second attempt meanwhile.
  await pointer(page, "pointerdown");
  await expectPhase(page, "result");
  await pointer(page, "pointerup");
  expect(aResults).toEqual([]);
  await page.getByRole("button", { name: /^Send/ }).click();
  await expect(page.getByTestId("scramble")).toHaveText("R U F R2 U2");
  expect(aResults.map((r) => r.penalty)).toEqual(["plus2"]);

  // Typed; a time the server refuses can be typed again.
  // Another tab in between: the event goes on, and nobody waits, so there is no dot.
  await setSetting(page, "Timer Mode", "Typing");
  await expect(page.getByTestId("scramble")).toHaveText("R U F R2 U2");
  const type = async (sTime: string) => {
    await page.getByRole("textbox", { name: "Enter time" }).fill(sTime);
    await page.getByRole("textbox", { name: "Enter time" }).press("Enter");
  };
  await type("0.30");
  await page.getByRole("button", { name: "Send 0.30" }).click();
  await expect(page.getByTestId("race-wait")).toContainText("faster than the world record");
  await page.getByRole("button", { name: "Type the time again" }).click();
  await type("8.00");
  await expect(page.getByRole("button", { name: "Send 8.00" })).toBeVisible();

  // Left before it was sent: the event page has the time, and does not add it to a session twice.
  await board.click();
  await shot(page, "weekly-4-sheet");
  await page.getByRole("button", { name: "Leave" }).click();
  await expect(page.getByTestId("race-temporary")).toContainText("Your 2 solves from this event");
  await page.getByRole("button", { name: "Keep as session" }).click();
  await expect(board).toHaveCount(0);
  await expect(page.getByTestId("session-picker")).not.toContainText("Weekly");
  await page.goto("/tools?tool=weekly");
  await page.getByTestId("wc-event-222").click();
  await page.getByRole("switch", { name: "Add to my session" }).check();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(attempts(page).nth(1)).toHaveText("8.00");
  expect(await savedSolves(page)).toHaveLength(3);

  // On in the timer, in the session kept before; the session of before comes back at the end.
  await expect(page.getByTestId("wc-scramble")).toBeVisible();
  await page.getByRole("button", { name: "Continue in my timer" }).click();
  for (let n = 3; n <= 5; n++) {
    await type(n === 4 ? "DNF" : "8.00");
    await page.getByRole("button", { name: /^Send/ }).click();
    await expect.poll(() => aResults.length).toBe(n);
  }
  const end = page.getByTestId("weekly-end");
  await expect(end).toContainText("Place 2 of 2");
  await expect(end.getByTestId("wc-ranking")).toContainText("Lena Muster");
  await expect(end.getByTestId("race-temporary")).toHaveCount(0);
  await shot(page, "weekly-5-end");
  await end.getByRole("button", { name: "All events" }).click();
  await expect(page.getByTestId("wc-event-222")).toBeVisible();
  const aSaved = (await savedSolves(page)).filter((s) => !s.deleted);
  expect(aSaved.map((s) => [s.sSession, s.timeMs > 0 || s.penalty === "dnf"])).toEqual(Array.from({ length: 5 }, () => ["Weekly 2x2", true]));
  await page.goto("/");
  await expect(page.getByTestId("session-picker")).not.toContainText("Weekly");
});
