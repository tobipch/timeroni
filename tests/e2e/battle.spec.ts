import { expect, test, type Browser, type Page } from "@playwright/test";
import { consoleProblems, openTimer, sendRoomTime } from "./helpers";

const bDb = Boolean(process.env.E2E_DATABASE_URL);

async function openBattle(page: Page): Promise<void> {
  await openTimer(page);
  await page.goto("/tools");
  await page.getByRole("button", { name: /Cube Battle/ }).click();
  await expect(page.getByTestId("battle")).toBeVisible();
}

/** Below 1100 px the results are behind "Standings"; wider, a big table shows them (rooms.spec). */
async function narrow(page: Page): Promise<void> {
  if ((page.viewportSize()?.width ?? 0) >= 1100) await page.setViewportSize({ width: 1000, height: 720 });
}

async function device(browser: Browser, sName: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await narrow(page);
  await openBattle(page);
  await page.getByLabel("Your name").fill(sName);
  return page;
}

/** A press or release on the player's timer (synthetic touch). */
async function touch(page: Page, type: "pointerdown" | "pointerup"): Promise<void> {
  await page.evaluate((sType) => {
    const el = document.querySelector("[data-testid=cb-surface]");
    if (!el) throw new Error("battle surface missing");
    el.dispatchEvent(new PointerEvent(sType, { pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, bubbles: true, cancelable: true }));
  }, type);
}

test("without the server the lobby says Cube Battle is not available", async ({ page }) => {
  test.skip(bDb, "runs without a database");
  await openBattle(page);
  await page.getByLabel("Your name").fill("Tobi");
  await page.getByRole("button", { name: "Create room" }).click();
  await expect(page.getByTestId("cb-problem")).toHaveText(/not available/);
  expect(consoleProblems(page).filter((s) => !/503/.test(s))).toEqual([]);
});

test("an invite link opens Cube Battle with the room code filled in", async ({ page }) => {
  await openTimer(page);
  await page.goto("/tools?tool=battle&room=abcd");
  await expect(page.getByTestId("battle")).toBeVisible();
  await expect(page.getByLabel("Or room code")).toHaveValue("ABCD");
  await expect(page.getByLabel("Your name")).toBeFocused();
  expect(new URL(page.url()).search).toBe("");
  expect(consoleProblems(page)).toEqual([]);
});

test("invite: QR code and link, the link joins the room", async ({ browser }) => {
  test.skip(!bDb, "needs E2E_DATABASE_URL (MariaDB) for the rooms");
  const a = await device(browser, "Anna");
  await a.getByRole("button", { name: "Create room" }).click();
  const sCode = (await a.getByTestId("cb-code").textContent()) ?? "";
  await a.getByRole("button", { name: "Invite" }).click();
  await expect(a.getByRole("img", { name: `QR code for room ${sCode}` })).toBeVisible();
  const sUrl = (await a.getByTestId("cb-invite-url").textContent()) ?? "";
  expect(sUrl).toMatch(new RegExp(`/tools\\?tool=battle&room=${sCode}$`));

  const b = await (await browser.newContext()).newPage();
  await openTimer(b);
  await b.goto(sUrl);
  await b.getByLabel("Your name").fill("Ben");
  await b.getByRole("button", { name: "Join" }).click();
  await expect(b.getByTestId("cb-code")).toHaveText(sCode);
  await expect(a.getByTestId("cb-players").getByRole("listitem")).toHaveCount(2, { timeout: 10_000 });
});

