import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, createSession, expectPhase, openTimer, pointer, setSetting, startSolve } from "./helpers";

async function solveOnce(page: Page) {
  await startSolve(page);
  await page.waitForTimeout(50);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
}

test.beforeEach(async ({ page }) => {
  await openTimer(page);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

test("times grid: Time Detail, search, filters, sort, long-press menu, delete with undo", async ({ page }) => {
  await solveOnce(page);
  await solveOnce(page);
  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByRole("heading", { name: "Times", exact: true })).toBeVisible();
  const list = page.getByRole("list", { name: "Solves" });
  await expect(list.getByRole("listitem")).toHaveCount(2);

  await list.getByRole("listitem").first().getByRole("button").click();
  const detail = page.getByRole("dialog", { name: "Time Detail" });
  await detail.getByRole("button", { name: "+2" }).click();
  await expect(detail.getByTestId("detail-time")).toHaveText(/\+$/);
  await detail.getByLabel("Comment").fill("nice pll skip");
  await detail.getByRole("button", { name: "Done" }).click();

  // Search: the magnifier expands into a field (comments and times match).
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("searchbox", { name: "Search" }).fill("pll");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Close search" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(2);

  // Filters and sort.
  await page.getByRole("button", { name: "Sort and filter" }).click();
  const menu = page.getByRole("dialog", { name: "Sort and filter" });
  await menu.getByLabel("Has Penalty").check();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await menu.getByLabel("Has Penalty").uncheck();
  await menu.getByRole("button", { name: "Time", exact: true }).click();
  await menu.getByRole("button", { name: "Descending" }).click();
  await menu.getByRole("button", { name: "Done" }).click();
  // Slowest first: the +2 solve.
  await expect(list.getByRole("listitem").first()).toContainText("+");

  // Long press (right click) menu: penalty and delete (with the prompt), then undo.
  await list.getByRole("listitem").first().getByRole("button").click({ button: "right" });
  const solveMenu = page.getByTestId("solve-menu");
  await solveMenu.getByRole("button", { name: "No Penalty" }).click();
  await solveMenu.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog", { name: "Confirm Delete" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("times-count")).toHaveText("1 solve");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("times-count")).toHaveText("2 solves");

  // Delete from the Time Detail (asks first).
  await list.getByRole("listitem").first().getByRole("button").click();
  await detail.getByRole("button", { name: "Delete Solve" }).click();
  await detail.getByRole("alertdialog").getByRole("button", { name: "Delete Solve" }).click();
  await expect(page.getByTestId("times-count")).toHaveText("1 solve");
});

test("Time Detail: faster than, averages then, redo scramble", async ({ page }) => {
  for (let i = 0; i < 5; i++) await solveOnce(page);
  await page.getByRole("link", { name: "Times" }).click();
  const list = page.getByRole("list", { name: "Solves" });
  await expect(list.getByRole("listitem")).toHaveCount(5);
  // Five solves: one PR rank.
  await expect(list.locator("[data-pr]")).toHaveCount(1);

  await list.getByRole("listitem").first().getByRole("button").click();
  const detail = page.getByRole("dialog", { name: "Time Detail" });
  await expect(detail.getByTestId("detail-faster")).toHaveText(/^(Faster than \d+ % of your solves|Your fastest solve|Your slowest solve)$/);
  // The ao5 box opens the Stats Detail of the window ending at this solve; a time there opens its Time Detail.
  await detail.getByTestId("detail-averages").getByRole("button", { name: /^ao5/ }).click();
  const statsDetail = page.getByRole("dialog", { name: "Stats Detail" });
  await expect(statsDetail.getByTestId("stats-detail-times").getByRole("listitem")).toHaveCount(5);
  await statsDetail.getByTestId("stats-detail-times").getByRole("button").first().click();

  // Redo scramble: the timer shows that scramble again.
  const normalize = (s: string) => s.replace(/\s+/g, " ").trim();
  const sScramble = normalize(await detail.getByTestId("detail-scramble").innerText());
  await detail.getByRole("button", { name: "Redo scramble" }).click();
  await expect(page.getByTestId("timer-surface")).toBeVisible();
  await expect.poll(async () => normalize(await page.getByTestId("scramble").innerText())).toBe(sScramble);
});

test("select mode: delete selected, trash restore and empty, clear session", async ({ page }) => {
  await solveOnce(page);
  await solveOnce(page);
  await page.getByRole("link", { name: "Times" }).click();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Select Solves" })).toBeVisible();
  const items = page.getByRole("list", { name: "Solves" }).getByRole("listitem");
  await items.nth(0).getByRole("button").click();
  await items.nth(1).getByRole("button").click();
  await page.getByRole("button", { name: "Selection actions" }).click();
  await page.getByTestId("selection-menu").getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog", { name: "Confirm Delete" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("times-count")).toHaveText("0 solves");

  await page.getByRole("button", { name: "Sort and filter" }).click();
  await page.getByRole("button", { name: "Trash (2)" }).click();
  await page.getByRole("list", { name: "Solves" }).getByText("Restore").first().click();
  await expect(page.getByTestId("times-count")).toHaveText("1 solve");
  await page.getByRole("button", { name: "Empty trash" }).click();
  await page.getByRole("dialog", { name: "Empty trash?" }).getByRole("button", { name: "Empty trash" }).click();
  await expect(page.getByText("Trash is empty.")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await page.reload();
  await expect(page.getByTestId("times-count")).toHaveText("1 solve");

  // Clear Session (nothing selected) moves every solve to the trash.
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("button", { name: "Selection actions" }).click();
  await page.getByRole("button", { name: "Clear Session" }).click();
  await page.getByRole("dialog", { name: "Clear session?" }).getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByTestId("times-count")).toHaveText("0 solves");
});

test("sessions: create, switch and move solves between compatible sessions", async ({ page }) => {
  await solveOnce(page);
  await createSession(page, "Second", "Standard", "3x3");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
  await solveOnce(page);
  await solveOnce(page);

  await page.getByRole("link", { name: "Times" }).click();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("list", { name: "Solves" }).getByRole("listitem").first().getByRole("button").click();
  await page.getByRole("button", { name: "Selection actions" }).click();
  const menu = page.getByTestId("selection-menu");
  await expect(menu).toContainText("Only compatible sessions are shown");
  await menu.getByRole("button", { name: "Session 1" }).click();
  await expect(page.getByTestId("times-count")).toHaveText("1 solve");

  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("button", { name: /^Session 1/ }).click();
  await expect(page.getByRole("button", { name: /^Session 1/ })).toHaveAttribute("aria-current", "true");
  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByTestId("times-count")).toHaveText("2 solves");
});

