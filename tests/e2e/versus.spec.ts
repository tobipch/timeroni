import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, openTimer } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openTimer(page);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

/** A press or release on one player's half (synthetic touch, own pointer id per player). */
async function touch(page: Page, nPlayer: number, type: "pointerdown" | "pointerup"): Promise<void> {
  await page.evaluate(
    ({ nPlayer, type }) => {
      const el = document.querySelector(`[data-testid=versus-surface-${nPlayer}]`);
      if (!el) throw new Error("versus surface missing");
      el.dispatchEvent(new PointerEvent(type, { pointerId: 40 + nPlayer, pointerType: "touch", isPrimary: true, button: 0, bubbles: true, cancelable: true }));
    },
    { nPlayer, type },
  );
}

/** Hold (past the 0.5 s hold time) and release: the half's timer runs. */
async function start(page: Page, nPlayer: number): Promise<void> {
  await touch(page, nPlayer, "pointerdown");
  await expect(page.getByTestId(`versus-half-${nPlayer}`)).toHaveAttribute("data-phase", "ready");
  await touch(page, nPlayer, "pointerup");
  await expect(page.getByTestId(`versus-half-${nPlayer}`)).toHaveAttribute("data-phase", "running");
}

async function stop(page: Page, nPlayer: number): Promise<void> {
  await touch(page, nPlayer, "pointerdown");
  await touch(page, nPlayer, "pointerup");
  await expect(page.getByTestId(`versus-half-${nPlayer}`)).toHaveAttribute("data-phase", "result");
}

test("versus: two players, same scramble, score, celebration, session to 2 points", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/tools");
  await page.getByRole("button", { name: /^Versus/ }).click();
  await page.getByRole("button", { name: "+ New Versus Session" }).click();
  const form = page.getByRole("dialog", { name: "New Versus Session" });
  // Fields under 16 px make iOS zoom in (and stay zoomed after the form closes).
  const aSizes = await form.locator("input, select").evaluateAll((a) => a.map((el) => parseFloat(getComputedStyle(el).fontSize)));
  for (const n of aSizes) expect(n).toBeGreaterThanOrEqual(16);
  await form.getByLabel("Player 1 (top)").fill("Ann");
  await form.getByLabel("Player 2 (bottom)").fill("Bob");
  await form.getByLabel("Play to (points, optional)").fill("2");
  await form.getByRole("button", { name: "Create" }).click();

  const game = page.getByTestId("versus-game");
  await expect(game).toBeVisible();
  // Both halves show the same scramble once it is there.
  await expect(page.getByTestId("versus-scramble-0")).not.toHaveText(/Generating/, { timeout: 20_000 });
  const sScramble = await page.getByTestId("versus-scramble-1").textContent();
  await expect(page.getByTestId("versus-scramble-0")).toHaveText(sScramble ?? "");
  await expect(page.getByTestId("versus-score")).toHaveText("0:0");

  // Round 1: Bob (bottom) is faster. Ann finishing first waits for Bob.
  await start(page, 0);
  await start(page, 1);
  await page.waitForTimeout(200);
  await stop(page, 1);
  await expect(page.getByTestId("versus-half-1")).toContainText("Waiting for Ann...");
  await page.waitForTimeout(300);
  await stop(page, 0);
  await expect(page.getByTestId("versus-banner-1")).toContainText("BOB WINS");
  await expect(page.getByTestId("versus-half-0")).toHaveAttribute("data-outcome", "lose");
  await expect(page.getByTestId("versus-score")).toHaveText(/^0:1/);

  // The next round (new scramble) only after the celebration.
  await expect(page.getByTestId("versus-round")).toHaveText("Round 2", { timeout: 10_000 });
  await expect(page.getByTestId("versus-scramble-0")).not.toHaveText(sScramble ?? "");
  await expect(page.getByTestId("versus-half-1")).not.toHaveAttribute("data-outcome", /./);
  // Stats per player: one result each, so no AO5 yet but a mean.
  await expect(page.getByTestId("versus-stats-1")).toContainText(/MEAN \d/);

  // Leaving the game: the Tools tile shows its score and opens the game again with one tap.
  await page.getByRole("button", { name: "Close versus" }).click();
  await page.getByTestId("versus-tool").getByRole("button", { name: "Close" }).click();
  const tile = page.getByRole("button", { name: /^Versus/ });
  await expect(tile).toContainText("Ann 0 : 1 Bob");
  await tile.click();
  await expect(page.getByTestId("versus-score")).toHaveText(/^0:1/);

  // Ann corrects her round 1 result to DNF: still Bob's point; then round 2, Bob wins again: session over.
  await page.getByRole("group", { name: "Ann: penalty" }).getByRole("button", { name: "DNF" }).click();
  await expect(page.getByTestId("versus-time-0")).toHaveText("DNF");
  await expect(page.getByTestId("versus-score")).toHaveText(/^0:1/);
  // Ann starts first, so Bob's time (started later, stopped first) is the shorter one.
  await start(page, 0);
  await start(page, 1);
  await page.waitForTimeout(200);
  await stop(page, 1);
  await page.waitForTimeout(300);
  await stop(page, 0);
  await expect(page.getByTestId("versus-score")).toHaveText(/^0:2/);
  const win = page.getByTestId("versus-session-win");
  await expect(win).toContainText("BOB WINS THE SESSION", { timeout: 10_000 });
  // The deciding penalty can still be corrected: Bob's DNF gives Ann the round, and the game goes on.
  await win.getByRole("button", { name: "Correct a penalty" }).click();
  await page.getByRole("group", { name: "Bob: penalty" }).getByRole("button", { name: "DNF" }).click();
  await expect(page.getByTestId("versus-score")).toHaveText(/^1:1/);
  await expect(page.getByTestId("versus-round")).toHaveText("Round 3", { timeout: 10_000 });
  await page.getByRole("group", { name: "Bob: penalty" }).getByRole("button", { name: "OK" }).click();
  await win.getByRole("button", { name: "Back to the list" }).click();

  // The list keeps the session and its score across a reload (of the Tools list; /tools#versus reopens the tool).
  await page.goto("/tools");
  // A finished game is not offered on the tile.
  await expect(page.getByRole("button", { name: /^Versus/ })).toContainText("2 to 4 on one device");
  await page.getByRole("button", { name: /^Versus/ }).click();
  await expect(page.getByRole("list", { name: "Versus sessions" })).toContainText("Ann vs Bob");
  await expect(page.getByRole("list", { name: "Versus sessions" })).toContainText("0 : 2");
});

