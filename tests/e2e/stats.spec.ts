import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, createSession, openSettings, openTimer, seedSolves, setSetting } from "./helpers";

async function enterTimes(page: Page, aTimes: string[]) {
  const input = page.getByLabel("Enter time");
  for (const sTime of aTimes) {
    await input.fill(sTime);
    await page.getByRole("button", { name: "Save time" }).click();
  }
}

test.beforeEach(async ({ page }) => {
  await openTimer(page);
  await setSetting(page, "Timer Mode", "Typing");
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

test("timer stats card: ao5; the mean is in the Stats tab", async ({ page, isMobile }) => {
  // A low phone screen has the one-row card with four values in typing mode.
  if (isMobile) await page.setViewportSize({ width: 393, height: 852 });
  await enterTimes(page, ["1000", "1200", "1100", "1300"]);
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 4");
  await expect(page.getByTestId("stat-ao5")).toHaveText("1 to go");
  await enterTimes(page, ["900", "DNF"]);
  // ao5 of 12, 11, 13, 9, DNF -> 11, 12, 13 = 12.00.
  await expect(page.getByTestId("stat-ao5")).toHaveText("12.000");
  await expect(page.getByTestId("stat-ao12")).toHaveText("6 to go");
  // The timer shows the first three of the list.
  await expect(page.getByTestId("stat-mean")).toHaveCount(0);
  // As in CubeTime, tapping AO5 opens the Stats Detail of the current average. The iOS install hint
  // (WebKit only) sits above the card until it is dismissed.
  const hint = page.getByTestId("install-hint");
  if (await hint.isVisible()) await hint.getByRole("button", { name: "Dismiss" }).click();
  await page.getByTestId("stat-ao5").click();
  await expect(page.getByRole("dialog", { name: "Stats Detail" }).getByTestId("stats-detail-average")).toHaveText("12.000");
});

test("PB n! badge: places 2-10 of a session with 300+ solves, place 1 keeps the crown", async ({ page }) => {
  // 299 solves from 10.000 s in 10 ms steps: the next one makes 300.
  await seedSolves(page, Array.from({ length: 299 }, (_, i) => 10_000 + i * 10));
  const badge = page.getByTestId("pb-rank");
  await expect(badge).toHaveCount(0);
  // 10.05 has five faster singles: place 6.
  await enterTimes(page, ["1005"]);
  await expect(badge).toHaveText("PB 6!");
  await expect(page.getByTestId("best-single-crown")).toHaveCount(0);
  // Outside the top 10: no badge.
  await enterTimes(page, ["2000"]);
  await expect(badge).toHaveCount(0);
  // A new best: "New PB: single", not "PB 1!".
  await enterTimes(page, ["900"]);
  await expect(page.getByTestId("pb-line")).toHaveText("New PB: single");
  await expect(badge).toHaveCount(0);
});

test("PB line above the time: new best single and averages, gone with the next solve", async ({ page }) => {
  const line = page.getByTestId("pb-line");
  await enterTimes(page, ["1000", "1000", "1000", "1000", "1000"]);
  // The first ao5 is no news (nothing to beat), ties are not better; the average is still marked as the best.
  await expect(page.locator("[data-best]").getByTestId("stat-ao5")).toHaveText("10.000");
  await expect(page.getByTestId("best-single-crown")).toBeVisible();
  await expect(line).toHaveCount(0);
  await enterTimes(page, ["1500", "1500"]);
  await expect(page.getByTestId("stat-ao5")).toHaveText("11.667");
  await expect(page.locator("[data-best]")).toHaveCount(0);
  await expect(page.getByTestId("best-single-crown")).toHaveCount(0);
  await enterTimes(page, ["900"]);
  await expect(line).toHaveText("New PB: single");
  await enterTimes(page, ["950", "950", "950"]);
  await expect(line).toHaveText("New PB: ao5 9.500");
  await enterTimes(page, ["2000"]);
  await expect(line).toHaveCount(0);
});

test("PB line on the timer: the same distance to scramble and time, neither moves", async ({ page }) => {
  await setSetting(page, "Timer Mode", "Timer");
  await seedSolves(page, [20_000, 20_000, 20_000, 20_000, 20_000]);
  const line = page.getByTestId("pb-line");
  await expect(line).toHaveCount(0);
  const before = { time: await page.getByTestId("time").boundingBox(), scramble: await page.getByTestId("scramble").boundingBox() };
  await seedSolves(page, [15_000], 6);
  await expect(line).toHaveText("New PB: single");
  // Its pop animation scales it for a moment.
  await line.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const [box, time, scramble] = await Promise.all([line.boundingBox(), page.getByTestId("time").boundingBox(), page.getByTestId("scramble").boundingBox()]);
  if (!box || !time || !scramble || !before.time || !before.scramble) throw new Error("not on screen");
  expect(Math.abs(time.y - before.time.y)).toBeLessThan(1);
  // The digits start a little below the top of their line box, the text ends a little above the end of its own.
  const nAbove = box.y - (scramble.y + scramble.height - 5);
  const nBelow = time.y + time.height * 0.14 - (box.y + box.height);
  expect(nAbove).toBeGreaterThan(3);
  expect(Math.abs(nAbove - nBelow)).toBeLessThanOrEqual(2);
});

test("time for an ao5 PB and false start below the time", async ({ page }) => {
  // Best ao5 12.000; the last four 11.0 12.0 12.0 13.0: under 12.000 the next ao5 is a new best.
  await seedSolves(page, [14_000, 14_000, 14_000, 14_000, 10_000, 12_000, 12_000, 12_000, 14_000, 14_000, 14_000, 14_000, 11_000, 12_000, 12_000, 13_000]);
  await expect(page.getByTestId("pb-target")).toHaveText("11.999 or faster for an ao5 PB");
  await expect(page.getByTestId("header-solve-count")).toHaveText("0 today");
  // 1.20 cannot be a real solve here: no PB line, Discard takes it back.
  await enterTimes(page, ["120"]);
  await expect(page.getByTestId("misstart")).toContainText("Too fast?");
  await expect(page.getByTestId("header-solve-count")).toHaveText("1 today");
  await expect(page.getByTestId("pb-line")).toHaveCount(0);
  await expect(page.getByTestId("best-single-crown")).toHaveCount(0);
  await expect(page.getByTestId("pb-target")).toHaveCount(0);
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByTestId("misstart")).toHaveCount(0);
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 16");
});

test("Times Displayed To: 2 d.p. truncates singles and rounds averages", async ({ page }) => {
  await enterTimes(page, ["10.005", "10.006", "10.007", "10.008", "10.009"]);
  await expect(page.getByTestId("time")).toHaveText("10.009");
  await expect(page.getByTestId("stat-ao5")).toHaveText("10.007");
  await openSettings(page, "General");
  await page.getByLabel("Times Displayed To").selectOption("2");
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("time")).toHaveText("10.00");
  await expect(page.getByTestId("stat-ao5")).toHaveText("10.01");
  await page.reload();
  await expect(page.getByTestId("stat-ao5")).toHaveText("10.01");
});