test("new session form: Create says what is missing; a target with a decimal comma works", async ({ page }) => {
  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("button", { name: "New Session" }).click();
  await page.getByRole("dialog", { name: "Add New Session" }).getByRole("button", { name: "Compsim", exact: true }).click();
  const form = page.getByRole("dialog", { name: /^New .* Session$/ });
  await form.getByRole("button", { name: "Create" }).click();
  await expect(form.getByRole("alert")).toHaveText("Enter a name and a valid target (e.g. 12.50).");
  await form.getByLabel("Session Name").fill("Comma");
  await form.getByLabel("Target").fill("12,50");
  await form.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("button", { name: /^Comma,/ })).toHaveAttribute("aria-current", "true");
});

test("multiphase: taps record splits", async ({ page }) => {
  await createSession(page, "3BLD", "Multiphase", "3BLD", 2);
  await startSolve(page);
  await page.waitForTimeout(200);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "running");
  // Within 300 ms of a split a press is ignored (guard against ending phase 2 by accident).
  await page.waitForTimeout(100);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "running");
  await page.waitForTimeout(300);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("phases")).toHaveText(/^P1 0\.\d{3} {2}P2 0\.\d{3}$/);

  // Times: the sort menu's Phase picker shows one phase; the Time Detail lists the phases.
  await page.getByRole("link", { name: "Times" }).click();
  await page.getByRole("button", { name: "Sort and filter" }).click();
  await page.getByRole("button", { name: "Phase 2" }).click();
  await page.getByRole("dialog", { name: "Sort and filter" }).getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("list", { name: "Solves" })).toContainText(/0\.\d{3}/);
  await page.getByRole("list", { name: "Solves" }).getByRole("listitem").first().getByRole("button").click();
  await expect(page.getByTestId("detail-phases")).toContainText("2: +");
});

test("typing: Enter saves and keeps the field ready; on touch devices closing the keyboard saves too", async ({ page }) => {
  await setSetting(page, "Timer Mode", "Typing");
  const input = page.getByLabel("Enter time");
  await input.click();
  await page.keyboard.type("1234");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await expect(input).toBeFocused();
  await page.keyboard.type("1500");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 2");
  // The iPhone's number pad has no Enter key: its "Done" closes the keyboard (a blur) and saves.
  await input.fill("1100");
  await input.evaluate((el) => (el as HTMLInputElement).blur());
  if (await page.evaluate(() => matchMedia("(pointer: coarse)").matches)) {
    await expect(page.getByTestId("solve-count")).toHaveText("Solves: 3");
    await expect(input).toHaveValue("");
  } else {
    await page.waitForTimeout(400);
    await expect(page.getByTestId("solve-count")).toHaveText("Solves: 2");
    await expect(input).toHaveValue("1100");
  }
});

