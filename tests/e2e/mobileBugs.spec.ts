import { expect, test, type Page } from "@playwright/test";
import { createSession, expectPhase, openTimer, pointer, seedSolves, setSetting, startSolve } from "./helpers";

/* Bug hunt 2026-12-17: regressions found on phones (iPhone / Android), one test each. */

async function openQuickSwitch(page: Page) {
  // A right click is the desktop long press (useLongPress).
  await page.getByRole("link", { name: "Sessions" }).click({ button: "right" });
  await expect(page.getByTestId("session-quick-switch")).toBeVisible();
}

/** Adds pinned and other sessions named "Summoning" straight to the database. */
async function seedSessions(page: Page, nPinned: number, nOther: number) {
  await page.evaluate(
    async ([nPins, nAll]) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("timeroni");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("open failed"));
      });
      const tx = db.transaction("sessions", "readwrite");
      const store = tx.objectStore("sessions");
      const base = await new Promise<object>((resolve) => {
        const request = store.getAll();
        request.onsuccess = () => resolve((request.result as object[])[0] ?? {});
      });
      for (let i = 0; i < nAll; i++) store.put({ ...base, id: crypto.randomUUID(), name: "Summoning", sortOrder: i + 2, bPinned: i < nPins });
      await new Promise((resolve) => (tx.oncomplete = resolve));
      db.close();
    },
    [nPinned, nPinned + nOther] as const,
  );
  await page.reload();
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
}

test("Times: a phase filter and a selection do not follow into another session", async ({ page }) => {
  await openTimer(page);
  await seedSolves(page, [9000, 10000, 11000, 12000, 13000]);
  await createSession(page, "MP", "Multiphase");
  await page.getByRole("link", { name: "Times" }).click();
  await page.getByRole("button", { name: "Sort and filter" }).click();
  const menu = page.getByTestId("sort-menu");
  await menu.getByRole("button", { name: "Phase 2" }).click();
  await menu.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await openQuickSwitch(page);
  await page.getByTestId("session-quick-switch").getByRole("button", { name: /^Session 1,/ }).click();
  const list = page.getByRole("list", { name: "Solves" });
  await expect(list.getByRole("button", { name: /^9\.000/ })).toBeVisible();
  await expect(list.getByText("DNF")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Times");
});

test("landscape phone: the scramble stays visible above the time", async ({ page }) => {
  await page.setViewportSize({ width: 750, height: 342 });
  await openTimer(page);
  const scramble = await page.getByTestId("scramble").boundingBox();
  const time = await page.getByTestId("time").boundingBox();
  expect(scramble && time).toBeTruthy();
  if (!scramble || !time) return;
  expect(scramble.height).toBeGreaterThan(20);
  expect(scramble.y).toBeGreaterThanOrEqual(0);
  expect(scramble.y + scramble.height).toBeLessThanOrEqual(time.y + 1);
});

test("narrow phone: a long time shrinks to fit the screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openTimer(page);
  // 123:45.678 (a long big-cube or BLD attempt) is 10 characters wide.
  await seedSolves(page, [123 * 60_000 + 45_678]);
  const time = page.getByTestId("time");
  await expect(time).toHaveText("123:45.678");
  const box = await time.boundingBox();
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(320);
});

test("the quick switch closes when the page changes (Android back gesture)", async ({ page }) => {
  await openTimer(page);
  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Times");
  await openQuickSwitch(page);
  await page.goBack();
  await expect(page.getByTestId("timer-root")).toBeVisible();
  await expect(page.getByTestId("session-quick-switch")).toHaveCount(0);
  await expect(page.getByTestId("quick-switch-backdrop")).toHaveCount(0);
});

for (const [nWidth, nPerRow] of [[390, 5], [375, 5], [360, 4], [320, 4]] as const) {
  test(`the quick switch fills a ${nWidth} px phone with ${nPerRow} sessions per row, inside the screen`, async ({ page }) => {
    await page.setViewportSize({ width: nWidth, height: 700 });
    await openTimer(page);
    await seedSessions(page, 7, 6);
    await openQuickSwitch(page);
    const menu = page.getByTestId("session-quick-switch");
    for (const sRow of ["Pinned Sessions", "Recent Sessions"]) {
      const tiles = menu.getByRole("group", { name: sRow }).getByRole("button");
      await expect(tiles).toHaveCount(nPerRow);
      const aY = await tiles.evaluateAll((a) => a.map((el) => el.getBoundingClientRect().top));
      expect(new Set(aY).size).toBe(1);
    }
    const box = await menu.boundingBox();
    expect(box?.x ?? -1).toBeGreaterThanOrEqual(7.5);
    expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(nWidth - 7.5);
    // No word is broken in the middle.
    const nWordLines = await menu.getByText("Summoning", { exact: true }).first().evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getClientRects().length;
    });
    expect(nWordLines).toBe(1);
  });
}

