import { expect, test } from "@playwright/test";
import { consoleProblems, createSession, dismissInstallHint, expectPhase, format, openTimer, pointer, seedSolves, setSetting, startSolve, swipe } from "./helpers";

test.beforeEach(async ({ page, browserName, isMobile }) => {
  await openTimer(page);
  await dismissInstallHint(page, browserName === "webkit" && isMobile);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

test("hold too short does not start", async ({ page }) => {
  await pointer(page, "pointerdown");
  await expectPhase(page, "holding");
  await page.waitForTimeout(100);
  await pointer(page, "pointerup");
  await expectPhase(page, "idle");
  await page.waitForTimeout(300);
  await expectPhase(page, "idle");
  await expect(page.getByTestId("time")).toHaveText("0.000");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("hold long enough starts, tap stops with the exact timestamp difference", async ({ page }) => {
  const sScramble = await page.getByTestId("scramble").textContent();
  const nStart = await startSolve(page);
  await expect(page.getByTestId("time")).not.toHaveText("0.000");
  await page.waitForTimeout(500);
  const nStop = await pointer(page, "pointerdown");
  await expectPhase(page, "stopped");
  const sExpected = format(nStop - nStart);
  await expect(page.getByTestId("time")).toHaveText(sExpected);
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await expect(page.getByRole("status").filter({ hasText: "Time:" })).toHaveText(`Time: ${sExpected}`);
  // The next scramble is shown after the solve.
  await expect(page.getByTestId("scramble")).not.toHaveText(sScramble ?? "");
});

test("stop guard: holding after the stop does not restart", async ({ page }) => {
  await startSolve(page);
  await pointer(page, "pointerdown");
  await expectPhase(page, "stopped");
  await page.waitForTimeout(600);
  await expectPhase(page, "stopped");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await page.waitForTimeout(200);
  await expectPhase(page, "result");
});

test("second finger stops a running timer; second finger aborts a hold", async ({ page }) => {
  await startSolve(page);
  await pointer(page, "pointerdown", 2);
  await expectPhase(page, "stopped");
  await pointer(page, "pointerup", 2);
  await expectPhase(page, "result");

  await pointer(page, "pointerdown", 1);
  await pointer(page, "pointerdown", 2);
  await expectPhase(page, "idle");
  await page.waitForTimeout(400);
  await expectPhase(page, "idle");
  await pointer(page, "pointerup", 1);
  await pointer(page, "pointerup", 2);
  await expectPhase(page, "idle");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
});

test("pointercancel aborts a hold", async ({ page }) => {
  await pointer(page, "pointerdown");
  await pointer(page, "pointercancel");
  await expectPhase(page, "idle");
});

test("time stays correct after the page goes to the background", async ({ page }) => {
  const nStart = await startSolve(page);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expectPhase(page, "running");
  const nStop = await pointer(page, "pointerdown");
  expect(nStop - nStart).toBeGreaterThan(1200);
  await expect(page.getByTestId("time")).toHaveText(format(nStop - nStart));
  await pointer(page, "pointerup");
});

test("penalty bar: +2, DNF, OK (as in CubeTime, no delete or comment in the bar)", async ({ page }) => {
  await startSolve(page);
  const nStop = await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  const sTime = await page.getByTestId("time").textContent();
  expect(nStop).toBeGreaterThan(0);

  // The bar is hidden until the user swipes down (as in CubeTime).
  const bar = page.getByTestId("post-solve");
  await expect(bar).toHaveCount(0);
  await swipe(page, "down");
  await bar.getByRole("button", { name: "+2" }).click();
  await expect(page.getByTestId("time")).toHaveText(/\+$/);
  await bar.getByRole("button", { name: "DNF" }).click();
  await expect(page.getByTestId("time")).toHaveText("DNF");
  // The raw time stays visible under the DNF.
  await expect(page.getByTestId("dnf-time")).toHaveText(`(${sTime})`);
  await bar.getByRole("button", { name: "OK" }).click();
  await expect(page.getByTestId("time")).toHaveText(sTime ?? "");
  await expect(page.getByTestId("dnf-time")).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Delete" })).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Comment" })).toHaveCount(0);
});

test('penalty bar "+": type a time in timer mode', async ({ page }) => {
  // Without any solve the bar offers only "+".
  await swipe(page, "down");
  const bar = page.getByTestId("post-solve");
  await expect(bar.getByRole("button", { name: "+2" })).toHaveCount(0);
  await bar.getByRole("button", { name: "Add time" }).click();
  const input = bar.getByLabel("Add time");
  await expect(input).toBeFocused();
  await expect(bar.getByRole("button", { name: "Done" })).toBeDisabled();
  await input.fill("12a");
  await bar.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Not a valid time" })).toBeVisible();
  await input.fill("12.345");
  await bar.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await expect(page.getByTestId("time")).toHaveText("12.345");
  // The bar stays open with the penalties for the typed solve.
  await bar.getByRole("button", { name: "+2" }).click();
  await expect(page.getByTestId("time")).toHaveText("14.345+");
});

test("inspection: starts at the release of a tap (as CubeTime), hold-to-start follows", async ({ page }) => {
  await setSetting(page, "Use Inspection", true);

  await pointer(page, "pointerdown");
  // The press only arms it; nothing starts until the finger lifts.
  await page.waitForTimeout(300);
  await expectPhase(page, "idle");
  await pointer(page, "pointerup");
  await expectPhase(page, "inspecting");
  await expect(page.getByTestId("time")).toHaveText("0");
  await expect(page.getByTestId("time")).toHaveText("1", { timeout: 3000 });
  await startSolve(page);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
});

test("inspection: a cancelled press, presses on the cards or the scramble and leaving the app start nothing", async ({ page }) => {
  await setSetting(page, "Use Inspection", true);
  // A press the browser cancels (system gesture, app switch) never starts inspection.
  await pointer(page, "pointerdown");
  await pointer(page, "pointercancel");
  await page.waitForTimeout(200);
  await expectPhase(page, "idle");
  // Real clicks (hit-tested) on empty spots beside the scramble and in the footer (they used to reach
  // the timer field) start nothing: only the timer field does.
  const scramble = await page.getByTestId("scramble-area").boundingBox();
  const footer = await page.locator("footer").boundingBox();
  if (!scramble || !footer) throw new Error("layout missing");
  for (const [nX, nY] of [
    [scramble.x + 3, scramble.y + scramble.height / 2],
    [footer.x + 3, footer.y + footer.height - 4],
  ] as const) {
    await page.mouse.click(nX, nY);
    await page.waitForTimeout(150);
    await expectPhase(page, "idle");
  }
  // Leaving the app during inspection drops it instead of ending as a 0.000 DNF.
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "inspecting");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expectPhase(page, "idle");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("inspection: Cancel under the time ends the inspection", async ({ page }) => {
  await setSetting(page, "Use Inspection", true);
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  await expect(cancel).toBeHidden();
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "inspecting");
  await cancel.click();
  await expectPhase(page, "idle");
  await expect(cancel).toBeHidden();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("stats card: long averages (minutes, hours) shrink to fit their cells", async ({ page }) => {
  const card = page.getByTestId("timer-stats");
  const expectInside = async () => {
    const box = await card.boundingBox();
    if (!box) throw new Error("no stats card");
    const aBoxes = [];
    for (const sId of ["stat-ao5", "stat-ao12", "stat-ao100"]) {
      const value = await page.getByTestId(sId).boundingBox();
      if (!value) throw new Error(`no ${sId}`);
      expect(value.x).toBeGreaterThanOrEqual(box.x);
      expect(value.x + value.width).toBeLessThanOrEqual(box.x + box.width);
      aBoxes.push(value);
    }
    // One below the other, never overlapping.
    const [ao5, ao12, ao100] = aBoxes as [typeof box, typeof box, typeof box];
    expect(ao5.y + ao5.height).toBeLessThanOrEqual(ao12.y);
    expect(ao12.y + ao12.height).toBeLessThanOrEqual(ao100.y);
  };

  // Times around a minute (5x5) and short ones keep the full size where they fit.
  await seedSolves(page, Array.from({ length: 100 }, (_, i) => 61_000 + ((i * 7919) % 9000)));
  await expect(page.getByTestId("stat-ao5")).toHaveText(/^1:0\d\.\d{3}$/);
  await expectInside();
  // Over an hour (multi-blind): shown as minutes, e.g. 62:04.832.
  await seedSolves(page, Array.from({ length: 100 }, (_, i) => 3_723_000 + i * 37), 200);
  await expect(page.getByTestId("stat-ao100")).toHaveText(/^62:0\d\.\d{3}$/);
  await expectInside();

  // The Stats tab: every value stays inside its card (BEST / CURRENT), also vertically.
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("current-ao5")).toHaveText(/^62:0\d\.\d{3}$/);
  for (const sId of ["current-last", "current-ao5", "current-ao12", "current-ao100", "current-mean", "best-single", "best-ao12", "best-ao100", "best-ao5"]) {
    const nOverflow = await page.getByTestId(sId).evaluate((el) => {
      const elBlock = el.closest("section") ?? el.parentElement;
      if (!elBlock) return -1;
      const value = el.getBoundingClientRect();
      const block = elBlock.getBoundingClientRect();
      // Pixels sticking out on any side (the block clips with overflow: hidden).
      return Math.max(0, block.left - value.left, value.right - block.right, block.top - value.top, value.bottom - block.bottom);
    });
    expect(nOverflow, sId).toBeLessThanOrEqual(0.5);
  }
});

test("Stats Detail from the timer card scrolls and closes (X, Done)", async ({ page }) => {
  await seedSolves(page, Array.from({ length: 12 }, (_, i) => 61_000 + i * 100));
  const dialog = page.getByRole("dialog", { name: "Stats Detail" });
  await page.getByTestId("stat-ao12").click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await expectPhase(page, "idle");

  await page.getByTestId("stat-ao12").click();
  const done = dialog.getByRole("button", { name: "Done" });
  // Done sits below the 12 times: reachable only if the sheet scrolls.
  await done.scrollIntoViewIfNeeded();
  await done.click();
  await expect(dialog).toBeHidden();
  await expectPhase(page, "idle");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 12");
});

test("dialogs open without a focused button", async ({ page }) => {
  await seedSolves(page, [9000]);
  await page.getByTestId("scramble").click();
  const dialog = page.getByRole("dialog", { name: "Scramble" });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("DIALOG");
});

test("focus ring: none on touch devices, kept for the keyboard elsewhere", async ({ page, isMobile }) => {
  await seedSolves(page, [9000, 9100, 9200, 9300, 9400]);
  const ao5 = page.getByTestId("stat-ao5");
  await ao5.click();
  await page.getByRole("dialog", { name: "Stats Detail" }).getByRole("button", { name: "Close" }).click();
  // Focus a button by keyboard and check what the user would see.
  await page.keyboard.press("Tab");
  const sOutline = await page.evaluate(() => {
    const el = document.activeElement;
    return el && el !== document.body ? getComputedStyle(el).outlineStyle : "no focus";
  });
  if (isMobile) expect(sOutline === "none" || sOutline === "no focus").toBe(true);
  else expect(sOutline).toBe("solid");
});

test("BLD sessions show SUCCESS and WO50 instead of AO12 and AO100", async ({ page }) => {
  // 50 solves: every third one a DNF.
  await seedSolves(page, Array.from({ length: 50 }, (_, i) => 60_000 + i * 100));
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("timeroni");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction(["sessions", "solves"], "readwrite");
    const sessions = tx.objectStore("sessions");
    const solves = tx.objectStore("solves");
    await new Promise<void>((resolve) => {
      sessions.getAll().onsuccess = (e) => {
        for (const s of (e.target as IDBRequest<{ event: string }[]>).result) sessions.put({ ...s, event: "333bf" });
        solves.getAll().onsuccess = (ev) => {
          (ev.target as IDBRequest<{ createdAt: number; penalty: string; event: string }[]>).result
            .sort((a, b) => a.createdAt - b.createdAt)
            .forEach((s, i) => solves.put({ ...s, event: "333bf", penalty: i % 3 === 0 ? "dnf" : "none" }));
          resolve();
        };
      };
    });
    await new Promise<void>((resolve) => (tx.oncomplete = () => resolve()));
    db.close();
  });
  await page.reload();
  // 17 DNFs out of 50 (i = 0, 3, ..., 48): 33 / 50 = 66.00 %.
  await expect(page.getByTestId("stat-success")).toHaveText("66.00%");
  await expect(page.getByTestId("stat-wo50")).toHaveText(/^1:0\d\.\d{3}$/);
  await expect(page.getByTestId("stat-ao12")).toHaveCount(0);
  await expect(page.getByTestId("stat-ao100")).toHaveCount(0);

  // Stats tab: SUCCESS / WO50, best WO50 and the accuracy chart instead of AO12 / AO100.
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("current-success")).toHaveText("66.00%");
  await expect(page.getByTestId("best-success")).toHaveCount(0);
  await expect(page.getByTestId("current-wo50")).toHaveText(/^1:0\d\.\d{3}$/);
  await expect(page.getByTestId("best-wo50")).toHaveText(/^1:0\d\.\d{3}$/);
  await expect(page.getByTestId("accuracy-chart")).toBeVisible();
  await expect(page.getByTestId("current-ao12")).toHaveCount(0);
  await expect(page.getByTestId("best-ao100")).toHaveCount(0);
});