test("comp sim: target in the header, attempt of the round below the time; card shows BPA, WPA and the time to reach the target", async ({ page }) => {
  await createSession(page, "Comp", "Comp sim");
  await setSetting(page, "Timer Mode", "Typing");
  const pill = page.getByTestId("session-pill");
  const target = pill.getByLabel("Target ao5");
  await target.fill("11.50");
  await target.press("Enter");
  await expect(target).toHaveValue("11.500");
  // No solve count in the comp sim header: the session name needs the room (Tobi 2026-12-18).
  await expect(page.getByTestId("header-solve-count")).toHaveCount(0);
  await expect(page.getByTestId("round-info")).toHaveText("Solve 1 of 5");
  await expect(page.getByTestId("stat-target")).toHaveText("...");

  await enterTimes(page, ["1000", "1200", "1100", "1300"]);
  await expect(page.getByTestId("stat-bpa")).toHaveText("11.000");
  await expect(page.getByTestId("stat-wpa")).toHaveText("12.000");
  // (x + 11 + 12) / 3 <= 11.500 -> x <= 11.500
  await expect(page.getByTestId("stat-target")).toHaveText("11.500");
  await expect(page.getByTestId("round-info")).toHaveText("Solve 5 of 5");
  await expect(page.getByTestId("round-progress").getByRole("listitem")).toHaveText(["10.000", "12.000", "11.000", "13.000", ""]);
  await target.fill("12.50");
  await target.press("Enter");
  await expect(page.getByTestId("stat-target")).toHaveText("Guaranteed");
  await target.fill("10.50");
  await target.press("Enter");
  await expect(page.getByTestId("stat-target")).toHaveText("Not Possible");

  await enterTimes(page, ["900"]);
  await expect(page.getByTestId("round-info")).toHaveText("Round 1 Ao5 11.000");
  await expect(page.getByTestId("round-progress").getByRole("listitem")).toHaveText(["10.000", "12.000", "11.000", "(13.000)", "(9.000)"]);
  await expect(page.getByTestId("stat-bpa")).toHaveText("...");
});