test.describe("iPhone Safari (not installed)", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });

  test("the install hint never covers the quick switch", async ({ page }) => {
    await openTimer(page);
    await expect(page.getByTestId("install-hint")).toBeVisible();
    await openQuickSwitch(page);
    await page.getByTestId("session-quick-switch").getByRole("button", { name: "New" }).click({ timeout: 5000 });
    await expect(page.getByRole("dialog", { name: "Add New Session" })).toBeVisible();
  });
});

/* Bug hunt round 2 (2026-12-17). */

test("Back closes an open tool and the Times selection instead of leaving the page", async ({ page }) => {
  await openTimer(page);
  await page.goto("/tools");
  await page.getByRole("button", { name: /^Calculator/ }).click();
  await expect(page.getByRole("heading", { name: "Calculator" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/tools$/);
  await expect(page.getByRole("heading", { level: 1, name: "Tools" })).toBeVisible();
  await page.goto("/times");
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Select Solves");
  await page.goBack();
  await expect(page).toHaveURL(/\/times$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Times");
});

test("a double tap on Create makes one session", async ({ page }) => {
  await openTimer(page);
  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("button", { name: "New Session" }).click();
  await page.getByRole("dialog", { name: "Add New Session" }).getByRole("button", { name: "Standard Session", exact: true }).click();
  await page.getByLabel("Session Name").fill("Twice");
  await page.getByRole("button", { name: "Create" }).dblclick();
  await expect(page.getByRole("button", { name: /^Twice,/ })).toHaveCount(1);
});

test("small phone: a 7x7 scramble shrinks and starts below the header", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openTimer(page);
  const nDefaultPx = await page.getByTestId("scramble").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  await createSession(page, "Big", "Standard", "7x7");
  const scramble = page.getByTestId("scramble");
  await expect(scramble).not.toHaveText(/Generating/, { timeout: 30_000 });
  const nPx = await scramble.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(nPx).toBeLessThan(nDefaultPx);
  const area = await page.getByTestId("scramble-area").boundingBox();
  const box = await scramble.boundingBox();
  expect(box?.y ?? -1).toBeGreaterThanOrEqual((area?.y ?? 0) - 1);
});

test("typing mode: a long scramble starts at the top, below the header", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openTimer(page);
  await setSetting(page, "Timer Mode", "Typing");
  await createSession(page, "Big", "Standard", "7x7");
  const scramble = page.getByTestId("scramble");
  await expect(scramble).not.toHaveText(/Generating/, { timeout: 30_000 });
  const header = await page.getByTestId("session-pill").boundingBox();
  const box = await scramble.boundingBox();
  expect((box?.y ?? 0) + 1).toBeGreaterThanOrEqual((header?.y ?? 0) + (header?.height ?? 0));
});

test("multiphase on a phone: the solve count stays beside a long session name", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openTimer(page);
  await createSession(page, "3BLD v7.3 Super long name", "Multiphase", "3BLD");
  const count = page.getByTestId("header-solve-count");
  await expect(count).toHaveText("0 today");
  await expect(count).toBeInViewport({ ratio: 1 });
  const pill = page.getByTestId("session-pill");
  const short = pill.getByText("2 Ph", { exact: true });
  await expect(short).toBeVisible();
  // The count is always visible, also on the smallest phones.
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(count).toBeInViewport({ ratio: 1 });
  // The widest phones are 430 px: still the short form only.
  await page.setViewportSize({ width: 430, height: 932 });
  await expect(short).toBeVisible();
  expect((await pill.getByText("PHASES: 2").boundingBox())?.width).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(short).toBeHidden();
  await expect(count).toBeInViewport({ ratio: 1 });
});

/* Bug hunt round 3 (2026-12-23). */

const sText = (page: Page) => page.getByTestId("scramble").textContent();

test("the scramble and its lock stay when the timer is left, the scramble also after a reload", async ({ page }) => {
  await openTimer(page);
  const sFirst = await sText(page);
  await page.getByTestId("scramble").click({ button: "right" });
  await page.getByRole("button", { name: "Lock Scramble" }).click();
  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Times");
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("scramble")).toHaveText(sFirst ?? "");
  await expect(page.getByRole("button", { name: "Unlock scramble" })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("scramble")).toHaveText(sFirst ?? "");
  // A solve uses it up.
  await startSolve(page);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  expect(await sText(page)).not.toBe(sFirst);
});

