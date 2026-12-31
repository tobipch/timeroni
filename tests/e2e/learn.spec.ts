import { expect, test, type Page } from "@playwright/test";
import { consoleProblems, expectPhase, openTimer, pointer } from "./helpers";

// Learn mode of the Alg Trainer and old scrambles on the timer (user requests 2026-12-23).

const S_OLD = "R U F2 D L2 B U2 R' F D2 L B2 U R2 F' D B U' L2 F2";
const N_DAY = 86_400_000;

async function openLearn(page: Page, bOnTools = false) {
  if (!bOnTools) await page.goto("/tools");
  await page.getByRole("button", { name: /^Alg Trainer/ }).click();
  await page.getByRole("button", { name: "3x3", exact: true }).click();
  await page.getByRole("button", { name: /^PLL/ }).click();
  await page.getByRole("button", { name: "Learn", exact: true }).click();
  await expect(page.getByTestId("learn-home")).toBeVisible();
}

test("Learn: new cases are shown, asked again and planned; the progress stays", async ({ page }) => {
  await openTimer(page);
  await openLearn(page);
  await expect(page.getByTestId("learn-count")).toContainText("0 of 21");
  await page.getByTestId("learn-case").nth(3).click();
  await page.getByTestId("learn-sheet").getByRole("button", { name: "I know it already" }).click();
  await expect(page.getByTestId("learn-count")).toContainText("1 of 21");

  await page.getByTestId("learn-start").click();
  await expect(page.getByTestId("learn-new")).toContainText("Aa perm");
  await page.getByRole("button", { name: "Ask me later today" }).click();
  await expect(page.getByTestId("learn-new")).toContainText("Ab perm");
  await page.getByRole("button", { name: "Ask me later today" }).click();

  // Forgotten comes again in the same round, the others tomorrow.
  const answer = async (name: RegExp) => {
    await expect(page.getByTestId("learn-ask")).toBeVisible();
    await page.getByRole("button", { name: "Show algorithm" }).click();
    await expect(page.getByTestId("learn-answer")).toBeVisible();
    // The answers wait a moment, so that a stop tap does not pick one.
    await page.waitForTimeout(450);
    await page.getByRole("button", { name }).click();
  };
  await answer(/^Forgot/);
  await answer(/^Knew it/);
  await answer(/^Slow/);
  await expect(page.getByTestId("learn-end")).toContainText("tomorrow");
  await page.getByRole("button", { name: "Back to the cases" }).click();
  await expect(page.getByTestId("learn-done")).toContainText("Next cases tomorrow");

  // Three days later both are due: the Tools tile and the set say so.
  await page.clock.setFixedTime(Date.now() + 3 * N_DAY);
  await page.goto("/tools");
  await expect(page.getByRole("button", { name: /^Alg Trainer/ })).toContainText("2 cases to repeat today");
  // Not a second page load right after the first: WebKit reports the account request it aborts.
  await openLearn(page, true);
  await expect(page.getByTestId("learn-start")).toContainText("2");
  expect(consoleProblems(page)).toEqual([]);
});

test("Learn with the phone on its side: picture and algorithm are in view", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await openTimer(page);
  await openLearn(page);
  await page.getByTestId("learn-start").click();
  const picture = (sCard: string) => page.getByTestId(sCard).locator("svg[width='150']");
  await expect(picture("learn-new")).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("learn-new").getByText("x R' U R' D2 R U' R' D2 R2 x'", { exact: true })).toBeInViewport({ ratio: 1 });
  for (let n = 0; n < 2; n++) await page.getByRole("button", { name: "Ask me later today" }).click();
  await expect(picture("learn-ask")).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Show algorithm" }).click();
  await expect(picture("learn-answer")).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("learn-answer").getByText("x R' U R' D2 R U' R' D2 R2 x'", { exact: true })).toBeInViewport({ ratio: 1 });
});

/** One solve from months ago on a full scramble. */
async function seedOld(page: Page, nTimeMs: number) {
  await page.evaluate(
    async ([nMs, sScramble, nAt]) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("timeroni");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const sessions = await new Promise<{ id: string }[]>((resolve) => {
        const request = db.transaction("sessions").objectStore("sessions").getAll();
        request.onsuccess = () => resolve(request.result as { id: string }[]);
      });
      const tx = db.transaction("solves", "readwrite");
      tx.objectStore("solves").put({ id: crypto.randomUUID(), sessionId: sessions[0]?.id ?? "", timeMs: nMs, penalty: "none", scramble: sScramble, event: "333", createdAt: nAt, updatedAt: nAt, deleted: false });
      await new Promise<void>((resolve) => {
        tx.oncomplete = () => resolve();
      });
      db.close();
    },
    [nTimeMs, S_OLD, Date.now() - 165 * N_DAY] as const,
  );
  await page.reload();
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating|^$/, { timeout: 20_000 });
}

async function solve(page: Page) {
  await pointer(page, "pointerdown");
  await expectPhase(page, "ready");
  await pointer(page, "pointerup");
  await expectPhase(page, "running");
  await page.waitForTimeout(150);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
}

for (const bFaster of [true, false]) {
  test(`an old scramble comes back; ${bFaster ? "a better time is celebrated" : "a slower time gets a quiet line"}`, async ({ page }) => {
    await openTimer(page);
    await seedOld(page, bFaster ? 60_000 : 20);
    // The dice say yes for the next scramble only.
    await page.evaluate(() => {
      const random = Math.random;
      Math.random = () => 0;
      Object.assign(window, { restoreRandom: () => (Math.random = random) });
    });
    await solve(page);
    await page.evaluate(() => (window as unknown as { restoreRandom: () => void }).restoreRandom());
    await expect(page.getByTestId("scramble")).toHaveText(S_OLD);
    await expect(page.getByTestId("old-scramble-card")).toBeHidden();

    await solve(page);
    if (bFaster) {
      const card = page.getByTestId("old-scramble-card");
      await expect(card).toContainText("Congrats, you improved!");
      await expect(card).toContainText("s faster");
      await expect(card).toBeInViewport({ ratio: 1 });
      await card.click();
      await expect(card).toBeHidden();
    } else {
      await expect(page.getByTestId("old-scramble-line")).toContainText("You've had this scramble before");
      await expect(page.getByTestId("old-scramble-card")).toBeHidden();
    }
    await expect(page.getByTestId("scramble")).not.toHaveText(S_OLD);
    expect(consoleProblems(page)).toEqual([]);
  });
}
