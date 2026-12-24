import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, openTimer } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openTimer(page);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

/** A press or release on one player's half (synthetic touch, own pointer id per player). */
async function touch(page: Page, nPlayer: 0 | 1, type: "pointerdown" | "pointerup"): Promise<void> {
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
async function start(page: Page, nPlayer: 0 | 1): Promise<void> {
  await touch(page, nPlayer, "pointerdown");
  await expect(page.getByTestId(`versus-half-${nPlayer}`)).toHaveAttribute("data-phase", "ready");
  await touch(page, nPlayer, "pointerup");
  await expect(page.getByTestId(`versus-half-${nPlayer}`)).toHaveAttribute("data-phase", "running");
}

async function stop(page: Page, nPlayer: 0 | 1): Promise<void> {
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
  await expect(page.getByRole("button", { name: /^Versus/ })).toContainText("Two on one device");
  await page.getByRole("button", { name: /^Versus/ }).click();
  await expect(page.getByRole("list", { name: "Versus sessions" })).toContainText("Ann vs Bob");
  await expect(page.getByRole("list", { name: "Versus sessions" })).toContainText("0 : 2");
});