test("manual entry and comp sim rounds", async ({ page }) => {
  await createSession(page, "Comp", "Comp sim");
  await setSetting(page, "Timer Mode", "Typing");
  const input = page.getByLabel("Enter time");
  await input.fill("12a");
  await page.getByRole("button", { name: "Save time" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Not a valid time" })).toBeVisible();
  for (const sTime of ["1000", "1100", "1200", "1300", "1400"]) {
    await input.fill(sTime);
    await page.getByRole("button", { name: "Save time" }).click();
  }
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 5");
  await expect(page.getByTestId("round-info")).toHaveText("Round 1 Ao5 12.000");
  await input.fill("DNF");
  await page.getByRole("button", { name: "Save time" }).click();
  await expect(page.getByTestId("round-info")).toHaveText("Solve 2 of 5");
  await expect(page.getByTestId("time")).toHaveText("DNF");

  // Times tab in comp sim: the current round as a grid, older rounds as bars (as in CubeTime).
  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByRole("list", { name: "Current round" }).getByRole("listitem")).toHaveText(["DNF"]);
  await expect(page.getByRole("list", { name: "Rounds" })).toContainText("12.000");
  await expect(page.getByRole("list", { name: "Rounds" })).toContainText("(10.000)");
  await page.getByRole("list", { name: "Rounds" }).getByRole("listitem").first().getByRole("button").click();
  await expect(page.getByRole("dialog", { name: "Stats Detail" }).getByTestId("stats-detail-average")).toHaveText("12.000");
});

test("header pill: icon shows the session type, multiphase shows PHASES", async ({ page }) => {
  const pill = page.getByTestId("session-pill");
  await pill.getByRole("button", { name: "Show session type" }).click();
  await expect(pill).toContainText("Standard Session");
  await pill.getByRole("button", { name: "Show session type" }).click();
  await expect(pill).not.toContainText("Standard Session");
  // Standard sessions show their puzzle, other types their type icon (as in CubeTime).
  await expect(pill.locator(".cubing-icon.event-333")).toHaveCount(1);
  await createSession(page, "Multi", "Multiphase", "3x3", 3);
  await expect(pill).toContainText("PHASES: 3");
  await expect(pill.locator(".cubing-icon")).toHaveCount(0);
});

test("sessions tab: pin with sections and solve count, customise, delete with confirmation and undo", async ({ page }) => {
  await solveOnce(page);
  await createSession(page, "Alpha", "Standard", "2x2");
  await page.getByRole("link", { name: "Sessions" }).click();
  const list = page.getByRole("list", { name: "Sessions" });
  // Not pinned: grouped by event (3x3 before 2x2 as in the event list), no "Pinned" block.
  await expect(list.getByRole("button")).toHaveText([/^Session 1/, /^Alpha/]);
  // Scramble type after the name, solve count in its small box (also in the accessible name).
  await expect(list.getByRole("button", { name: /^Alpha,/ })).toHaveAttribute("aria-label", "Alpha, WCA, 0 solves");
  await expect(list.getByRole("button", { name: /^Session 1,/ })).toHaveAttribute("aria-label", "Session 1, WCA, 1 solve");
  // Puzzle icon of the group from the cubing/icons font, which is really loaded.
  await expect(list.getByRole("button", { name: /^Alpha,/ }).locator(".cubing-icon.event-222")).toHaveCount(1);
  expect(await page.evaluate(async () => (await document.fonts.ready, document.fonts.check("20px cubing-icons")))).toBe(true);
  await expect(list).not.toContainText("Pinned");

  await list.getByRole("button", { name: /^Session 1,/ }).click({ button: "right" });
  await page.getByTestId("session-menu").getByRole("button", { name: "Pin" }).click();
  await expect(list.getByRole("button")).toHaveText([/^Session 1/, /^Alpha/]);
  await expect(list).toContainText("Pinned");
  await expect(list.getByRole("button", { name: /^Session 1,/ })).toContainText("1");

  await list.getByRole("button", { name: /^Alpha,/ }).click({ button: "right" });
  await page.getByTestId("session-menu").getByRole("button", { name: "Customise" }).click();
  const form = page.getByRole("dialog", { name: "Customise Session" });
  await form.getByLabel("Session Name").fill("Beta");
  await form.getByRole("button", { name: "Done" }).click();
  await expect(list.getByRole("button", { name: /^Beta,/ })).toBeVisible();

  await list.getByRole("button", { name: /^Beta,/ }).click({ button: "right" });
  await page.getByTestId("session-menu").getByRole("button", { name: "Delete Session" }).click();
  await page.getByRole("dialog", { name: "Delete session?" }).getByRole("button", { name: "Confirm" }).click();
  await expect(list.getByRole("button", { name: /^Beta,/ })).toHaveCount(0);
  await expect(list.getByRole("button", { name: /^Session 1,/ })).toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(list.getByRole("button", { name: /^Beta,/ })).toBeVisible();
});

test("long press on the Sessions tab: quick switch of pinned and recent sessions, stays on the timer", async ({ page }) => {
  // A single session: the menu offers "New", which opens Add New Session on the Sessions tab.
  await page.getByRole("link", { name: "Sessions" }).click({ button: "right" });
  const menu = page.getByTestId("session-quick-switch");
  await expect(menu.getByRole("button")).toHaveText(["Session 1", "+New"]);
  await menu.getByRole("button", { name: "New" }).click();
  await expect(page.getByRole("dialog", { name: "Add New Session" })).toBeVisible();
  await page.getByRole("dialog", { name: "Add New Session" }).getByRole("button", { name: "Close" }).click();
  await page.getByRole("link", { name: "Timer" }).click();

  await createSession(page, "Pinned One", "Standard", "2x2");
  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("button", { name: /^Pinned One,/ }).click({ button: "right" });
  await page.getByTestId("session-menu").getByRole("button", { name: "Pin" }).click();
  await createSession(page, "Recent Two", "Standard", "3x3");

  // A real long press (mouse held 700 ms): the menu opens and the tab does not navigate.
  const tab = page.getByRole("link", { name: "Sessions" });
  const box = await tab.boundingBox();
  await page.mouse.move((box?.x ?? 0) + 10, (box?.y ?? 0) + 10);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(menu.getByRole("group", { name: "Pinned Sessions" }).getByRole("button")).toHaveText(["Pinned One"]);
  await expect(menu.getByRole("group", { name: "Recent Sessions" }).getByRole("button")).toHaveText(["Recent Two", "Session 1"]);
  await expect(menu.getByRole("button", { name: "Recent Two, 3x3" })).toHaveAttribute("aria-current", "true");
  // Right above the tab bar.
  const menuBox = await menu.boundingBox();
  const navBox = await page.getByRole("navigation", { name: "Main" }).boundingBox();
  if (navBox && navBox.width > navBox.height) expect(Math.round((menuBox?.y ?? 0) + (menuBox?.height ?? 0))).toBeGreaterThanOrEqual(Math.round(navBox.y - 16));
  await menu.getByRole("button", { name: "Pinned One, 2x2, pinned" }).click();
  await expect(menu).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("session-picker")).toContainText("Pinned One");

  // Escape and a tap outside close it; a normal tap still opens the Sessions tab.
  await tab.click({ button: "right" });
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await tab.click({ button: "right" });
  await page.getByTestId("quick-switch-backdrop").click({ position: { x: 10, y: 10 } });
  await expect(menu).toHaveCount(0);
  await tab.click();
  await expect(page.getByRole("heading", { name: "Sessions", exact: true })).toBeVisible();
});