test("MultiBLD: the scrambles and the cube count survive a reload while the clock runs", async ({ page }) => {
  await openTimer(page);
  await createSession(page, "Multi", "Standard", "MultiBLD");
  await page.locator("#multi-attempted").fill("3");
  await expect(page.getByTestId("multi-scrambles")).toHaveText("3 scrambles \u00b7 tap to show", { timeout: 20_000 });
  const readList = async () => {
    await page.getByTestId("multi-scrambles").click();
    const aTexts = await page.getByTestId("multi-scramble-list").locator("li").allTextContents();
    await page.keyboard.press("Escape");
    return aTexts;
  };
  const aBefore = await readList();
  expect(aBefore).toHaveLength(3);
  await page.getByTestId("clock-start").click();
  await page.reload();
  await page.getByTestId("event-clock").click();
  await expect(page.locator("#multi-attempted")).toHaveValue("3");
  await expect(page.getByTestId("multi-scrambles")).toHaveText("3 scrambles \u00b7 tap to show");
  expect(await readList()).toEqual(aBefore);
});

test("a two-finger touch the system takes away does not block the timer", async ({ page }) => {
  await openTimer(page);
  await pointer(page, "pointerdown", 1);
  await pointer(page, "pointerdown", 2);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await pointer(page, "pointerdown", 3);
  await expectPhase(page, "ready");
  await pointer(page, "pointerup", 3);
  await expectPhase(page, "running");
});

for (const [nPlayers, sEvent] of [[2, "777"], [3, "777"], [4, "777"], [3, "minx"], [4, "minx"]] as const) test(`versus on a small phone: a ${sEvent} scramble is complete for each of ${nPlayers} players`, async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openTimer(page);
  await page.goto("/tools");
  await page.getByRole("button", { name: /^Versus/ }).click();
  await page.getByRole("button", { name: "+ New Versus Session" }).click();
  const form = page.getByRole("dialog", { name: "New Versus Session" });
  await form.getByRole("group", { name: "Players" }).getByRole("button", { name: String(nPlayers) }).click();
  await form.locator("select").first().selectOption(sEvent);
  await form.getByRole("button", { name: "Create" }).click();
  for (const [width, height] of [[360, 640], [667, 375]] as const) {
    await page.setViewportSize({ width, height });
    // Neighbours share one scramble; the top one of three has an own only upright.
    const aScrambles = nPlayers === 2 ? ["0", "1"] : nPlayers === 4 ? ["top", "bottom"] : width < height ? ["0", "bottom"] : ["bottom"];
    for (const sPlace of aScrambles) {
      const scramble = page.getByTestId(`versus-scramble-${sPlace}`);
      await expect(scramble).not.toHaveText(/Generating/, { timeout: 30_000 });
      await expect.poll(() => scramble.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
      expect(await scramble.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(sEvent === "777" ? 9 : 7.5);
    }
  }
});

test("Times: solves hidden by a search are not deleted with the selection", async ({ page }) => {
  await openTimer(page);
  await seedSolves(page, [9000, 10000, 11000]);
  await setSetting(page, "Show Solve Deletion Prompt", false);
  await page.getByRole("link", { name: "Times" }).click();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("button", { name: "Select All" }).click();
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("searchbox").fill("9.0");
  const list = page.getByRole("list", { name: "Solves" });
  await expect(list.getByRole("button", { name: /^11\.000/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Selection actions" }).click();
  await page.getByTestId("selection-menu").getByRole("button", { name: "Delete" }).click();
  await page.getByRole("searchbox").fill("");
  await expect(list.getByRole("button", { name: /^9\.000/ })).toHaveCount(0);
  await expect(list.getByRole("button", { name: /^1[01]\.000/ })).toHaveCount(2);
});

test("comp sim: no target for moved solves, and solves without a round are listed", async ({ page }) => {
  await openTimer(page);
  await seedSolves(page, [9000]);
  await createSession(page, "Comp", "Compsim");
  await createSession(page, "Other", "Standard");
  // Back in the first session: only the normal session is offered.
  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("button", { name: /^Session 1,/ }).click();
  await page.getByRole("link", { name: "Times" }).click();
  await page.getByRole("list", { name: "Solves" }).getByRole("button", { name: /^9\.000/ }).click({ button: "right" });
  const menu = page.getByRole("dialog");
  await expect(menu.getByRole("button", { name: "Other", exact: true })).toBeVisible();
  await expect(menu.getByRole("button", { name: "Comp", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  // A solve an earlier version moved there (no roundId).
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("timeroni");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction(["sessions", "solves"], "readwrite");
    const all = <T,>(sStore: string) =>
      new Promise<T[]>((resolve) => {
        const request = tx.objectStore(sStore).getAll();
        request.onsuccess = () => resolve(request.result as T[]);
      });
    const comp = (await all<{ id: string; name: string }>("sessions")).find((s) => s.name === "Comp");
    for (const solve of await all<{ sessionId: string }>("solves")) tx.objectStore("solves").put({ ...solve, sessionId: comp?.id });
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
    });
    db.close();
  });
  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("button", { name: /^Comp,/ }).click();
  await page.getByRole("link", { name: "Times" }).click();
  await expect(page.getByTestId("roundless").getByText("9.000")).toBeVisible();
});

test("the screen stays on in the tools and in typing mode", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as Window & { nLocks?: number };
    w.nLocks = 0;
    Object.defineProperty(navigator, "wakeLock", {
      value: {
        request: () => {
          w.nLocks = (w.nLocks ?? 0) + 1;
          const lock = { released: false, release: () => Promise.resolve(void (lock.released ||= Boolean((w.nLocks = (w.nLocks ?? 1) - 1) + 1))) };
          return Promise.resolve(lock);
        },
      },
    });
  });
  const nLocks = () => page.evaluate(() => (window as Window & { nLocks?: number }).nLocks);
  await openTimer(page);
  await expect.poll(nLocks).toBe(1);
  await page.getByRole("link", { name: "Sessions" }).click();
  await expect.poll(nLocks).toBe(0);
  await setSetting(page, "Timer Mode", "Typing");
  await expect.poll(nLocks).toBe(1);
  await page.goto("/tools");
  await expect.poll(nLocks).toBe(0);
  await page.getByRole("button", { name: /^Alg Trainer/ }).click();
  const tool = page.getByTestId("alg-trainer");
  await tool.getByRole("button", { name: "3x3", exact: true }).click();
  await tool.getByRole("button", { name: "PLL", exact: true }).click();
  await tool.getByRole("button", { name: /^Start / }).click();
  await expect(page.getByTestId("alg-timer")).toBeVisible();
  await expect.poll(nLocks).toBe(1);
});