test("without the scramble image the stats card is one full-width row", async ({ page }) => {
  await setSetting(page, "Show draw scramble on timer", false);
  const card = page.getByTestId("timer-stats");
  const box = await card.boundingBox();
  const footer = await page.locator("footer").first().boundingBox();
  if (!box || !footer) throw new Error("no card");
  expect(box.width).toBeGreaterThan(footer.width - 60);
  expect(box.height).toBeLessThanOrEqual(64);
  const [ao5, ao100] = await Promise.all([page.getByTestId("stat-ao5").boundingBox(), page.getByTestId("stat-ao100").boundingBox()]);
  expect(Math.abs((ao5?.y ?? 0) - (ao100?.y ?? 1))).toBeLessThan(2);
});

test("without the scramble image the stats card shows four averages side by side, long ones shrink", async ({ page }) => {
  await setSetting(page, "Show draw scramble on timer", false);
  const card = page.getByTestId("timer-stats");
  const values = card.locator("[data-testid^=stat-]");
  // Around ten seconds, a minute, and over an hour.
  for (const [nRound, nBaseMs] of [10_000, 61_000, 3_723_000].entries()) {
    await seedSolves(page, Array.from({ length: 100 }, (_, i) => nBaseMs + ((i * 7919) % 900)), (nRound + 1) * 100);
    await expect(page.getByTestId("stat-mean")).toHaveText(/^[\d:]+\.\d{3}$/);
    expect(await values.evaluateAll((a) => a.map((el) => el.getAttribute("data-testid")))).toEqual(["stat-ao5", "stat-ao12", "stat-ao100", "stat-mean"]);
    const box = await card.boundingBox();
    if (!box) throw new Error("no card");
    let nRight = box.x;
    for (const value of await values.all()) {
      const v = await value.boundingBox();
      if (!v) throw new Error("no value");
      expect(v.x).toBeGreaterThanOrEqual(nRight);
      nRight = v.x + v.width;
    }
    expect(nRight).toBeLessThanOrEqual(box.x + box.width);
  }
  // The sheet marks the same four.
  await card.click({ button: "right" });
  const sheet = page.getByRole("dialog", { name: "Customise averages" });
  await expect(sheet).toContainText("The first 4 are on the timer");
  await expect(sheet.getByRole("listitem").filter({ hasText: "on the timer" })).toHaveCount(4);
});