test("quick switch in one movement: hold the Sessions tab, slide onto a session, let go", async ({ page }) => {
  await createSession(page, "Second", "Standard", "2x2");
  const drawn = () => expect(page.getByTestId("timer-scramble-image").locator("svg, twisty-player").first()).toBeVisible();
  await drawn();
  const menu = page.getByTestId("session-quick-switch");
  const tab = await page.getByRole("link", { name: "Sessions" }).boundingBox();
  if (!tab) throw new Error("no tab");
  const hold = async () => {
    await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2);
    await page.mouse.down();
    await expect(menu).toBeVisible();
  };
  const tile = async (sName: RegExp) => {
    const box = await menu.getByRole("button", { name: sName }).boundingBox();
    if (!box) throw new Error("no tile");
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  await hold();
  await page.mouse.move(...(await tile(/^Session 1,/)), { steps: 5 });
  await expect(page.getByTestId("quick-switch-name")).toHaveText("Session 1");
  await page.mouse.up();
  await expect(menu).toHaveCount(0);
  await expect(page.getByTestId("session-picker")).toContainText("Session 1");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });

  // Let go beside the tiles: nothing is picked and the menu stays, a tap works as before.
  await hold();
  await page.mouse.move(...(await tile(/^Second,/)), { steps: 5 });
  await page.mouse.move(tab.x + tab.width / 2, 120, { steps: 5 });
  await expect(page.getByTestId("quick-switch-name")).toHaveCount(0);
  await page.mouse.up();
  await expect(menu).toBeVisible();
  await menu.getByRole("button", { name: /^Second,/ }).click();
  await expect(page.getByTestId("session-picker")).toContainText("Second");
});

test("an old playground session changes the puzzle on the timer; timer only times without scrambles", async ({ page }) => {
  // New ones cannot be made any more (user decision 2026-12-31); those that exist stay.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("timeroni");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("open failed"));
    });
    const tx = db.transaction("sessions", "readwrite");
    const store = tx.objectStore("sessions");
    const all = store.getAll();
    all.onsuccess = () => store.put({ ...(all.result[0] as object), name: "Play", type: "playground" });
    await new Promise((resolve) => (tx.oncomplete = resolve));
    db.close();
  });
  await page.reload();
  await expect(page.getByTestId("session-picker")).toContainText("Play");
  const scramble = page.getByTestId("scramble");
  const sBefore = (await scramble.textContent()) ?? "";
  await page.getByTestId("session-pill").getByLabel("Puzzle").selectOption({ label: "Pyraminx" });
  // Wait for the new scramble (the old one stays until the switch is applied); Pyraminx uses no F or D.
  await expect(scramble).not.toHaveText(sBefore);
  await expect(scramble).not.toHaveText(/Generating/, { timeout: 20_000 });
  await expect(page.getByTestId("timer-root")).not.toHaveAttribute("data-loading", "");
  await expect(scramble).not.toHaveText(/[FD]/);
  await solveOnce(page);
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");

  await createSession(page, "Plain", "Timer Only");
  await expect(page.getByTestId("scramble")).toHaveCount(0);
  await solveOnce(page);
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
});

