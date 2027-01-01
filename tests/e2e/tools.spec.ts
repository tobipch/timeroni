import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, expectPhase, format, openTimer, pointer, startSolve } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openTimer(page);
  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("link", { name: "Tools" }).click();
  await expect(page.getByRole("heading", { name: "Tools" })).toBeVisible();
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

async function surfacePointer(page: Page, type: "pointerdown" | "pointerup"): Promise<number> {
  return page.evaluate((sType) => {
    const el = document.querySelector("[data-testid=timer-only-surface]");
    if (!el) throw new Error("timer only surface missing");
    const event = new PointerEvent(sType, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event.timeStamp;
  }, type);
}

test("timer only times a solve and records nothing", async ({ page }) => {
  await page.getByRole("button", { name: /Timer Only/ }).click();
  const root = page.getByTestId("timer-only");
  // Tools are loaded when opened: wait for the surface before touching it.
  await expect(root).toBeVisible();
  await surfacePointer(page, "pointerdown");
  await expect(root).toHaveAttribute("data-phase", "ready");
  const nStart = await surfacePointer(page, "pointerup");
  await expect(root).toHaveAttribute("data-phase", "running");
  await page.waitForTimeout(300);
  const nStop = await surfacePointer(page, "pointerdown");
  await surfacePointer(page, "pointerup");
  await expect(root).toHaveAttribute("data-phase", "result");
  await expect(root.getByTestId("time")).toHaveText(format(nStop - nStart));
  await root.getByRole("button", { name: "Close" }).click();
  await expect(root).toHaveCount(0);

  // Nothing was saved to the session.
  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("scramble only shows one scramble, a tap gives the next one", async ({ page }) => {
  await page.getByRole("button", { name: /Scramble Only/ }).click();
  const text = page.getByTestId("scramble-only-text");
  await expect(text).toBeVisible({ timeout: 20_000 });
  const sFirst = await text.textContent();
  await page.getByRole("button", { name: "Next scramble" }).click();
  await expect(text).not.toHaveText(sFirst ?? "", { timeout: 20_000 });

  await page.getByLabel("Puzzle").selectOption({ label: "Pyraminx" });
  // Pyraminx scrambles end with tip moves in lower case (or plain face moves): no wide 3x3 moves.
  await expect(text).toHaveText(/^[RLUBrlub' ]+$/, { timeout: 20_000 });
});

test("scramble generator makes the requested number of scrambles", async ({ page }) => {
  await page.getByRole("button", { name: /Scramble Generator/ }).click();
  const tool = page.getByTestId("scramble-generator");
  const count = tool.getByLabel("Number of scrambles");
  await count.fill("6000");
  await expect(count).toHaveValue("");
  await count.fill("3");
  await tool.getByRole("button", { name: "Generate!" }).click();
  await expect(tool.getByText("Success!")).toBeVisible({ timeout: 30_000 });
  await expect(tool.getByTestId("generated-scrambles").getByRole("listitem")).toHaveCount(3);
  await expect(tool.getByRole("progressbar", { name: "Progress" })).toHaveAttribute("aria-valuenow", "3");
  await expect(count).toBeDisabled();
  await expect(tool.getByRole("button", { name: "Share" })).toBeVisible();
});

test("scramble generator offers every relay type", async ({ page }) => {
  await page.getByRole("button", { name: /Scramble Generator/ }).click();
  const tool = page.getByTestId("scramble-generator");
  await expect(tool.getByLabel("Relay type")).toHaveCount(0);
  await tool.getByLabel("Puzzle").selectOption("relay");
  const type = tool.getByLabel("Relay type");
  await expect(type).toHaveValue("r234");
  await expect(type.locator("option")).toHaveCount(12);
  await type.selectOption({ label: "Minx relay" });
  await expect(tool.getByText("Pyraminx, Skewb, Megaminx")).toBeVisible();
  await tool.getByLabel("Number of scrambles").fill("2");
  await tool.getByRole("button", { name: "Generate!" }).click();
  await expect(tool.getByText("Success!")).toBeVisible({ timeout: 30_000 });
  await expect(type).toBeDisabled();
  const items = tool.getByTestId("generated-scrambles").getByRole("listitem");
  await expect(items).toHaveCount(2);
  await expect(items.first().getByTestId("relay-label")).toHaveText(["Pyraminx", "Skewb", "Megaminx"]);
});

test("calculator: average with trimmed times, penalties, edit and mean", async ({ page }) => {
  await page.getByRole("button", { name: /Calculator/ }).click();
  const tool = page.getByTestId("calculator");
  const time = tool.getByLabel("Time", { exact: true });
  for (const sTime of ["1000", "1200", "1100", "1300", "900"]) {
    await expect(tool.getByText(/^SOLVE \d$/)).toBeVisible();
    await time.fill(sTime);
    await time.press("Enter");
  }
  await expect(tool.getByTestId("calculator-result")).toHaveText("= 11.000");
  await expect(tool.getByTestId("calculator-solve").nth(3)).toHaveText(/^\(13\.000\)/);
  await expect(tool.getByTestId("calculator-solve").nth(4)).toHaveText(/^\(9\.000\)/);

  // 12.00 becomes DNF: trimmed as the worst, ao5 (10 + 11 + 13) / 3.
  await tool.getByRole("button", { name: "Options for time 2" }).click();
  await tool.getByRole("button", { name: "DNF" }).click();
  await expect(tool.getByTestId("calculator-result")).toHaveText("= 11.333");

  // Edit time 1 to 14.00.
  await tool.getByRole("button", { name: "Options for time 1" }).click();
  await tool.getByRole("button", { name: "Edit time 1" }).click();
  await expect(tool.getByText("EDITING SOLVE 1")).toBeVisible();
  await time.fill("1400");
  await time.press("Enter");
  await expect(tool.getByTestId("calculator-result")).toHaveText("= 12.667");

  // Mean of the 5: DNF.
  await tool.getByLabel("Calculator type").selectOption("mean");
  await expect(tool.getByTestId("calculator-result")).toHaveText("= DNF");

  await tool.getByRole("button", { name: "Start Over" }).click();
  await expect(tool.getByTestId("calculator-solve")).toHaveCount(0);
  await expect(tool.getByText("SOLVE 1")).toBeVisible();
});

async function solveOnTimer(page: Page, nCount: number) {
  await startSolve(page);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("solve-count")).toHaveText(`Solves: ${nCount}`);
}

test("goals: a daily goal counts the linked session and pops up on the timer; daily stats show the day", async ({ page }) => {
  await page.getByRole("button", { name: /^Goals/ }).click();
  const tool = page.getByTestId("goals");
  await expect(tool).toContainText("No goals yet");
  await tool.getByRole("button", { name: "+ Goal" }).click();
  const form = page.getByTestId("goal-form");
  await form.getByLabel("NUMBER OF SOLVES").fill("2");
  // The active session is linked already.
  await expect(form.getByRole("checkbox")).toBeChecked();
  await form.getByRole("button", { name: "Save Goal" }).click();
  await expect(tool.getByTestId("goal")).toContainText("2 solves");
  await expect(tool.getByTestId("goal-value")).toHaveText("0 / 2");
  await expect(tool.getByTestId("goals-today")).toHaveText("TODAY · 0 OF 1 DONE");
  await tool.getByRole("button", { name: "Close" }).click();
  // The tile shows today's state instead of its description.
  await expect(page.getByRole("button", { name: /^Goals/ })).toContainText("0 of 1 done today");

  await page.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await solveOnTimer(page, 1);
  await expect(page.getByTestId("goal-toast")).toHaveCount(0);
  await solveOnTimer(page, 2);
  const toast = page.getByTestId("goal-toast");
  await expect(toast).toContainText("Goal reached: 2 solves");
  await toast.click();
  await expect(toast).toHaveCount(0);
  // Announced once a day only.
  await solveOnTimer(page, 3);
  await page.waitForTimeout(300);
  await expect(toast).toHaveCount(0);

  await page.getByRole("link", { name: "Sessions" }).click();
  await page.getByRole("link", { name: "Tools" }).click();
  await expect(page.getByRole("button", { name: /^Goals/ })).toContainText("1 of 1 done today");
  await page.getByRole("button", { name: /^Goals/ }).click();
  await expect(page.getByTestId("goal-value")).toHaveText("Done");
  await expect(page.getByTestId("goals-today")).toHaveText("TODAY · 1 OF 1 DONE");
  await page.getByRole("button", { name: "Close" }).click();

  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.getByTestId("daily-streak")).toHaveText("1");
  await expect(page.getByTestId("daily-day-count")).toContainText("3 solves");
  await page.getByTestId("daily").getByRole("button", { name: "All sessions" }).click();
  await expect(page.getByTestId("daily-day-count")).toContainText("3 solves");
  // The chosen day's solves as CSV (desktop: a download; touch devices open the share sheet instead).
  if (!(await page.evaluate(() => matchMedia("(pointer: coarse)").matches))) {
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("daily-export").click()]);
    expect(download.suggestedFilename().replace(/_/g, " ")).toMatch(/^Timeroni - All sessions - \d{4}-\d{2}-\d{2}\.csv$/);
    const sCsv = await readFile(await download.path(), "utf8");
    expect(sCsv.trim().split("\r\n")).toHaveLength(4);
    expect(sCsv).toMatch(/^Session,Event,Time,Penalty/);
  }
});

test("solver: shortest crosses for every colour of a typed scramble", async ({ page }) => {
  await page.getByRole("button", { name: /^Solver/ }).click();
  const tool = page.getByTestId("solver");
  await tool.getByLabel("SCRAMBLE").fill("R U");
  await expect(tool.getByTestId("solver-row")).toHaveCount(6);
  await expect(tool.getByTestId("solver-results")).toHaveAttribute("aria-busy", "false");
  await tool.getByRole("button", { name: "White", exact: true }).click();
  await expect(tool.getByTestId("solver-row")).toHaveCount(1);
  // White is on top: turn it down (x2, so U is now called D), then undo U and R.
  await expect(tool.getByTestId("solver-solution")).toHaveText("x2 D' R'");
  await tool.getByLabel("SCRAMBLE").fill("Rw U");
  await expect(tool.getByRole("alert")).toContainText("Only face turns");
  await tool.getByRole("button", { name: "2x2", exact: true }).click();
  await tool.getByLabel("SCRAMBLE").fill("R U R'");
  await tool.getByRole("button", { name: "Layer", exact: true }).click();
  await expect(tool.getByTestId("solver-row")).toHaveCount(1);
});

test("solver: FTO first center and first block for all colours or a chosen one", async ({ page }) => {
  await page.getByRole("button", { name: /^Solver/ }).click();
  const tool = page.getByTestId("solver");
  await tool.getByRole("button", { name: "FTO", exact: true }).click();
  await tool.getByLabel("SCRAMBLE").fill("R BL'");
  await expect(tool.getByTestId("solver-row")).toHaveCount(8);
  await tool.getByRole("button", { name: "White", exact: true }).click();
  await expect(tool.getByTestId("solver-row")).toHaveCount(1);
  await expect(tool.getByTestId("solver-image").locator("twisty-player")).toBeVisible();
  // BL' is on the far side of R and leaves the white center alone.
  await expect(tool.getByTestId("solver-solution")).toHaveText("R'center on U");
  await tool.getByRole("button", { name: "First block", exact: true }).click();
  await expect(tool.getByTestId("solver-solution")).toHaveText(/center on (U|F|BR|BL)$/);
  await tool.getByRole("button", { name: "All colours", exact: true }).click();
  await expect(tool.getByTestId("solver-row")).toHaveCount(8);
  await tool.getByLabel("SCRAMBLE").fill("Rw U");
  await expect(tool.getByRole("alert")).toContainText("BR BL");
});

test("alg trainer: puzzle, set, cases; a set-up scramble, the case after the stop; own algorithms", async ({ page }) => {
  await page.getByRole("button", { name: /^Alg Trainer/ }).click();
  const tool = page.getByTestId("alg-trainer");
  const back = tool.getByRole("button", { name: "Back" });
  const openSet = async (sPuzzle: string, sSet: string) => {
    while (await back.isVisible()) await back.click();
    await tool.getByRole("button", { name: sPuzzle, exact: true }).click();
    await tool.getByRole("button", { name: sSet, exact: true }).click();
    await expect(tool.getByTestId("alg-set-badge")).toHaveText(sPuzzle === "One Handed" ? `OH ${sSet}` : sSet);
  };
  // Opens on the puzzle list (user request); a set shows a labelled way back. Other sets load on demand
  // and keep their own choice.
  await expect(tool.getByRole("button", { name: "3x3", exact: true })).toBeVisible();
  await expect(back).toHaveCount(0);
  await tool.getByRole("button", { name: "FTO", exact: true }).click();
  await expect(back).toHaveText("Puzzles");
  await back.click();
  await openSet("2x2", "EG-1");
  await expect(tool.getByTestId("alg-selected-count")).toHaveText("40 OF 40 CASES");
  await tool.getByRole("button", { name: "Sune", exact: true }).click();
  await expect(tool.getByTestId("alg-selected-count")).toHaveText("34 OF 40 CASES");
  await openSet("Pyraminx", "L4E");
  await expect(tool.getByTestId("alg-selected-count")).toHaveText("35 OF 35 CASES");
  await openSet("2x2", "EG-1");
  await expect(tool.getByTestId("alg-selected-count")).toHaveText("34 OF 40 CASES");
  await openSet("3x3", "PLL");
  await tool.getByRole("button", { name: "None" }).click();
  await expect(tool.getByTestId("alg-selected-count")).toHaveText("0 OF 21 CASES");
  const start = tool.getByRole("button", { name: /^Start/ });
  await expect(start).toBeDisabled();
  await tool.getByRole("button", { name: "T perm" }).click();
  await expect(tool.getByTestId("alg-selected-count")).toHaveText("1 OF 21 CASES");
  // The Start button stays on screen without scrolling.
  await expect(start).toBeInViewport();
  await expect(start).toHaveText(/1 case$/);
  await start.click();
  await expect(tool.getByTestId("alg-scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });

  const touch = (sType: "pointerdown" | "pointerup") =>
    page.evaluate((sType) => {
      const el = document.querySelector("[data-testid=alg-surface]");
      if (!el) throw new Error("alg trainer surface missing");
      el.dispatchEvent(new PointerEvent(sType, { pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, bubbles: true, cancelable: true }));
    }, sType);
  const timer = tool.getByTestId("alg-timer");
  const solveOnce = async () => {
    await touch("pointerdown");
    await expect(timer).toHaveAttribute("data-phase", "ready");
    await touch("pointerup");
    // No inspection in the trainer, whatever the setting.
    await expect(timer).toHaveAttribute("data-phase", "running");
    await page.waitForTimeout(200);
    await touch("pointerdown");
    await touch("pointerup");
    await expect(timer).toHaveAttribute("data-phase", "result");
  };
  await solveOnce();
  await expect(tool.getByTestId("alg-reveal-name")).toHaveText("T perm");
  // The most used algorithm.
  await expect(tool.getByTestId("alg-reveal-alg")).toHaveText("R U R' U' R' F R2 U' R' U' R U R' F'");
  const reveal = tool.getByTestId("alg-reveal");
  await expect(reveal.getByTestId("alg-setup")).toHaveText("Setup F R U' R' U R U R2 F' R U R U' R'");

  await tool.getByRole("button", { name: /Cases/ }).click();
  await expect(tool.getByRole("button", { name: "T perm" })).toContainText("(1)");

  // One Handed: the 3x3 sets and algorithms, with their own chosen cases and times.
  await back.click();
  await back.click();
  await tool.getByRole("button", { name: "One Handed", exact: true }).click();
  await tool.getByRole("button", { name: "PLL", exact: true }).click();
  await expect(tool.getByTestId("alg-set-badge")).toHaveText("OH PLL");
  await expect(back).toHaveText("One Handed");
  await expect(tool.getByTestId("alg-selected-count")).toHaveText("21 OF 21 CASES");
  await expect(tool.getByRole("button", { name: "T perm" })).not.toContainText("(1)");
  await openSet("3x3", "PLL");
  await expect(tool.getByTestId("alg-selected-count")).toHaveText("1 OF 21 CASES");

  // Algs: type an own algorithm; it is checked, saved (synced settings) and shown after the next attempt.
  await tool.getByRole("button", { name: "Algs", exact: true }).click();
  await tool.getByLabel("Search cases or moves").fill("F R2");
  await tool.getByTestId("alg-row").filter({ hasText: "T perm" }).click();
  const sheet = page.getByTestId("alg-sheet");
  await expect(sheet.getByText("Most used")).toBeVisible();
  await sheet.getByRole("button", { name: "Your own" }).click();
  await sheet.getByLabel("Your algorithm").fill("R U R'");
  await expect(sheet.getByTestId("alg-check")).toHaveText(/Doesn't solve this case/);
  await expect(sheet.getByRole("button", { name: "Save" })).toBeDisabled();
  await sheet.getByLabel("Your algorithm").fill("U2 y2 L' U' L U L F' L2 U L U L' U' L F");
  await expect(sheet.getByTestId("alg-check")).toHaveText(/Solves this case/);
  await sheet.getByRole("button", { name: "Save" }).click();
  await tool.getByLabel("Search cases or moves").fill("");
  await tool.getByRole("button", { name: "Edited 1" }).click();
  await expect(tool.getByTestId("alg-row")).toHaveCount(1);
  await expect(tool.getByTestId("alg-row")).toContainText("EDITED");
  await tool.getByRole("button", { name: "Train", exact: true }).click();
  await start.click();
  await expect(tool.getByTestId("alg-scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await solveOnce();
  await expect(tool.getByTestId("alg-reveal-alg")).toHaveText("U2 y2 L' U' L U L F' L2 U L U L' U' L F");
  await expect(reveal).toContainText("YOUR ALG");
  await expect(reveal.getByTestId("alg-setup")).toHaveText("Setup F' L' U L U' L' U' L2 F L' U' L' U L y2 U2");
  await tool.getByRole("button", { name: /Cases/ }).click();

  // One Handed has its own algorithms: the default there, and a choice there leaves 3x3 alone.
  await openSet("One Handed", "PLL");
  await tool.getByRole("button", { name: "Algs", exact: true }).click();
  await expect(tool.getByRole("button", { name: "Edited 0" })).toBeVisible();
  const ohRow = tool.getByTestId("alg-row").filter({ hasText: "T perm" });
  await expect(ohRow).toContainText("R U R' U' R' F R2 U' R' U' R U R' F'");
  await ohRow.click();
  await expect(sheet).toContainText("OH PLL");
  await sheet.getByRole("button", { name: "Your own" }).click();
  await sheet.getByLabel("Your algorithm").fill("U2 R U R' U' R' F R2 U' R' U' R U R' F' U2");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(tool.getByRole("button", { name: "Edited 1" })).toBeVisible();
  await openSet("3x3", "PLL");
  await tool.getByRole("button", { name: "Algs", exact: true }).click();
  await expect(tool.getByTestId("alg-row").filter({ hasText: "T perm" })).toContainText("U2 y2 L' U' L U L F' L2 U L U L' U' L F");
  await tool.getByRole("button", { name: "Train", exact: true }).click();

  // New puzzles: Skewb (random-state scramble of the case), FTO and 5x5 (the case's set-up).
  await openSet("Skewb", "NS");
  await expect(tool.getByTestId("alg-selected-count")).toHaveText(/ OF 131 CASES$/);
  await start.click();
  await expect(tool.getByTestId("alg-scramble")).toHaveText(/^[RULB]/, { timeout: 30_000 });
  await tool.getByRole("button", { name: /Cases/ }).click();
  await openSet("FTO", "TCP");
  await start.click();
  await expect(tool.getByTestId("alg-scramble")).toHaveText(/^(U|R|L|B|F|D|BR|BL)/);
  await tool.getByRole("button", { name: /Cases/ }).click();
  // Square-1 EO, CP and EP: the algorithm shown backwards, there at once.
  await openSet("Square-1", "EO");
  await expect(tool.getByTestId("alg-selected-count")).toHaveText("7 OF 7 CASES");
  await tool.getByRole("button", { name: "None", exact: true }).click();
  await tool.getByRole("button", { name: "I-I", exact: true }).click();
  await start.click();
  await expect(tool.getByTestId("alg-scramble")).toHaveText(/^(\(-?\d, -?\d\) )?\/ \(-?\d, -?\d\) \/( \(-?\d, -?\d\))?$/);
  await solveOnce();
  await expect(tool.getByTestId("alg-reveal-alg")).toHaveText("1,0 / -1,-1 / 0,1");
  await expect(reveal.getByTestId("alg-setup")).toHaveText("Setup 0,-1/1,1/-1,0");
  await expect(reveal.getByTestId("alg-turns")).toHaveCount(0);
  await tool.getByRole("button", { name: /Cases/ }).click();
  await openSet("Square-1", "CP");
  await expect(tool.getByTestId("alg-selected-count")).toHaveText("8 OF 8 CASES");
  await openSet("Square-1", "EP");
  await expect(tool.getByTestId("alg-selected-count")).toHaveText("49 OF 49 CASES");
  // Square-1 PBL: 967 cases folded by top case; the short ones are chosen at the start.
  await openSet("Square-1", "PBL");
  await expect(tool.getByTestId("alg-selected-count")).toHaveText("63 OF 967 CASES");
  await expect(tool.getByTestId("alg-section")).toHaveCount(44);
  await expect(tool.getByTestId("alg-case")).toHaveCount(0);
  await tool.getByRole("button", { name: "None", exact: true }).click();
  await tool.getByRole("button", { name: "Top Ga", exact: true }).click();
  await expect(tool.getByTestId("alg-case")).toHaveCount(22);
  await tool.getByRole("button", { name: "Select Top Ga", exact: true }).click();
  await expect(tool.getByTestId("alg-selected-count")).toHaveText("22 OF 967 CASES");
  await tool.getByRole("button", { name: "Deselect Top Ga", exact: true }).click();
  await tool.getByRole("button", { name: "Ga/Gb", exact: true }).click();
  await start.click();
  await expect(tool.getByTestId("alg-scramble")).toHaveText(/^(\(-?\d, -?\d\) )?\/( \(-?\d, -?\d\) \/){5}( \(-?\d, -?\d\))?$/);
  await solveOnce();
  await expect(tool.getByTestId("alg-reveal-name")).toHaveText("Ga/Gb");
  await expect(tool.getByTestId("alg-reveal-alg")).toHaveText("10 e' u E' F e' -10");
  await expect(reveal.getByTestId("alg-turns")).toHaveText("Turns 1,0/-3,-3/2,-1/-3,3/4,1/-3,-3/-1,0");
  await tool.getByRole("button", { name: /Cases/ }).click();
  await tool.getByRole("button", { name: "Algs", exact: true }).click();
  await tool.getByLabel("Search cases or moves").fill("ga/gb");
  await tool.getByTestId("alg-row").click();
  await sheet.getByRole("button", { name: "Your own" }).click();
  await sheet.getByLabel("Your algorithm").fill("1,0/-3,-3/2,-1/-3,3/4,1/-3,-3/");
  await expect(sheet.getByTestId("alg-check")).toHaveText(/Solves this case/);
  await page.keyboard.press("Escape");
  await openSet("5x5", "L2E");
  await tool.getByRole("button", { name: "Algs", exact: true }).click();
  await expect(tool.getByTestId("alg-row")).toHaveCount(13);
  await expect(tool.getByTestId("alg-setup")).toHaveCount(13);
});

test("alg trainer: each case once, redo later, summary, continue; swipe left deletes the last attempt", async ({ page }) => {
  await page.getByRole("button", { name: /^Alg Trainer/ }).click();
  const tool = page.getByTestId("alg-trainer");
  await tool.getByRole("button", { name: "3x3", exact: true }).click();
  await tool.getByRole("button", { name: "PLL", exact: true }).click();
  await tool.getByRole("button", { name: "None" }).click();
  await tool.getByRole("button", { name: "T perm" }).click();
  await tool.getByRole("button", { name: "Y perm" }).click();
  const scramble = tool.getByTestId("alg-scramble");
  const timer = tool.getByTestId("alg-timer");
  const surface = (sType: "pointerdown" | "pointermove" | "pointerup", nX = 200, nY = 500) =>
    page.evaluate(
      ([sType, nX, nY]) => {
        const el = document.querySelector("[data-testid=alg-surface]");
        if (!el) throw new Error("alg trainer surface missing");
        el.dispatchEvent(new PointerEvent(sType as string, { pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, clientX: nX as number, clientY: nY as number, bubbles: true, cancelable: true }));
      },
      [sType, nX, nY] as const,
    );
  const solveOnce = async () => {
    await expect(scramble).not.toHaveText(/Generating/, { timeout: 20_000 });
    await surface("pointerdown");
    await expect(timer).toHaveAttribute("data-phase", "ready");
    await surface("pointerup");
    await expect(timer).toHaveAttribute("data-phase", "running");
    await page.waitForTimeout(100);
    await surface("pointerdown");
    await surface("pointerup");
    await expect(timer).toHaveAttribute("data-phase", "result");
  };

  const swipeDelete = async () => {
    await surface("pointerdown", 300, 500);
    await surface("pointermove", 250, 500);
    await surface("pointerup", 150, 500);
    // A swipe never starts the timer.
    await expect(timer).not.toHaveAttribute("data-phase", /running|ready|holding/);
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };

  // Outside a round: swipe left asks, then deletes the last attempt's time; the one before shows (as on the timer).
  await tool.getByRole("button", { name: /^Start/ }).click();
  await solveOnce();
  const sFirst = (await tool.getByTestId("alg-reveal-name").textContent()) ?? "";
  const sFirstTime = (await tool.getByTestId("alg-reveal-time").textContent()) ?? "";
  await solveOnce();
  await expect(tool.getByTestId("alg-reveal-name")).not.toHaveText(sFirst);
  await swipeDelete();
  await expect(tool.getByTestId("alg-redone")).toHaveText(/perm [\d.]+ deleted$/);
  await expect(tool.getByTestId("alg-reveal-name")).toHaveText(sFirst);
  await expect(tool.getByTestId("alg-reveal-time")).toHaveText(sFirstTime);
  // Also after leaving the training and coming back.
  await tool.getByRole("button", { name: /Cases/ }).click();
  await tool.getByRole("button", { name: /^Start/ }).click();
  await expect(tool.getByTestId("alg-reveal-name")).toHaveText(sFirst);
  await swipeDelete();
  await expect(tool.getByTestId("alg-reveal")).toHaveCount(0);
  await tool.getByRole("button", { name: /Cases/ }).click();
  await expect(tool.getByRole("button", { name: sFirst })).not.toContainText("(1)");

  // Each case once: progress, "Redo later" puts the case back, then the summary.
  await tool.getByRole("switch", { name: "Each case once" }).check();
  await expect(tool.getByRole("switch", { name: "Slower cases more often" })).toBeDisabled();
  await tool.getByRole("button", { name: /^Start/ }).click();
  const progress = tool.getByTestId("alg-progress");
  await expect(progress).toHaveText("1 / 2");
  await solveOnce();
  await expect(progress).toHaveText("2 / 2");
  await tool.getByRole("button", { name: "Redo later" }).click();
  await expect(tool.getByTestId("alg-redone")).toHaveText(/deleted, comes again later$/);
  await expect(progress).toHaveText("1 / 2");
  await solveOnce();
  // Leave mid-round: the round is kept.
  await tool.getByRole("button", { name: /Cases/ }).click();
  const goOn = tool.getByRole("button", { name: /^Continue/ });
  await expect(goOn).toHaveText(/2 \/ 2$/);
  // The round follows the chosen cases (user request): a new one joins, one taken out is gone.
  await tool.getByRole("button", { name: "H perm" }).click();
  await expect(goOn).toHaveText(/2 \/ 3$/);
  await tool.getByRole("button", { name: "H perm" }).click();
  await expect(goOn).toHaveText(/2 \/ 2$/);
  await tool.getByRole("button", { name: /^Continue/ }).click();
  await expect(progress).toHaveText("2 / 2");
  await solveOnce();
  const summary = tool.getByTestId("alg-summary");
  await expect(summary).toBeVisible();
  await expect(summary.getByTestId("alg-summary-row")).toHaveCount(2);
  await summary.getByRole("button", { name: "Again" }).click();
  await expect(summary).toHaveCount(0);
  await expect(progress).toHaveText("1 / 2");
});