/** The numbers of a score as its reader sees them, left to right (turned: from the right of the screen). */
const readScore = (page: Page, sTestId: string) =>
  page.getByTestId(sTestId).evaluate((el) => {
    const bTurned = getComputedStyle(el).rotate === "180deg";
    const a = [...el.children].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map((e) => e.firstChild?.textContent);
    return `${(bTurned ? a.reverse() : a).join("")}${bTurned ? " turned" : ""}`;
  });

test("versus: each of two players reads the score their way round, own points first", async ({ page }) => {
  const aRounds = [0, 0, 1].map((nWinner, i) => ({ id: `r${i}`, scramble: "R U", createdAt: i, results: [0, 1].map((n) => ({ timeMs: n === nWinner ? 9000 : 10_000, penalty: "none" })) }));
  const session = { id: "s", name: "Ann vs Bob", players: ["Ann", "Bob"], event: "333", nTarget: null, rounds: aRounds, createdAt: 0, updatedAt: 0 };
  await page.evaluate((s) => localStorage.setItem("timeroni.versus.v1", s), JSON.stringify({ aSessions: [session], sActiveId: "s" }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tools#versus");
  await expect(page.getByTestId("versus-score")).toBeVisible();
  // Ann (top) leads 2 to 1.
  expect(await readScore(page, "versus-score-top")).toBe("2:1 turned");
  expect(await readScore(page, "versus-score")).toBe("1:2");
  // Side by side: one score, in the order of the seats.
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.getByTestId("versus-score-top")).toBeHidden();
  expect(await readScore(page, "versus-score")).toBe("2:1");
});

/** The part under this point of the screen, as [player, upside down?]. */
const partsAt = (page: Page, aPoints: readonly (readonly [number, number])[]) =>
  page.evaluate(
    (aPoints) =>
      aPoints.map(([nX, nY]) => {
        const el = document.elementFromPoint(nX * innerWidth, nY * innerHeight)?.closest<HTMLElement>(".versus-half");
        return el ? `${el.dataset.seat}${getComputedStyle(el).rotate === "180deg" ? " turned" : ""}` : "none";
      }),
    aPoints,
  );

test("versus with three and four players: seats, one point for the fastest, a tie among some, final ranking", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/tools");
  await page.getByRole("button", { name: /^Versus/ }).click();
  await page.getByRole("button", { name: "+ New Versus Session" }).click();
  const form = page.getByRole("dialog", { name: "New Versus Session" });
  const players = form.getByRole("group", { name: "Players" });
  await players.getByRole("button", { name: "4" }).click();
  for (const [sLabel, sName] of [["Player 1 (top left)", "Ann"], ["Player 2 (top right)", "Bob"], ["Player 3 (bottom left)", "Cem"], ["Player 4 (bottom right)", "Dana"]] as const) await form.getByLabel(sLabel).fill(sName);
  // Fewer players and back: the names stay.
  await players.getByRole("button", { name: "3" }).click();
  await expect(form.getByLabel("Player 3 (bottom right)")).toHaveValue("Cem");
  await expect(form.getByLabel(/^Player 4/)).toHaveCount(0);
  await players.getByRole("button", { name: "4" }).click();
  await expect(form.getByLabel("Player 4 (bottom right)")).toHaveValue("Dana");
  await form.getByLabel("Play to (points, optional)").fill("1");
  await form.getByRole("button", { name: "Create" }).click();
  await expect(page.getByTestId("versus-scramble-bottom")).not.toHaveText(/Generating/, { timeout: 20_000 });

  // One scramble per side, and a touch on it still reaches the timer behind it.
  await expect(page.getByTestId("versus-scramble-top")).toHaveText((await page.getByTestId("versus-scramble-bottom").textContent()) ?? "");
  await expect(page.locator(".versus-strip, .versus-own-scramble")).toHaveCount(2);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await partsAt(page, [[0.25, 0.2], [0.75, 0.2], [0.25, 0.8], [0.75, 0.8], [0.25, 0.58], [0.75, 0.58]])).toEqual(["0 turned", "1 turned", "2", "3", "2", "3"]);
  await page.setViewportSize({ width: 844, height: 390 });
  expect(await partsAt(page, [[0.25, 0.1], [0.75, 0.1], [0.25, 0.9], [0.75, 0.9]])).toEqual(["0 turned", "1 turned", "2", "3"]);

  // All four at once. While somebody solves, the large scramble stays shut (it would cover the timers).
  await page.setViewportSize({ width: 390, height: 844 });
  for (const n of [0, 1, 2, 3]) await start(page, n);
  // The running time stays within its player's part.
  for (const n of [0, 1, 2, 3]) {
    const nSpare = await page.getByTestId(`versus-half-${n}`).evaluate((el, n) => el.getBoundingClientRect().width - (el.querySelector(`[data-testid=versus-time-${n}]`)?.getBoundingClientRect().width ?? 999), n);
    expect(nSpare).toBeGreaterThanOrEqual(8);
  }
  const large = page.getByRole("button", { name: "Show the scramble large" });
  await large.click();
  await expect(page.getByTestId("versus-scramble-large")).toBeHidden();
  await page.waitForTimeout(200);
  await stop(page, 3);
  await expect(page.getByTestId("versus-half-3")).toContainText("Waiting for 3 players...");
  await stop(page, 1);
  await stop(page, 2);
  await expect(page.getByTestId("versus-half-3")).toContainText("Waiting for Ann...");
  await expect(page.getByTestId("versus-score")).toHaveText("Ann0Bob0Cem0Dana0");
  await page.waitForTimeout(200);
  await stop(page, 0);
  // Dana started last and stopped first.
  await expect(page.getByTestId("versus-banner-3")).toContainText("DANA WINS");
  for (const n of [0, 1, 2]) {
    await expect(page.getByTestId(`versus-half-${n}`)).toHaveAttribute("data-outcome", "lose");
    await expect(page.getByTestId(`versus-diff-${n}`)).toHaveText(/^\+\d/);
  }
  const win = page.getByTestId("versus-session-win");
  await expect(win).toContainText("DANA WINS THE SESSION", { timeout: 10_000 });
  await expect(win.getByRole("list", { name: "Final score" }).getByRole("listitem").first()).toHaveText("Dana1");
  // Everybody a DNF: a point for all four, a draw.
  await win.getByRole("button", { name: "Correct a penalty" }).click();
  for (const sName of ["Ann", "Bob", "Cem", "Dana"]) await page.getByRole("group", { name: `${sName}: penalty` }).getByRole("button", { name: "DNF" }).click();
  await expect(page.getByTestId("versus-score")).toHaveText("Ann1Bob1Cem1Dana1");
  await expect(page.getByTestId("versus-name-0")).toHaveText("Ann1");
  await page.getByRole("button", { name: "Close versus" }).click();
  await expect(page.getByRole("list", { name: "Versus sessions" })).toContainText("1 : 1 : 1 : 1");

  // Three: one opposite two; side by side in landscape. At rest the scramble opens large.
  await page.getByRole("button", { name: "+ New Versus Session" }).click();
  await players.getByRole("button", { name: "3" }).click();
  await form.getByRole("button", { name: "Create" }).click();
  await expect(page.getByTestId("versus-scramble-bottom")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await page.setViewportSize({ width: 844, height: 390 });
  expect(await partsAt(page, [[0.17, 0.6], [0.5, 0.6], [0.83, 0.6]])).toEqual(["0", "1", "2"]);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await partsAt(page, [[0.5, 0.2], [0.25, 0.8], [0.75, 0.8]])).toEqual(["0 turned", "1", "2"]);
  await large.click();
  await expect(page.getByTestId("versus-scramble-large")).toHaveText((await page.getByTestId("versus-scramble-0").textContent()) ?? "");
});