test("stats page: BEST / CURRENT cards, Stats Detail, trend, spread", async ({ page, browserName, context }) => {
  await enterTimes(page, ["1000", "1200", "1100", "1300", "900", "DNF", "1150+"]);
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByRole("heading", { name: "Stats", exact: true })).toBeVisible();
  // Default stats AO5 AO12 AO100 MEAN: CURRENT has LAST first and MEAN last (no best, so no BEST row).
  await expect(page.getByTestId("current-card").getByTestId(/^current-\w+$/)).toHaveText(["13.500+", "12.500", "5 to go", "93 to go", "11.417"]);
  await expect(page.getByTestId("best-card").getByTestId(/^best-\w+$/)).toHaveText(["9.000", "11.000", "-", "-"]);
  // Mean of 10, 12, 11, 13, 9, 13.5 = 68.5 / 6 = 11.41666 -> 11.417
  await expect(page.getByTestId("current-mean")).toHaveText("11.417");
  await expect(page.getByTestId("best-single")).toHaveText("9.000");
  // ao5 windows: [10,12,11,13,9] 11.00; [12,11,13,9,DNF] 12.00; [11,13,9,DNF,13.5] 12.50
  await expect(page.getByTestId("current-ao5")).toHaveText("12.500");
  await expect(page.getByTestId("current-ao5")).not.toHaveAttribute("data-pb");
  await expect(page.getByTestId("best-ao5")).toHaveText("11.000");

  // Best AO5 -> Stats Detail with the times newest first.
  await page.getByTestId("best-ao5-row").click();
  const detail = page.getByRole("dialog", { name: "Stats Detail" });
  await expect(detail.getByTestId("stats-detail-average")).toHaveText("11.000");
  await expect(detail.getByTestId("stats-detail-times").getByRole("listitem")).toHaveCount(5);
  await expect(detail.getByTestId("stats-detail-times").getByRole("listitem").first()).toContainText("(9.000)");
  if (browserName === "chromium") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await detail.getByRole("button", { name: "Copy Average" }).click();
    await expect(detail.getByRole("status")).toHaveText("Copied.");
    const sText = await page.evaluate(() => navigator.clipboard.readText());
    expect(sText.split("\n").slice(0, 4)).toEqual(["AO5: 11.000", "", "Time List:", expect.stringMatching(/^1\. /)]);
    expect(sText).toContain("1. (9.000):\t");
  }
  await detail.getByRole("button", { name: "Done" }).click();

  await page.getByTestId("best-single-row").click();
  await expect(page.getByTestId("solve-detail")).toContainText("9.000");
  await page.getByTestId("solve-detail").getByRole("button", { name: "Done" }).click();

  await expect(page.getByTestId("time-trend").getByTestId("trend-chart")).toBeVisible();
  await page.getByTestId("trend-chart").click();
  // Big trend: a short session has no periods; the head shows the whole session, the list blocks of five.
  const trendSheet = page.getByRole("dialog", { name: "Time Trend" });
  const head = trendSheet.getByTestId("trend-head");
  await expect(head).toContainText("Today");
  await expect(head).toContainText("7 solves");
  await expect(head).toContainText("11.417");
  await expect(trendSheet.getByRole("group", { name: "Period" })).toHaveCount(0);
  await expect(trendSheet.getByTestId("trend-line-ao5")).toBeVisible();
  await trendSheet.getByTestId("trend-toggle-ao5").click();
  await expect(trendSheet.getByTestId("trend-line-ao5")).toHaveCount(0);
  await expect(trendSheet.getByTestId("trend-list").getByRole("button")).toHaveText([/^Solves 6 - 7/, /^Solves 1 - 5/]);
  // Arrow keys go solve by solve, the first step to the newest one.
  const plot = trendSheet.getByTestId("trend-plot");
  await plot.press("ArrowLeft");
  await expect(head).toContainText("Solve 7");
  await expect(head).toContainText("13.500+");
  await expect(trendSheet.getByTestId("trend-marker")).toBeVisible();
  await plot.press("ArrowLeft");
  await expect(head).toContainText("DNF");
  // A tap in the chart chooses the solve there, a tap on the head opens it; closing returns to the chart.
  const box = await plot.boundingBox();
  if (!box) throw new Error("no chart");
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height / 2);
  await expect(head).toContainText("Solve 3");
  await expect(trendSheet.getByTestId("trend-list").locator("[aria-current]")).toContainText("Solves 1 - 5");
  await trendSheet.getByTestId("trend-open").click();
  await expect(page.getByTestId("solve-detail")).toContainText("11.000");
  await page.getByTestId("solve-detail").getByRole("button", { name: "Done" }).click();
  // A row opens its part of the session, "All" goes back.
  await trendSheet.getByRole("button", { name: /^Solves 1 - 5/ }).click();
  await expect(head).toContainText("Solves 1 - 5");
  await expect(head).toContainText("5 solves");
  await trendSheet.getByRole("button", { name: "All", exact: true }).click();
  await expect(head).toContainText("7 solves");
  await trendSheet.getByRole("button", { name: "Close" }).click();
  await expect(trendSheet).toBeHidden();

  // Spread: 6 finished solves, 6 bins plus the "<" and ">" buckets; median (11 + 12) / 2.
  await page.getByTestId("time-trend").getByRole("button", { name: "Spread" }).click();
  await expect(page.getByTestId("distribution-bar")).toHaveCount(8);
  await expect(page.getByTestId("distribution-median")).toHaveText("11.500");

  // Footnote: clock times 10 + 12 + 11 + 13 + 9 + 0 (typed DNF) + 11.5 (the +2 is not time) = 66.5 s.
  await expect(page.getByTestId("total-solve-time")).toHaveText("1 min 6 s spent solving in this session");

});