test("custom averages: long press the card, add AO67, the card and the Stats tab show it", async ({ page }) => {
  await seedSolves(page, Array.from({ length: 70 }, (_, i) => 10_000 + i * 10));
  const card = page.getByTestId("timer-stats");
  await card.click({ button: "right" });
  const sheet = page.getByRole("dialog", { name: "Customise averages" });
  await expect(sheet).toContainText("4 of 5");
  await sheet.getByLabel("Number of solves").fill("67");
  await sheet.getByRole("button", { name: "Add", exact: true }).click();
  await expect(sheet).toContainText("5 of 5");
  await expect(sheet.getByRole("button", { name: "AO50" })).toBeDisabled();
  // The timer shows the first three of the list: from place 5 to place 3.
  await sheet.getByRole("button", { name: "Move AO67 up" }).click();
  await sheet.getByRole("button", { name: "Move AO67 up" }).click();
  await expect(sheet.getByRole("listitem").filter({ hasText: "AO67" })).toContainText("on the timer");
  await expect(sheet.getByRole("listitem").filter({ hasText: "AO100" })).not.toContainText("on the timer");
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(page.getByTestId("stat-ao67")).toHaveText(/^1\d\.\d{3}$/);
  const aOrder = await card.locator("[data-testid^=stat-]").evaluateAll((a) => a.map((el) => el.getAttribute("data-testid")));
  expect(aOrder).toEqual(["stat-ao5", "stat-ao12", "stat-ao67"]);
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("best-ao67")).toHaveText(/^1\d\.\d{3}$/);
});