test("two devices battle: same scramble, winner, event switch for everyone", async ({ browser }) => {
  test.skip(!bDb, "needs E2E_DATABASE_URL (MariaDB) for the rooms");
  test.setTimeout(90_000);
  const a = await device(browser, "Anna");
  await a.getByRole("button", { name: "Create room" }).click();
  const sCode = (await a.getByTestId("cb-code").textContent()) ?? "";
  expect(sCode).toMatch(/^[A-Z]{4}$/);

  const b = await device(browser, "Ben");
  await b.getByLabel("Or room code").fill(sCode);
  await b.getByRole("button", { name: "Join" }).click();
  await expect(a.getByTestId("cb-players").getByRole("listitem")).toHaveCount(2, { timeout: 10_000 });

  // Both devices show the scramble the server stored.
  await expect(a.getByTestId("cb-scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  const sScramble = (await a.getByTestId("cb-scramble").textContent()) ?? "";
  expect(sScramble.split(" ").length).toBeGreaterThan(10);
  await expect(b.getByTestId("cb-scramble")).toHaveText(sScramble, { timeout: 10_000 });

  // Anna times a solve (it covers the whole screen while running), then types 12.50 instead.
  await touch(a, "pointerdown");
  await expect(a.getByTestId("cb-timer")).toHaveAttribute("data-phase", "ready");
  await touch(a, "pointerup");
  await expect(a.getByTestId("cb-timer")).toHaveCSS("position", "fixed");
  await touch(a, "pointerdown");
  await touch(a, "pointerup");
  await expect(a.getByTestId("cb-pending")).toBeVisible();
  await a.getByRole("button", { name: "Redo" }).click();
  await sendRoomTime(a, "12.50");
  await expect(a.getByTestId("cb-sent")).toHaveText("Waiting for Ben...");
  await expect(b.getByTestId("cb-players")).toContainText("done", { timeout: 10_000 });

  await sendRoomTime(b, "9.87");
  // Both at once: the notice goes away after a few seconds.
  await Promise.all([a, b].map((page) => expect(page.getByTestId("cb-notice")).toContainText("Ben won round 1", { timeout: 10_000 })));
  for (const page of [a, b]) {
    await page.getByRole("button", { name: "Standings" }).click();
    const result = page.getByTestId("cb-result");
    await expect(result).toContainText("Round 1", { timeout: 10_000 });
    await expect(result.locator("[data-winner]")).toContainText("Ben");
    await expect(result).toContainText("+2.630");
    await expect(page.getByTestId("cb-standings").locator("tbody tr").first()).toContainText("Ben");
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
    await expect(page.getByTestId("cb-round")).toHaveText(/Round 2/);
  }

  // Ben switches everyone to 2x2: Anna sees a notice and the new round with a 2x2 scramble.
  await b.getByTestId("cb-event").click();
  await b.getByTestId("cb-events").getByRole("button", { name: "2x2" }).click();
  await b.getByRole("button", { name: "Switch everyone to 2x2" }).click();
  await expect(b.getByTestId("cb-round")).toHaveText(/Round 3/);
  await expect(a.getByTestId("cb-notice")).toHaveText("Ben switched to 2x2", { timeout: 10_000 });
  await expect(a.getByTestId("cb-event")).toHaveText("2x2");
  await expect(a.getByTestId("cb-scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  const s2x2 = (await a.getByTestId("cb-scramble").textContent()) ?? "";
  // A 2x2 scramble: short, no wide moves or D / B turns as in the 3x3 one.
  expect(s2x2).not.toBe(sScramble);
  expect(s2x2.split(" ").length).toBeLessThan(15);
  await expect(b.getByTestId("cb-scramble")).toHaveText(s2x2, { timeout: 10_000 });

  // A leave is seen by the other device.
  await b.getByRole("button", { name: "Room menu" }).click();
  await b.getByRole("button", { name: "Leave room" }).click();
  await expect(b.getByRole("button", { name: "Create room" })).toBeVisible();
  await expect(a.getByTestId("cb-players").getByRole("listitem")).toHaveCount(1, { timeout: 10_000 });

  expect(consoleProblems(a)).toEqual([]);
  expect(consoleProblems(b)).toEqual([]);
});

test("a tournament of two: draw, match with the same scramble, points, podium", async ({ browser }) => {
  test.skip(!bDb, "needs E2E_DATABASE_URL (MariaDB) for the rooms");
  test.setTimeout(90_000);
  const a = await device(browser, "Anna");
  await a.getByRole("button", { name: "Create room" }).click();
  const sCode = (await a.getByTestId("cb-code").textContent()) ?? "";
  await a.getByRole("button", { name: "Tournament" }).click();
  await expect(a.getByTestId("cup-setup")).toContainText("Invite at least one more player.");
  await expect(a.getByRole("button", { name: "Start tournament" })).toBeDisabled();

  const b = await device(browser, "Ben");
  await b.getByLabel("Or room code").fill(sCode);
  await b.getByRole("button", { name: "Join" }).click();
  await expect(a.getByTestId("cup-players").getByRole("listitem")).toHaveCount(2, { timeout: 10_000 });
  await a.getByRole("button", { name: "Start tournament" }).click();

  await a.getByRole("button", { name: "Start against Ben" }).click();
  await b.getByRole("button", { name: "Start against Anna" }).click({ timeout: 10_000 });
  for (const [n, sBen] of ["9.87", "8.00"].entries()) {
    await expect(a.getByTestId("cb-scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
    const sScramble = (await a.getByTestId("cb-scramble").textContent()) ?? "";
    await expect(b.getByTestId("cb-scramble")).toHaveText(sScramble, { timeout: 10_000 });
    await sendRoomTime(a, "12.50");
    // Ben sees that Anna is done, not her time.
    await expect(b.getByTestId("cup-foe")).toContainText("done", { timeout: 10_000 });
    await sendRoomTime(b, sBen);
    await expect(b.getByTestId("cup-result")).toContainText(n === 0 ? "Your point" : "You won the final!", { timeout: 10_000 });
    await expect(a.getByTestId("cup-result")).toContainText(n === 0 ? "Point for Ben" : "Ben wins the match", { timeout: 10_000 });
    await expect(a.getByTestId("cup-foe")).toContainText(sBen);
    for (const page of [a, b]) await page.getByRole("button", { name: n === 0 ? "Next solve" : "Continue", exact: true }).click();
  }
  await expect(b.getByTestId("cup-end")).toContainText("You win the tournament!");
  await expect(a.getByTestId("cup-end")).toContainText("Ben wins the tournament");
  await expect(a.getByTestId("cup-place-2")).toContainText("Anna");
  await a.getByRole("button", { name: "New tournament" }).click();
  await expect(b.getByTestId("cup-setup")).toBeVisible({ timeout: 10_000 });
  expect(consoleProblems(a)).toEqual([]);
  expect(consoleProblems(b)).toEqual([]);
});

test.describe("server mocked", () => {
  // The service worker would pass /api/battle on past page.route (WebKit).
  test.use({ serviceWorkers: "block" });

  test("own times into a session, and playing together shows the sum (server mocked)", async ({ page }) => {
    // A fake /api/battle: one open round with a scramble, Anna done, two earlier rounds.
    let mode = "battle";
    let nVersion = 5;
    let nMyMs: number | null = null;
    const e = (pid: string, name: string, ms: number) => ({ pid, name, ms });
    const state = (sMe: string) => ({
      code: "KXRT",
      nVersion,
      nRound: 3,
      event: "333",
      mode,
      sScramble: "R U2 F' L2 D",
      notice: null,
      members: [
        { pid: sMe, name: "Tobi", bActive: true, nSince: 1 },
        { pid: "p-anna", name: "Anna", bActive: true, nSince: 1 },
      ],
      aSubmitted: ["p-anna", ...(nMyMs === null ? [] : [sMe])],
      nMyMs,
      rounds: [1, 2].map((n) => ({ n, event: "333", scramble: "R U", mode, entries: [e(sMe, "Tobi", 11000 + n * 100), e("p-anna", "Anna", 10000 + n * 200)] })),
    });
    await page.route("**/api/battle", async (route) => {
      const request = route.request().postDataJSON() as { action: string; pid: string; mode?: string; ms?: number; nVersion?: number };
      if (request.action === "mode" && request.mode) mode = request.mode;
      if (request.action === "submit" && request.ms !== undefined) nMyMs = request.ms;
      if (request.action === "mode" || request.action === "submit") nVersion++;
      if (request.action === "poll" && request.nVersion === nVersion) return route.fulfill({ json: { bUnchanged: true, nVersion } });
      await route.fulfill({ json: { bUnchanged: false, state: state(request.pid) } });
    });
    await narrow(page);
    await openBattle(page);
    await page.getByLabel("Your name").fill("Tobi");
    await page.getByRole("button", { name: "Create room" }).click();
    await expect(page.getByTestId("cb-players").getByRole("listitem")).toHaveCount(2);

    // Times into the active 3x3 session (the default "Session 1").
    await page.getByRole("switch", { name: "Add to my session" }).check();
    await page.getByRole("button", { name: "Room menu" }).click();
    await expect(page.getByLabel("Session for my times")).toHaveValue(/.+/);
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Enter time" }).click();
    // Straight into typing, Enter sends.
    await expect(page.getByRole("textbox", { name: "Enter time" })).toBeFocused();
    await page.getByRole("textbox", { name: "Enter time" }).fill("12.34");
    await page.getByRole("textbox", { name: "Enter time" }).press("Enter");
    await expect(page.getByTestId("cb-save-status")).toHaveText("Saved to Session 1.");

    // Together: the last sum on the room screen, the round and the team numbers in the sheet.
    await page.getByTestId("cb-mode").getByRole("button", { name: "Together" }).click();
    await expect(page.getByTestId("cb-round")).toContainText("last sum 21.600");
    await page.getByRole("button", { name: "Results" }).click();
    await expect(page.getByTestId("cb-team-sum")).toHaveText("21.600");
    await expect(page.getByTestId("cb-team-best-sum")).toHaveText("21.300");
    await expect(page.getByTestId("cb-standings")).toHaveCount(0);

    await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Back to the tools" }).click();
    await page.goto("/sessions");
    await expect(page.getByRole("button", { name: /^Session 1,.*1 solve/ })).toBeVisible();
  });

  test("leaving while a poll is on its way shows no wrong message in the lobby (server mocked)", async ({ page }) => {
    let answerPoll: (() => void) | null = null;
    await page.route("**/api/battle", async (route) => {
      const request = route.request().postDataJSON() as { action: string; pid: string };
      const members = [{ pid: request.pid, name: "Tobi", bActive: true, nSince: 1 }];
      const state = { code: "KXRT", nVersion: 1, nRound: 1, event: "333", mode: "battle", sScramble: "R U2 F'", notice: null, members, aSubmitted: [], nMyMs: null, rounds: [] };
      if (request.action === "poll") {
        // Answered only after the leave: the empty room is deleted by then.
        await new Promise<void>((resolve) => (answerPoll = resolve));
        return route.fulfill({ status: 404, json: { error: "room" } });
      }
      await route.fulfill({ json: request.action === "leave" ? { bUnchanged: true, nVersion: 2 } : { bUnchanged: false, state } });
    });
    await openBattle(page);
    await page.getByLabel("Your name").fill("Tobi");
    await page.getByRole("button", { name: "Create room" }).click();
    await page.getByRole("button", { name: "Room menu" }).click();
    await expect.poll(() => answerPoll !== null).toBe(true);
    await page.getByRole("button", { name: "Leave room" }).click();
    await expect(page.getByRole("button", { name: "Create room" })).toBeVisible();
    const answered = page.waitForResponse((res) => res.url().includes("/api/battle") && res.status() === 404);
    answerPoll!();
    await answered;
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 200)));
    await expect(page.getByText("This room does not exist (any more).")).toHaveCount(0);
  });

  test("asks every second while only the others are missing (server mocked)", async ({ page }) => {
    const aPollsWaiting: number[] = [];
    let nMyMs: number | null = null;
    let nVersion = 1;
    await page.route("**/api/battle", async (route) => {
      const request = route.request().postDataJSON() as { action: string; pid: string; ms?: number };
      if (request.action === "submit") {
        nMyMs = request.ms ?? null;
        nVersion++;
      }
      if (request.action === "poll") {
        if (nMyMs !== null) aPollsWaiting.push(Date.now());
        return route.fulfill({ json: { bUnchanged: true, nVersion } });
      }
      const members = [request.pid, "p-anna"].map((pid) => ({ pid, name: pid === "p-anna" ? "Anna" : "Tobi", bActive: true, nSince: 1 }));
      const state = { code: "KXRT", nVersion, nRound: 1, event: "333", mode: "battle", sScramble: "R U2 F'", notice: null, members, aSubmitted: nMyMs === null ? [] : [request.pid], nMyMs, rounds: [] };
      await route.fulfill({ json: { bUnchanged: false, state } });
    });
    await openBattle(page);
    await page.getByLabel("Your name").fill("Tobi");
    await page.getByRole("button", { name: "Create room" }).click();
    await page.getByRole("button", { name: "Enter time" }).click();
    await page.getByRole("textbox", { name: "Enter time" }).fill("12.34");
    await page.getByRole("textbox", { name: "Enter time" }).press("Enter");
    await expect.poll(() => aPollsWaiting.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(5);
    // Four intervals of 1 s (at the normal 2 s they would take 8 s).
    expect((aPollsWaiting[4] ?? Infinity) - (aPollsWaiting[0] ?? 0)).toBeLessThan(7000);
  });
});

test("a scramble that does not reach the server is sent again", async ({ browser }) => {
  test.skip(!bDb, "needs E2E_DATABASE_URL (MariaDB) for the rooms");
  const a = await device(browser, "Anna");
  let nLost = 0;
  await a.route("**/api/battle", async (route) => {
    const { action } = route.request().postDataJSON() as { action: string };
    if (action !== "scramble" || nLost > 0) return route.fallback();
    nLost++;
    await route.abort();
  });
  await a.getByRole("button", { name: "Create room" }).click();
  await expect(a.getByTestId("cb-scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  expect(nLost).toBe(1);
});