test("big time trend: periods, months in the list, the average that fits, values under the finger", async ({ page }) => {
  // One solve a day (at noon) for 400 days, slowly faster; the newest today.
  const today = new Date();
  const aDays = Array.from({ length: 400 }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - 399 + i, 12).getTime());
  await seedSolves(page, aDays.map((_, i) => 20_000 - i * 20 + ((i * 7) % 11) * 100), 400, aDays);
  await page.getByRole("link", { name: "Stats" }).click();
  await page.getByTestId("trend-chart").click();
  const sheet = page.getByRole("dialog", { name: "Time Trend" });
  const head = sheet.getByTestId("trend-head");
  await expect(sheet.getByRole("group", { name: "Period" }).getByRole("button")).toHaveText(["100 solves", "30 days", "3 months", "1 year", "All"]);
  await expect(sheet.getByRole("button", { name: "All", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(head).toContainText("400 solves");
  await expect(head).toContainText("- today");
  const list = sheet.getByTestId("trend-list");
  await expect(list.getByRole("button").first()).toContainText(/^[A-Z][a-z]{2} \d{4}/);

  await sheet.getByRole("button", { name: "30 days" }).click();
  await expect(head).toContainText("30 solves");
  await expect(list.getByRole("button")).toHaveCount(30);
  await expect(list.getByRole("button").first()).toContainText("Today");
  // 30 solves: every average that has values is drawn.
  for (const s of ["ao5", "ao12", "ao100"]) await expect(sheet.getByTestId(`trend-line-${s}`)).toBeVisible();
  // The list follows the marker: the oldest day is far below at first.
  await sheet.getByTestId("trend-plot").press("Home");
  await expect(list.locator("[aria-current]")).toBeInViewport();
  await sheet.getByRole("button", { name: "Clear selection" }).click();
  await expect(head).toContainText("30 solves");

  // A month opens as days; no period is active then.
  await sheet.getByRole("button", { name: "All", exact: true }).click();
  await list.getByRole("button").nth(2).click();
  await expect(head).toContainText(/(28|29|30|31) solves/);
  await expect(sheet.locator('[aria-label=Period] [aria-pressed="true"]')).toHaveCount(0);
  // Deleting a solve from here closes the sheet, so the undo toast is reachable.
  await sheet.getByTestId("trend-plot").press("End");
  await sheet.getByTestId("trend-open").click();
  await page.getByTestId("solve-detail").getByRole("button", { name: "Delete Solve" }).click();
  await page.getByTestId("solve-detail").getByRole("alertdialog").getByRole("button", { name: "Delete Solve" }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByTestId("trend-chart").click();
  await expect(head).toContainText("400 solves");
});

test("stats page works with a single solve and with only DNFs", async ({ page }) => {
  await enterTimes(page, ["26"]);
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("best-single")).toHaveText("0.260");
  // The only solve is the best single: LAST is highlighted.
  await expect(page.getByTestId("current-last")).toHaveAttribute("data-pb", "true");
  await expect(page.getByTestId("time-trend")).toContainText("not enough solves to");
  await page.getByTestId("time-trend").getByRole("button", { name: "Spread" }).click();
  await expect(page.getByTestId("time-trend")).toContainText("not enough solves to");

  await page.getByRole("link", { name: "Timer" }).click();
  await enterTimes(page, ["DNF"]);
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("current-last")).toHaveText("DNF");
  await expect(page.getByTestId("current-last")).not.toHaveAttribute("data-pb");
  await expect(page.getByTestId("current-ao5")).toHaveText("3 to go");
  // afterEach checks that no error reached the console.
});

test("comp sim stats: current and best round, target reached, round results in the trend", async ({ page }) => {
  await createSession(page, "Comp", "Comp sim");
  await setSetting(page, "Timer Mode", "Typing");
  const target = page.getByTestId("session-pill").getByLabel("Target ao5");
  await target.fill("11.50");
  await target.press("Enter");
  await enterTimes(page, ["1000", "1200", "1100", "1300", "900", "1200", "1200", "1200", "1200", "1200"]);
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("compsim-count")).toHaveText("2");
  await expect(page.getByTestId("compsim-current")).toHaveText("12.000");
  await expect(page.getByTestId("compsim-best")).toHaveText("11.000");
  await expect(page.getByTestId("compsim-best-times").getByRole("listitem")).toHaveText(["10.000", "12.000", "11.000", "(13.000)", "(9.000)"]);
  await expect(page.getByTestId("compsim-target")).toHaveText("11.50");
  await expect(page.getByTestId("compsim-reached")).toHaveText("1/2");
  await expect(page.getByTestId("compsim-current-mo10")).toHaveText("-");
  await expect(page.getByTestId("best-single")).toHaveText("9.000");
  await expect(page.getByTestId("time-trend").getByTestId("trend-chart")).toBeVisible();
  await page.getByTestId("time-trend").getByRole("button", { name: "Spread" }).click();
  await expect(page.getByTestId("time-trend")).toContainText("not enough solves to");

  await page.getByTestId("compsim-best-block").click();
  const detail = page.getByRole("dialog", { name: "Stats Detail" });
  await expect(detail.getByTestId("stats-detail-average")).toHaveText("11.000");
  await expect(detail.getByTestId("stats-detail-times").getByRole("listitem")).toHaveCount(5);
});