test("streak badge: from 3 solves faster than the mean, a new tier every 3, a slower solve ends it", async ({ page }) => {
  // Oldest first: six slow solves, then three fast ones (mean ~13.3 s): a streak of 3.
  await seedSolves(page, [16_000, 16_000, 16_000, 16_000, 16_000, 16_000, 9_000, 9_000, 9_000]);
  const badge = page.getByTestId("streak-badge");
  await expect(badge).toHaveAttribute("data-tier", "1");
  await expect(badge).toContainText("3");
  await badge.click();
  await expect(badge).toContainText("3 in a row under 15.000, your mean at the start");
  // Three more fast solves: 6 in a row, tier 2 (two flames).
  await seedSolves(page, [9_000, 9_000, 9_000], 12);
  await expect(badge).toHaveAttribute("data-tier", "2");
  await expect(badge).toContainText("6");
  await expect(badge.locator("svg")).toHaveCount(2);
  // Much faster ones pull the mean under the 9 s solves: they still count, the mean of the start stays.
  await seedSolves(page, Array.from({ length: 12 }, () => 1_000), 24);
  await expect(badge).toHaveText("18");
  // A slow solve ends the streak.
  await seedSolves(page, [20_000], 25);
  await expect(badge).toHaveCount(0);
});

test("custom averages: Weighted of for any event from the Stats tab, chosen per session", async ({ page }) => {
  await seedSolves(page, Array.from({ length: 20 }, (_, i) => 10_000 + i * 10));
  await page.getByRole("link", { name: "Stats" }).click();
  await page.getByRole("button", { name: "Averages", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Customise averages" });
  await sheet.getByRole("button", { name: "Remove AO100" }).click();
  await sheet.getByLabel("Kind").selectOption("wo");
  await sheet.getByLabel("Number of solves").fill("12");
  await sheet.getByRole("button", { name: "Add", exact: true }).click();
  await sheet.getByRole("button", { name: "Move WO12 up" }).click();
  await sheet.getByRole("button", { name: "Close" }).click();
  await page.getByRole("link", { name: "Timer" }).click();
  // Mean of the fastest 6 of the last 12 (10.080 .. 10.130).
  await expect(page.getByTestId("stat-wo12")).toHaveText("10.105");
  // Another session keeps its own (default) choice.
  await createSession(page, "Other", "Standard");
  await expect(page.getByTestId("stat-ao100")).toBeVisible();
  await expect(page.getByTestId("stat-wo12")).toHaveCount(0);
});

test("customise averages: with five entries no row is squeezed and the sheet scrolls to the end", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.getByTestId("timer-stats").click({ button: "right" });
  const sheet = page.getByRole("dialog", { name: "Customise averages" });
  await sheet.getByRole("button", { name: "WO50" }).click();
  await expect(sheet).toContainText("5 of 5");
  const aHeights = await sheet.getByRole("list", { name: "Shown stats" }).locator("li").evaluateAll((a) => a.map((el) => el.getBoundingClientRect().height));
  expect(aHeights).toHaveLength(5);
  for (const n of aHeights) expect(n).toBeGreaterThanOrEqual(47);
  const reset = sheet.getByRole("button", { name: /^Back to / });
  await reset.scrollIntoViewIfNeeded();
  await expect(reset).toBeInViewport();
});