for (const { sName, target } of [
  { sName: "the Sessions tab", target: (page: Page) => page.getByRole("link", { name: "Sessions" }) },
  { sName: "the scramble", target: (page: Page) => page.getByTestId("scramble") },
]) {
  test(`a stop on the place of ${sName} opens nothing`, async ({ page }, info) => {
    test.skip(info.project.name !== "mobile-chrome", "real touches (with the click the browser makes of them) need CDP");
    await openTimer(page);
    const box = await target(page).boundingBox();
    if (!box) throw new Error("target not visible");
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const cdp = await page.context().newCDPSession(page);
    await startSolve(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await expectPhase(page, "stopped");
    // The next scramble may replace the text; what matters is that the control is back under the finger.
    await expect(target(page)).toBeVisible();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expectPhase(page, "result");
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // A tap of its own still opens it.
    await page.touchscreen.tap(point.x, point.y);
    if (sName === "the scramble") await expect(page.getByRole("dialog", { name: "Scramble" })).toBeVisible();
    else await expect(page).toHaveURL(/\/sessions$/);
  });
}

/** Playwright has no screen keyboard: shrink the visual viewport as a phone does (the page keeps its size). */
async function setKeyboard(page: Page, nHeight: number) {
  await page.evaluate((nKeyboard) => {
    const viewport = window.visualViewport;
    if (!viewport) throw new Error("no visualViewport");
    Object.defineProperty(viewport, "height", { configurable: true, get: () => document.documentElement.clientHeight - nKeyboard });
    viewport.dispatchEvent(new Event("resize"));
  }, nHeight);
}

test("typing: the screen keyboard never covers the field and Save time (user feedback)", async ({ page }) => {
  // The reported phone: 360 px wide, about 385 px left above a high keyboard; three-line FTO scramble.
  await page.setViewportSize({ width: 360, height: 736 });
  await openTimer(page);
  await createSession(page, "Octa", "Standard", "FTO");
  await setSetting(page, "Timer Mode", "Typing");
  const input = page.getByLabel("Enter time");
  const save = page.getByRole("button", { name: "Save time" });
  const expectAbove = async (nVisible: number) => {
    for (const control of [input, save]) {
      const box = await control.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.y ?? 0) + (box?.height ?? 999)).toBeLessThanOrEqual(nVisible);
      expect(box?.y ?? -1).toBeGreaterThan(0);
    }
  };
  for (const sTime of ["10000", "10100", "10200", "10300", "10400"]) {
    await input.fill(sTime);
    await input.press("Enter");
    await expect(input).toHaveValue("");
  }
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 5");
  await input.click();
  await setKeyboard(page, 350);
  await expectAbove(386);
  await input.fill("4597");
  await save.click();
  await expect(page.getByTestId("pb-line")).toBeVisible();
  await input.click();
  await expectAbove(386);
  // Far too little room: the area scrolls, the entry row stays.
  await setKeyboard(page, 500);
  await expectAbove(236);
  // Keyboard closed: everything as before.
  await setKeyboard(page, 0);
  await expect(page.getByTestId("timer-root")).not.toHaveAttribute("data-keyboard");
  await expect(page.locator(".timer-footer")).toBeVisible();
});