test("FTO (official WCA event): scrambles and the drawing work", async ({ page }) => {
  await createSession(page, "FTO practice", "Standard", "FTO");
  await page.getByRole("link", { name: "Timer" }).click();
  // FTO notation: faces R L U F B D BR BL with optional '.
  await expect(page.getByTestId("scramble")).toHaveText(/^((BR|BL|[RLUFBD])'? ?){20,}$/, { timeout: 30_000 });
  await expect(page.getByTestId("session-picker")).toContainText("FTO");
  await expect(page.locator("twisty-player")).toHaveCount(1);
});

test("scramble types: pick PLL in the pill, solves remember it, switching asks first", async ({ page }) => {
  await page.getByRole("link", { name: "Timer" }).click();
  const tag = page.getByTestId("scramble-type");
  await expect(tag).toHaveText("WCA");
  await tag.click();
  const sheet = page.getByRole("dialog", { name: "Scramble Type" });
  await sheet.getByRole("button", { name: "CFOP" }).click();
  await sheet.getByRole("button", { name: /^PLL/ }).click();
  await expect(tag).toHaveText("PLL");
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 60_000 });
  // A PLL scramble only permutes the last layer: short, solved by cubing.js from a PLL state.
  await expect(page.getByTestId("scramble")).toHaveText(/^([RLUDFB][2']? ?){4,24}$/);

  await startSolve(page);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  const aTypes = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((r) => { const q = indexedDB.open("timeroni"); q.onsuccess = () => r(q.result); });
    const rows = await new Promise<{ scrambleType?: string }[]>((r) => { const q = db.transaction("solves").objectStore("solves").getAll(); q.onsuccess = () => r(q.result as { scrambleType?: string }[]); });
    db.close();
    return rows.map((s) => s.scrambleType ?? null);
  });
  expect(aTypes).toEqual(["pll"]);

  // Switching to OLL with a PLL solve in the session asks; "New session" keeps this one as it is.
  await tag.click();
  await sheet.getByRole("button", { name: /^OLL/ }).click();
  const ask = page.getByRole("dialog", { name: "Switch to OLL?" });
  await expect(ask).toContainText("1 solve of another scramble type");
  await ask.getByRole("button", { name: "New session for OLL" }).click();
  await expect(page.getByTestId("session-picker")).toContainText("3x3 OLL");
  await expect(tag).toHaveText("OLL");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("BLD helper: off by default; turned on, 3BLD scrambles show the Speffz memo", async ({ page }) => {
  await createSession(page, "Blind", "Standard", "3BLD");
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 30_000 });
  await expect(page.getByTestId("bld-memo")).toHaveCount(0);
  await setSetting(page, "Show BLD memo letters", true);
  await expect(page.getByTestId("bld-memo-edges")).toHaveText(/^([A-X]{2} )*[A-X]{1,2}$|^-$/);
  await expect(page.getByTestId("bld-memo-corners")).toHaveText(/^([A-X]{2} )*[A-X]{1,2}$|^-$/);
  await setSetting(page, "Show BLD memo letters", false);
  await expect(page.getByTestId("bld-memo")).toHaveCount(0);
});

test("2x2 scramble types: EG in the pill gives 2x2 scrambles", async ({ page }) => {
  await createSession(page, "Two", "Standard", "2x2");
  await page.getByRole("link", { name: "Timer" }).click();
  await page.getByTestId("scramble-type").click();
  const sheet = page.getByRole("dialog", { name: "Scramble Type" });
  await expect(sheet.getByRole("button", { name: /^PLL/ })).toHaveCount(0);
  await sheet.getByRole("button", { name: /^EG2/ }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("EG2");
  await expect(page.getByTestId("scramble")).toHaveText(/^([RLUDFB][2']? ?){3,16}$/, { timeout: 60_000 });
});

test("pyraminx and skewb scramble types give their puzzle's scrambles", async ({ page }) => {
  test.setTimeout(120_000);
  await createSession(page, "Pyra", "Standard", "Pyraminx");
  await page.getByRole("link", { name: "Timer" }).click();
  await page.getByTestId("scramble-type").click();
  await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: /^L4E/ }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("L4E");
  await expect(page.getByTestId("scramble")).toHaveText(/^([ULRBulrb]'? ?){2,20}$/, { timeout: 60_000 });

  await createSession(page, "Skew", "Standard", "Skewb");
  await page.getByRole("link", { name: "Timer" }).click();
  await page.getByTestId("scramble-type").click();
  await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: /^Last layer/ }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("Last layer");
  await expect(page.getByTestId("scramble")).toHaveText(/^([ULRB]'? ?){2,20}$/, { timeout: 60_000 });
});

test("square-1 PLL scramble type is solved in a worker and gives a square-1 scramble", async ({ page }) => {
  test.setTimeout(120_000);
  await createSession(page, "Square", "Standard", "Square-1");
  await page.getByRole("link", { name: "Timer" }).click();
  await page.getByTestId("scramble-type").click();
  await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: /^PLL/ }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("PLL");
  await expect(page.getByTestId("scramble")).toHaveText(/^(\(-?\d, -?\d\) \/ ?|\/ ?)+(\(-?\d, -?\d\))?$/, { timeout: 60_000 });
  // A move "(a, b) /" never splits across two lines.
  const aRects = await page.getByTestId("scramble").locator("span.whitespace-nowrap").evaluateAll((a) => a.map((el) => el.getClientRects().length));
  expect(aRects.length).toBeGreaterThan(1);
  expect(aRects.every((n) => n === 1)).toBe(true);
  // Own CubeTime-style image: middle (2 parts), 8 corners (3 polygons), 8 edges (2).
  await expect(page.locator("svg[data-testid=scramble-preview] polygon").first()).toBeVisible();
  await expect(page.locator("svg[data-testid=scramble-preview]").first().locator("polygon")).toHaveCount(42);
  if (process.env.SQ1_SHOT) await page.screenshot({ path: process.env.SQ1_SHOT });
});

test("clock scrambles in WCA order with the final pins, own image without labels", async ({ page }) => {
  await createSession(page, "Clk", "Standard", "Clock");
  await page.getByRole("link", { name: "Timer" }).click();
  const sMove = "\\d[+-]";
  const re = new RegExp(`^UR${sMove} DR${sMove} DL${sMove} UL${sMove} U${sMove} R${sMove} D${sMove} L${sMove} ALL${sMove} y2 U${sMove} R${sMove} D${sMove} L${sMove} ALL${sMove}( UR)?( DR)?( DL)?( UL)?$`);
  await expect(page.getByTestId("scramble")).toHaveText(re, { timeout: 30_000 });
  // Two sides of 9 dials with a hand each, 4 pins per side; no "Back side" label (cubing.js's image had one).
  const image = page.locator("svg[data-testid=scramble-preview]").first();
  await expect(image.locator("path")).toHaveCount(18);
  await expect(image.locator("text")).toHaveCount(0);
});

test("2x2 scrambles turn only R, U and F", async ({ page }) => {
  await createSession(page, "Two", "Standard", "2x2");
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("scramble")).toHaveText(/^([RUF][2']? ?){11}$/, { timeout: 30_000 });
  await page.getByTestId("scramble-type").click();
  await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: /^EG2/ }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("EG2");
  await expect(page.getByTestId("scramble")).toHaveText(/^([RUF][2']? ?){1,11}$/, { timeout: 30_000 });
});

test("megaminx and 4x4 scramble types give their puzzle's scrambles", async ({ page }) => {
  test.setTimeout(120_000);
  await createSession(page, "Minx", "Standard", "Megaminx");
  await page.getByRole("link", { name: "Timer" }).click();
  // WCA scramble: 7 whole lines "R++ D-- ... U'", each ending with U or U' and fitting the width.
  const lines = page.getByTestId("scramble").getByTestId("scramble-lines").locator(":scope > span");
  await expect(lines).toHaveCount(7, { timeout: 30_000 });
  for (const s of await lines.allTextContents()) expect(s).toMatch(/^([RD](\+\+|--) ){10}U'?$/);
  const aFit = await lines.evaluateAll((a) => a.map((el) => el.getBoundingClientRect().right <= window.innerWidth && el.getBoundingClientRect().left >= 0));
  expect(aFit.every(Boolean)).toBe(true);
  await page.getByTestId("scramble-type").click();
  await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: /^PLL/ }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("PLL");
  await expect(page.getByTestId("scramble")).toHaveText(/^((U|F|L|BL|BR|R|FR|FL|DL|B|DR|D)2?'? ?){4,120}$/, { timeout: 60_000 });

  await createSession(page, "Four", "Standard", "4x4");
  await page.getByRole("link", { name: "Timer" }).click();
  await page.getByTestId("scramble-type").click();
  await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: /^<R, r, U, u>/ }).click();
  await expect(page.getByTestId("scramble")).toHaveText(/^([RrUu][2']? ?){40}$/, { timeout: 30_000 });

  await page.getByTestId("scramble-type").click();
  await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: /^ELL/ }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("ELL");
  await expect(page.getByTestId("scramble")).toHaveText(/^([RLUDFB]w?[2']? ?){4,80}$/, { timeout: 60_000 });
});

test("FTO L3T scramble type is solved in the worker and gives an FTO scramble", async ({ page }) => {
  test.setTimeout(120_000);
  await createSession(page, "Octa", "Standard", "FTO");
  await page.getByRole("link", { name: "Timer" }).click();
  await page.getByTestId("scramble-type").click();
  await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: /^L3T/ }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("L3T");
  await expect(page.getByTestId("scramble")).toHaveText(/^((U|F|BR|BL|D|B|R|L)'? ?){4,40}$/, { timeout: 60_000 });
});

test("BLD helper: corners all solved gives scrambles whose memo has edges only", async ({ page }) => {
  test.setTimeout(120_000);
  await createSession(page, "Blind helper", "Standard", "3BLD");
  await setSetting(page, "Show BLD memo letters", true);
  await page.getByRole("link", { name: "Timer" }).click();
  await page.getByTestId("scramble-type").click();
  await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: /^BLD helper/ }).click();
  const sheet = page.getByRole("dialog", { name: "BLD helper" });
  await expect(sheet.getByTestId("bld-count")).toHaveText(/^Matching states: 4\.325e\+19 \(100\.0 % of all\)$/);
  await sheet.getByTestId("bld-corners").getByRole("button", { name: "All solved" }).click();
  // Corners solved: 1 corner state times every edge state with even parity (12! / 2 * 2^11).
  await expect(sheet.getByTestId("bld-count")).toHaveText(/^Matching states: 4\.905e\+11/);
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("BLD helper");
  await expect(page.getByTestId("bld-memo-corners")).toHaveText("-", { timeout: 60_000 });
  await expect(page.getByTestId("bld-memo-edges")).toHaveText(/^([A-X]{2} )*[A-X]{1,2}$/);
});

test("X moves to a step: the sheet sets steps, colours and counts; every puzzle gets its scrambles", async ({ page }) => {
  test.setTimeout(180_000);
  await page.getByRole("link", { name: "Timer" }).click();
  await page.getByTestId("scramble-type").click();
  await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: /^X moves to cross/ }).click();
  const sheet = page.getByRole("dialog", { name: "X moves to cross" });
  await expect(sheet.getByTestId("step-summary")).toHaveText("Cross, white, 4 moves");
  await sheet.getByRole("button", { name: "2 moves" }).click();
  await sheet.getByRole("button", { name: "4 moves" }).click();
  await sheet.getByRole("group", { name: "Colour" }).getByRole("button", { name: "Any colour" }).click();
  await expect(sheet.getByTestId("step-summary")).toHaveText("Cross, any colour, 2 moves");
  // Any colour offers up to 7 moves, white alone 8.
  await expect(sheet.getByRole("group", { name: "Moves" }).getByRole("button")).toHaveCount(7);
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("X moves to cross");
  await expect(page.getByTestId("scramble")).toHaveText(/^([RLUDFB][2']? ?){8,30}$/, { timeout: 60_000 });

  // 2x2: several layer kinds at once; the top count follows the choice.
  await createSession(page, "Two steps", "Standard", "2x2");
  await page.getByRole("link", { name: "Timer" }).click();
  await page.getByTestId("scramble-type").click();
  await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: /^X moves to layer/ }).click();
  const layer = page.getByRole("dialog", { name: "X moves to layer" });
  await layer.getByRole("button", { name: /^EG1 layer/ }).click();
  await expect(layer.getByTestId("step-summary")).toHaveText("CLL layer or EG1 layer, white, 3 moves");
  await expect(layer.getByRole("group", { name: "Moves" }).getByRole("button")).toHaveCount(6);
  await layer.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("scramble")).toHaveText(/^([RUF][2']? ?){1,11}$/, { timeout: 30_000 });

  // Pyraminx (main thread), Skewb and 4x4 (worker search).
  const aPuzzles: [string, RegExp, RegExp][] = [
    ["Pyraminx", /^X moves to V/, /^([ULRBulrb]'? ?){2,20}$/],
    ["Skewb", /^X moves to layer/, /^([ULRB]'? ?){2,20}$/],
    ["4x4", /^X moves to F2C/, /^([RLUDFB]w?[2']? ?){41,60}$/],
  ];
  for (const [sEvent, reType, reScramble] of aPuzzles) {
    await createSession(page, `${sEvent} steps`, "Standard", sEvent);
    await page.getByRole("link", { name: "Timer" }).click();
    await page.getByTestId("scramble-type").click();
    await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: reType }).click();
    await page.getByTestId("step-spec-sheet").getByRole("button", { name: "Done" }).click();
    await expect(page.getByTestId("scramble")).toHaveText(reScramble, { timeout: 60_000 });
  }
});

test("easy xcross scramble type gives a 3x3 scramble", async ({ page }) => {
  await page.getByRole("link", { name: "Timer" }).click();
  await page.getByTestId("scramble-type").click();
  await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: /^Easy xcross/ }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("Easy xcross");
  await expect(page.getByTestId("scramble")).toHaveText(/^([RLUDFB][2']? ?){8,30}$/, { timeout: 60_000 });
});

test("2-gen <R, U> scramble type uses only R and U", async ({ page }) => {
  await page.getByRole("link", { name: "Timer" }).click();
  await page.getByTestId("scramble-type").click();
  await page.getByRole("dialog", { name: "Scramble Type" }).getByRole("button", { name: /^2-gen/ }).click();
  await expect(page.getByTestId("scramble")).toHaveText(/^([RU][2']? ?){25}$/, { timeout: 30_000 });
});

test("5x5 to 7x7 have method scramble types: Yau, Redux and Hoya tabs", async ({ page }) => {
  test.setTimeout(120_000);
  await createSession(page, "Five", "Standard", "5x5");
  await page.getByRole("link", { name: "Timer" }).click();
  await page.getByTestId("scramble-type").click();
  const sheet = page.getByRole("dialog", { name: "Scramble Type" });
  for (const sGroup of ["Yau", "Redux", "Hoya"]) await expect(sheet.getByRole("button", { name: sGroup, exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Yau", exact: true }).click();
  await expect(sheet.getByRole("button", { name: /^Redux edges/ })).toHaveCount(0);
  await sheet.getByRole("button", { name: /^Yau L8E/ }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("Yau L8E");
  // L8E: walk, centers with parity, outer turns and the cross (about 43 turns on 5x5).
  await expect(page.getByTestId("scramble")).toHaveText(/^([UDRLFB]w?[2']? ?){25,60}$/, { timeout: 30_000 });

  await createSession(page, "Seven", "Standard", "7x7");
  await page.getByRole("link", { name: "Timer" }).click();
  await page.getByTestId("scramble-type").click();
  await sheet.getByRole("button", { name: /^Hoya cross edges/ }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("Hoya cross edges");
  await expect(page.getByTestId("scramble")).toHaveText(/^(3?[UDRLFB]w?[2']? ?){60,110}$/, { timeout: 30_000 });
});

test("relay: 2-4 without a choice; the scrambles behind a button, one readable card per puzzle", async ({ page }) => {
  test.setTimeout(120_000);
  await createSession(page, "Rel", "Standard", "Relay");
  await expect(page.getByTestId("scramble-type")).toHaveText("2-4");
  // On the timer only a button (as for MultiBLD) with the puzzles; the images stay in the footer.
  const chip = page.getByTestId("relay-chip");
  await expect(chip).toHaveText(/3 scrambles . tap to show\s*2x2 . 3x3 . 4x4/, { timeout: 60_000 });
  await expect(page.getByTestId("relay-preview").getByTestId("scramble-preview")).toHaveCount(3);
  await chip.click();
  const sheet = page.getByRole("dialog", { name: "Scramble" });
  const aCards = sheet.getByTestId("relay-card");
  await expect(aCards).toHaveCount(3);
  await expect(aCards.nth(0)).toContainText("1. 2x2");
  await expect(aCards.nth(0).locator("p")).toHaveText(/^([RUF][2']? ?){11}$/);
  await expect(aCards.nth(2).getByTestId("scramble-preview")).toHaveCount(1);
  await sheet.getByRole("button", { name: "Done" }).click();

  await page.getByTestId("scramble-type").click();
  const typeSheet = page.getByRole("dialog", { name: "Scramble Type" });
  // A relay has no WCA scramble.
  await expect(typeSheet.getByRole("button", { name: /^Random state/ })).toHaveCount(0);
  await typeSheet.getByRole("button", { name: /^Mini Guildford/ }).click();
  await expect(page.getByTestId("scramble-type")).toHaveText("Mini Guildford");
  await expect(chip).toContainText("10 scrambles", { timeout: 60_000 });
  await expect(page.getByTestId("relay-preview").getByTestId("scramble-preview")).toHaveCount(10);
  if (process.env.RELAY_SHOT) {
    await page.waitForTimeout(3000);
    await page.screenshot({ path: process.env.RELAY_SHOT.replace(".png", "-timer.png") });
  }
  await chip.click();
  await expect(aCards).toHaveCount(10);
  const aLabels = await sheet.getByTestId("relay-card-label").allTextContents();
  expect(aLabels).toEqual(["1. 2x2", "2. 3x3", "3. 4x4", "4. 5x5", "5. OH", "6. Clock", "7. Megaminx", "8. Pyraminx", "9. Skewb", "10. Square-1"]);
  // Megaminx: its 7 WCA lines, each whole on one line, ending in U or U'.
  const aMinx = aCards.nth(6).getByTestId("scramble-lines").locator("> span");
  await expect(aMinx).toHaveCount(7);
  for (const sLine of await aMinx.allTextContents()) expect(sLine).toMatch(/^([RD](\+\+|--) ){10}U'?$/);
  expect((await aMinx.evaluateAll((a) => a.map((el) => el.getClientRects().length))).every((n) => n === 1)).toBe(true);
  // Square-1: a move "(a, b) /" never splits across two lines.
  const aSq1 = await aCards.nth(9).locator("span.whitespace-nowrap").evaluateAll((a) => a.map((el) => el.getClientRects().length));
  expect(aSq1.length).toBeGreaterThan(1);
  expect(aSq1.every((n) => n === 1)).toBe(true);
  if (process.env.RELAY_SHOT) {
    await page.waitForTimeout(3000);
    await page.screenshot({ path: process.env.RELAY_SHOT });
    await aCards.nth(6).scrollIntoViewIfNeeded();
    await page.waitForTimeout(2000);
    await page.screenshot({ path: process.env.RELAY_SHOT.replace(".png", "-minx.png") });
  }
});

test("quick switch: long names wrap in the tile and in the large name, nothing is cut off", async ({ page }) => {
  const sLong = "3BLD v7.3 Summoning Springs";
  const sWord = "W".repeat(50);
  await createSession(page, sWord, "Standard", "5x5");
  await createSession(page, sLong, "Standard", "3x3");
  const menu = page.getByTestId("session-quick-switch");
  const tab = await page.getByRole("link", { name: "Sessions" }).boundingBox();
  if (!tab) throw new Error("no tab");
  await page.mouse.move(tab.x + tab.width / 2, tab.y + tab.height / 2);
  await page.mouse.down();
  await expect(menu).toBeVisible();
  const nWidth = await page.evaluate(() => window.innerWidth);
  for (const sName of [sWord, sLong]) {
    const elTile = menu.locator(`[data-slide-name="${sName}"]`);
    expect(await elTile.locator("span", { hasText: sName }).evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
    const box = await elTile.boundingBox();
    if (!box) throw new Error("no tile");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 });
    const elName = page.getByTestId("quick-switch-name");
    await expect(elName).toHaveText(sName);
    expect(await elName.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const nameBox = await elName.boundingBox();
    expect(nameBox?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((nameBox?.x ?? 0) + (nameBox?.width ?? 0)).toBeLessThanOrEqual(nWidth);
  }
  await page.mouse.up();
  await expect(menu).toHaveCount(0);
});

test("merge sessions: tick, keep one, undo, and from the long-press menu", async ({ page }) => {
  await solveOnce(page);
  await page.getByRole("link", { name: "Sessions" }).click();
  await expect(page.getByRole("button", { name: "Merge Sessions" })).toHaveCount(0);
  await page.getByRole("link", { name: "Timer" }).click();
  await createSession(page, "csTimer", "Standard");
  await solveOnce(page);
  await solveOnce(page);
  await createSession(page, "Old timer", "Standard");
  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("button", { name: "Merge Sessions" }).click();
  const sheet = page.getByRole("dialog", { name: "Merge Sessions" });
  await expect(sheet.getByRole("button", { name: "Merge", exact: true })).toBeDisabled();
  for (const sName of ["Session 1", "csTimer", "Old timer"]) await sheet.getByLabel(sName).check();
  // The session with the most solves is kept unless another one is picked.
  await expect(sheet.getByTestId("merge-summary")).toContainText('"csTimer" gets all 3 solves');
  await sheet.getByLabel("Session to keep").selectOption({ label: "Session 1" });
  await sheet.getByRole("button", { name: "Merge 3 Sessions" }).click();
  const list = page.getByRole("list", { name: "Sessions", exact: true });
  await expect(list.getByRole("button")).toHaveCount(1);
  await expect(list.getByRole("button", { name: "Session 1, WCA, 3 solves" })).toHaveAttribute("aria-current", "true");

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(list.getByRole("button")).toHaveCount(3);
  await expect(list.getByRole("button", { name: "Old timer, WCA, 0 solves" })).toHaveAttribute("aria-current", "true");

  await list.getByRole("button", { name: /^csTimer,/ }).click({ button: "right" });
  await page.getByTestId("session-menu").getByRole("button", { name: "Merge With..." }).click();
  await expect(sheet.getByLabel("csTimer")).toBeChecked();
  await sheet.getByLabel("Session 1").check();
  await sheet.getByRole("button", { name: "Merge 2 Sessions" }).click();
  await expect(list.getByRole("button", { name: "csTimer, WCA, 3 solves" })).toBeVisible();
  await page.reload();
  await expect(list.getByRole("button", { name: "csTimer, WCA, 3 solves" })).toBeVisible();
});