test("average phases: every phase has its own colour in the bar and the legend", async ({ page }) => {
  await createSession(page, "Phases", "Multiphase", "3x3", 3);
  // Seed three-phase solves into the active session.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("timeroni");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const sessions = await new Promise<{ id: string; name: string }[]>((resolve) => {
      const request = db.transaction("sessions").objectStore("sessions").getAll();
      request.onsuccess = () => resolve(request.result as { id: string; name: string }[]);
    });
    const sId = sessions.find((s) => s.name === "Phases")?.id ?? "";
    const tx = db.transaction("solves", "readwrite");
    for (let i = 0; i < 5; i++) {
      const n = 1_700_000_000_000 + i * 60_000;
      tx.objectStore("solves").put({ id: crypto.randomUUID(), sessionId: sId, timeMs: 20_000 + i, penalty: "none", scramble: "R U", event: "333", phasesMs: [4_000, 12_000, 20_000 + i], createdAt: n, updatedAt: n, deleted: false });
    }
    await new Promise<void>((resolve) => (tx.oncomplete = () => resolve()));
  });
  await page.reload();
  await page.getByRole("link", { name: "Stats" }).click();
  const block = page.getByTestId("average-phases");
  await expect(block.locator("[data-phase-segment]")).toHaveCount(3);
  const aColours = await block.locator("[data-phase-segment]").evaluateAll((a) => a.map((el) => getComputedStyle(el).backgroundColor));
  expect(aColours).toHaveLength(3);
  expect(new Set(aColours).size).toBe(3);
  if (process.env.PHASE_SHOT) await block.screenshot({ path: process.env.PHASE_SHOT });
});
