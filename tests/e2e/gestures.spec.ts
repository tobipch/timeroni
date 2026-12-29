import { expect, test } from "@playwright/test";
import { consoleProblems, expectPhase, openTimer, pointer, startSolve, swipe } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openTimer(page);
});

test.afterEach(async ({ page }) => {
  expect(consoleProblems(page)).toEqual([]);
});

async function solve(page: import("@playwright/test").Page) {
  await startSolve(page);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  await expect(page.getByTestId("solve-count")).not.toHaveText("Solves: 0");
  // These solves take milliseconds: right after the start cubing.js may still load (a prepared scramble is shown
  // without it), and the timer does not start before the next scramble is there.
  await expect(page.getByTestId("timer-root")).not.toHaveAttribute("data-loading", { timeout: 20_000 });
}

test("swipe right: new scramble, never starts the timer", async ({ page }) => {
  const sBefore = await page.getByTestId("scramble").textContent();
  await swipe(page, "right");
  await expect(page.getByTestId("scramble")).not.toHaveText(sBefore ?? "");
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await page.waitForTimeout(400);
  await expectPhase(page, "idle");
  await expect(page.getByTestId("time")).toHaveText("0.000");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("swipe left: asks, then deletes the shown solve (kept in the trash)", async ({ page }) => {
  await solve(page);
  const sTime = await page.getByTestId("time").textContent();
  const dialog = page.getByRole("dialog", { name: "Delete solve?" });

  await swipe(page, "left");
  await expect(dialog).toContainText("Are you sure you want to delete this solve?");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await expect(page.getByTestId("time")).toHaveText(sTime ?? "");

  await swipe(page, "left");
  await dialog.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
  await expect(page.getByTestId("time")).toHaveText("0.000");
  // Nothing shown any more: another swipe asks nothing.
  await swipe(page, "left");
  await expect(dialog).toBeHidden();
  await page.getByRole("link", { name: "Times" }).click();
  await page.getByRole("button", { name: "Sort and filter" }).click();
  await expect(page.getByRole("button", { name: "Trash (1)" })).toBeVisible();
});

test("after a delete the solve before is shown as it ended (+2, DNF)", async ({ page }) => {
  const bar = page.getByTestId("post-solve");
  const dialog = page.getByRole("dialog", { name: "Delete solve?" });
  const time = page.getByTestId("time");
  const solveWith = async (sPenalty: "+2" | "DNF" | null, nCount: number) => {
    await startSolve(page);
    await pointer(page, "pointerdown");
    await pointer(page, "pointerup");
    await expectPhase(page, "result");
    await expect(page.getByTestId("solve-count")).toHaveText(`Solves: ${nCount}`);
    if (!sPenalty) return;
    await swipe(page, "down");
    await bar.getByRole("button", { name: sPenalty }).click();
    await swipe(page, "up");
    await expect(bar).toHaveCount(0);
  };
  const deleteShown = async () => {
    await swipe(page, "left");
    await dialog.getByRole("button", { name: "Delete" }).click();
    await expect(dialog).toBeHidden();
  };

  await solveWith("+2", 1);
  // The penalty is shown once it is saved: wait for it before reading the text.
  await expect(time).toHaveText(/\+$/);
  const sPlusTwo = await time.textContent();
  await solveWith("DNF", 2);
  await expect(time).toHaveText("DNF");
  await solveWith(null, 3);

  await deleteShown();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 2");
  await expect(time).toHaveText("DNF");
  await deleteShown();
  await expect(time).toHaveText(sPlusTwo ?? "");
  // The shown solve is the real one: a penalty now changes it.
  await swipe(page, "down");
  await bar.getByRole("button", { name: "OK" }).click();
  await expect(time).toHaveText(/^[0-9.:]+$/);
  await swipe(page, "up");
  await deleteShown();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
  await expect(time).toHaveText("0.000");
});

test("swipe left right after Cancel opens the dialog again (stale close event)", async ({ page }) => {
  await solve(page);
  const dialog = page.getByRole("dialog", { name: "Delete solve?" });
  await swipe(page, "left");
  await expect(dialog).toBeVisible();
  // Cancel and swipe again within one task, before the queued "close" event is dispatched.
  await page.evaluate(async () => {
    const elCancel = [...document.querySelectorAll("dialog button")].find((el) => el.textContent === "Cancel");
    const elSurface = document.querySelector("[data-testid=timer-surface]");
    if (!(elCancel instanceof HTMLElement) || !elSurface) throw new Error("Cancel or surface missing");
    elCancel.click();
    // Let React commit and close the dialog (microtasks), but not the queued "close" event (a task).
    for (let i = 0; i < 10; i++) await Promise.resolve();
    const fire = (type: string, nX: number) =>
      elSurface.dispatchEvent(
        new PointerEvent(type, { pointerId: 8, pointerType: "touch", isPrimary: true, bubbles: true, cancelable: true, clientX: nX, clientY: 400 }),
      );
    fire("pointerdown", 200);
    for (const nX of [185, 165, 140, 110]) fire("pointermove", nX);
    fire("pointerup", 110);
  });
  await page.waitForTimeout(300);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
});

test("swipe down shows the penalty bar, swipe up and a tap hide it", async ({ page }) => {
  await solve(page);
  const bar = page.getByTestId("post-solve");
  await expect(bar).toHaveCount(0);
  await swipe(page, "down");
  await expect(bar).toBeVisible();
  await swipe(page, "up");
  await expect(bar).toHaveCount(0);
  await swipe(page, "down");
  await pointer(page, "pointerdown");
  await expect(bar).toHaveCount(0);
  await pointer(page, "pointerup");
});

test("the last solve stays shown after a reload and can be swiped away", async ({ page }) => {
  await solve(page);
  const sTime = await page.getByTestId("time").textContent();
  await page.reload();
  await expect(page.getByTestId("time")).toHaveText(sTime ?? "");
  await swipe(page, "left");
  await page.getByRole("dialog", { name: "Delete solve?" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("keyboard shortcuts: + new scramble, 2 = +2, Backspace deletes without asking", async ({ page, isMobile }) => {
  test.skip(isMobile, "keyboard shortcuts are a desktop feature");
  await solve(page);
  const sScramble = await page.getByTestId("scramble").textContent();
  await page.keyboard.press("+");
  await expect(page.getByTestId("scramble")).not.toHaveText(sScramble ?? "");
  await page.keyboard.press("2");
  await expect(page.getByTestId("time")).toHaveText(/\+$/);
  await page.keyboard.press("1");
  await expect(page.getByTestId("time")).not.toHaveText(/\+$/);
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 0");
});

test("penalty right after the stop goes to the new solve, not the previous one", async ({ page }) => {
  await solve(page);
  const sFirst = await page.getByTestId("time").textContent();
  await startSolve(page);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  // Swipe down immediately (the save may still be in flight), then +2.
  await swipe(page, "down");
  await page.getByTestId("post-solve").getByRole("button", { name: "+2" }).click();
  await expect(page.getByTestId("time")).toHaveText(/\+$/);
  await page.getByRole("link", { name: "Times" }).click();
  const items = page.getByRole("list", { name: "Solves" }).getByRole("listitem");
  await expect(items.nth(0)).toContainText("+");
  await expect(items.nth(1)).toContainText(sFirst ?? "");
  await expect(items.nth(1)).not.toContainText("+");
});

test("two-finger tap toggles DNF on the shown solve, never starts the timer", async ({ page }) => {
  await solve(page);
  const sTime = await page.getByTestId("time").textContent();
  const twoFingerTap = (nHoldMs: number) =>
    page.evaluate(async (nHold) => {
      const el = document.querySelector("[data-testid=timer-surface]");
      if (!el) throw new Error("timer surface missing");
      const fire = (type: string, nId: number) =>
        el.dispatchEvent(new PointerEvent(type, { pointerId: nId, pointerType: "touch", isPrimary: nId === 11, button: 0, bubbles: true, cancelable: true, clientX: 150 + nId, clientY: 400 }));
      fire("pointerdown", 11);
      await new Promise((r) => setTimeout(r, 40));
      fire("pointerdown", 12);
      await new Promise((r) => setTimeout(r, nHold));
      fire("pointerup", 11);
      fire("pointerup", 12);
    }, nHoldMs);

  // Held too long (over 500 ms): nothing happens, and the aborted hold does not start the timer.
  await twoFingerTap(700);
  await page.waitForTimeout(300);
  await expect(page.getByTestId("timer-root")).not.toHaveAttribute("data-phase", /running|holding|ready|inspecting/);
  await expect(page.getByTestId("time")).toHaveText(sTime ?? "");

  await twoFingerTap(60);
  await expect(page.getByTestId("time")).toHaveText("DNF");
  await expect(page.getByTestId("dnf-time")).toHaveText(`(${sTime})`);
  await page.waitForTimeout(300);
  await expect(page.getByTestId("timer-root")).not.toHaveAttribute("data-phase", /running|holding|ready|inspecting/);
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");

  // The same gesture again makes the solve valid (toggle, user request).
  await twoFingerTap(60);
  await expect(page.getByTestId("time")).toHaveText(sTime ?? "");
  await expect(page.getByTestId("dnf-time")).toHaveCount(0);
});

for (const nHoldMs of [500, 100, 0]) {
  test(`a late second finger of a two-finger tap shows no hold flash (hold time ${nHoldMs} ms)`, async ({ page }) => {
    if (nHoldMs !== 500) {
      await page.evaluate((nHold) => {
        const sKey = "timeroni.settings.v1";
        localStorage.setItem(sKey, JSON.stringify({ ...JSON.parse(localStorage.getItem(sKey) ?? "{}"), nHoldMs: nHold }));
      }, nHoldMs);
      await openTimer(page);
    }
    await solve(page);
    await page.evaluate(async () => {
      const w = window as unknown as { aSeen: string[] };
      w.aSeen = [];
      const elRoot = document.querySelector("[data-testid=timer-root]");
      const el = document.querySelector("[data-testid=timer-surface]");
      if (!elRoot || !el) throw new Error("timer missing");
      new MutationObserver(() => {
        const sPhase = elRoot.getAttribute("data-phase") ?? "";
        const bShown = ["holding", "ready"].includes(sPhase) && !elRoot.hasAttribute("data-arming");
        if (bShown || document.documentElement.hasAttribute("data-solving")) w.aSeen.push(sPhase);
      }).observe(elRoot, { attributes: true });
      const fire = (type: string, nId: number) =>
        el.dispatchEvent(new PointerEvent(type, { pointerId: nId, pointerType: "touch", isPrimary: nId === 31, button: 0, bubbles: true, cancelable: true, clientX: 150 + nId, clientY: 400 }));
      fire("pointerdown", 31);
      // Within the two-finger gap (250 ms), after the hold time and just after the old 200 ms arming time. The last
      // part is a busy wait: a busy CI can fire a 205 ms timeout after more than 250 ms (no two-finger tap).
      const nDown = performance.now();
      await new Promise((r) => setTimeout(r, 130));
      while (performance.now() - nDown < 205);
      fire("pointerdown", 32);
      await new Promise((r) => setTimeout(r, 60));
      fire("pointerup", 31);
      fire("pointerup", 32);
    });
    await expect(page.getByTestId("time")).toHaveText("DNF");
    expect(await page.evaluate(() => (window as unknown as { aSeen: string[] }).aSeen)).toEqual([]);
  });
}

test("hold time 0: the press shows ready (green) at once, chrome and time stay until the arming ends", async ({ page }) => {
  await page.evaluate(() => {
    const sKey = "timeroni.settings.v1";
    localStorage.setItem(sKey, JSON.stringify({ ...JSON.parse(localStorage.getItem(sKey) ?? "{}"), nHoldMs: 0 }));
  });
  await openTimer(page);
  await solve(page);
  // The prepared scramble shows at once, so cubing.js may still be loading: the colour's frames come too late then.
  await expect.poll(() => page.evaluate(() => localStorage.getItem("timeroni.nextScrambles.v1") ?? ""), { timeout: 20_000 }).toContain("333");
  const sTime = await page.getByTestId("time").textContent();
  const aSeen = await page.evaluate(async () => {
    const el = document.querySelector("[data-testid=timer-surface]");
    const elRoot = document.querySelector("[data-testid=timer-root]");
    const elTime = document.querySelector("[data-testid=time]");
    const elScramble = document.querySelector("[data-testid=scramble]");
    if (!el || !elRoot || !elTime || !elScramble) throw new Error("timer missing");
    el.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 41, pointerType: "touch", isPrimary: true, button: 0, bubbles: true, cancelable: true, clientX: 150, clientY: 400 }));
    const read = () => [getComputedStyle(elTime).color, elTime.textContent ?? "", getComputedStyle(elScramble).visibility];
    // Green after the 100 ms colour transition (its frames come late on a busy machine), still inside the 250 ms arming.
    let aState = read();
    while (elRoot.hasAttribute("data-arming") && aState[0] !== "rgb(43, 199, 115)") {
      await new Promise((r) => setTimeout(r, 10));
      if (elRoot.hasAttribute("data-arming")) aState = read();
    }
    el.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 41, pointerType: "touch", isPrimary: true, bubbles: true }));
    return aState;
  });
  expect(aSeen).toEqual(["rgb(43, 199, 115)", sTime, "visible"]);
});

test("two-finger tap also works when the browser cancels both touches (iOS system gesture)", async ({ page }) => {
  await solve(page);
  await page.evaluate(async () => {
    const el = document.querySelector("[data-testid=timer-surface]");
    if (!el) throw new Error("timer surface missing");
    const fire = (type: string, nId: number) =>
      el.dispatchEvent(new PointerEvent(type, { pointerId: nId, pointerType: "touch", isPrimary: nId === 21, button: 0, bubbles: true, cancelable: true, clientX: 150, clientY: 400 }));
    fire("pointerdown", 21);
    fire("pointerdown", 22);
    await new Promise((r) => setTimeout(r, 50));
    fire("pointercancel", 21);
    fire("pointercancel", 22);
  });
  await expect(page.getByTestId("time")).toHaveText("DNF");
});

test("recent attempts strip: 12 slots, newest on the right, DNF in red", async ({ page }) => {
  const strip = page.getByTestId("recent-attempts");
  await expect(strip.locator("[data-slot]")).toHaveCount(12);
  await expect(strip.locator("[data-slot][data-penalty]")).toHaveCount(0);
  await solve(page);
  await expect(strip.locator("[data-slot]").last()).toHaveAttribute("data-penalty", "none");
  await swipe(page, "down");
  await page.getByTestId("post-solve").getByRole("button", { name: "DNF" }).click();
  await expect(strip.locator("[data-slot]").last()).toHaveAttribute("data-penalty", "dnf");
  // A tap opens the card: count, one bar per attempt, a tap on a bar shows its time, a tap on the card closes it.
  await page.getByRole("button", { name: /^Last 1 attempts: 0 successful/ }).click();
  const card = page.getByTestId("recent-attempts-card");
  await expect(card).toContainText("0/1");
  await card.getByRole("button", { name: "DNF" }).click();
  await expect(page.getByTestId("recent-attempt-time")).toHaveText(/^DNF \(\d+\.\d{3}\)$/);
  // Taps on the card never start the timer.
  await expect(page.getByTestId("timer-root")).not.toHaveAttribute("data-phase", /holding|ready|running|inspecting/);
  await card.click({ position: { x: 5, y: 5 } });
  await expect(card).toHaveCount(0);
});

test("a swipe down leaves the shown result on screen (no hold flash)", async ({ page }) => {
  await solve(page);
  const sTime = await page.getByTestId("time").textContent();
  // Watch the time text and the arming state during the swipe.
  await page.evaluate(() => {
    const w = window as unknown as { aSeen: string[] };
    w.aSeen = [];
    const elTime = document.querySelector("[data-testid=time]");
    if (!elTime) throw new Error("time missing");
    new MutationObserver(() => w.aSeen.push(elTime.textContent ?? "")).observe(elTime, { characterData: true, subtree: true, childList: true });
  });
  await swipe(page, "down");
  await expect(page.getByTestId("post-solve")).toBeVisible();
  const aSeen = await page.evaluate(() => (window as unknown as { aSeen: string[] }).aSeen);
  expect(aSeen.filter((s) => s !== sTime)).toEqual([]);
});

test("non-BLD: bars around the mean, faster below in green, slower above", async ({ page }) => {
  // Two solves: the first slower than the mean of both, the second faster.
  for (const nHold of [1500, 200]) {
    await startSolve(page);
    await page.waitForTimeout(nHold);
    await pointer(page, "pointerdown");
    await pointer(page, "pointerup");
    await expectPhase(page, "result");
  }
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 2");
  const slots = page.getByTestId("recent-attempts").locator("[data-slot][data-diff]");
  await expect(slots).toHaveCount(2);
  await expect(slots.nth(0)).toHaveAttribute("data-diff", "slower");
  await expect(slots.nth(1)).toHaveAttribute("data-diff", "faster");
  await expect(page.getByRole("button", { name: /^Last 2 attempts: 1 faster than the mean/ })).toBeVisible();
});

test("resume: asks, counts down 3-2-1 like the inspection, runs on and updates the same solve", async ({ page }) => {
  await solve(page);
  const time = page.getByTestId("time");
  const nStopped = Number((await time.textContent())?.replace(/[^\d]/g, ""));
  const sScramble = await page.getByTestId("scramble").textContent();
  await swipe(page, "down");
  const dialog = page.getByRole("dialog", { name: "Resume solve?" });

  // Cancel in the dialog changes nothing.
  await page.getByRole("button", { name: "Resume solve" }).click();
  await expect(dialog).toContainText("after a 3 second countdown");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
  await expect(time).not.toHaveText(/^[123]$/);

  // A tap during the countdown cancels it; the solve stays as it was.
  await swipe(page, "down");
  await page.getByRole("button", { name: "Resume solve" }).click();
  await dialog.getByRole("button", { name: "Resume" }).click();
  await expectPhase(page, "countdown");
  await expect(time).toHaveText(/^[123]$/);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "idle");
  await expect(time).not.toHaveText(/^[123]$/);

  await swipe(page, "down");
  await page.getByRole("button", { name: "Resume solve" }).click();
  await dialog.getByRole("button", { name: "Resume" }).click();
  await expect(time).toHaveText("3");
  await expect(time).toHaveText("1", { timeout: 3000 });
  await expectPhase(page, "running");
  await page.waitForTimeout(300);
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expectPhase(page, "result");
  const nResumed = Number((await time.textContent())?.replace(/[^\d]/g, ""));
  expect(nResumed).toBeGreaterThanOrEqual(nStopped + 300);
  // Still one solve, and the scramble did not move on again.
  await expect(page.getByTestId("solve-count")).toHaveText("Solves: 1");
  await expect(page.getByTestId("scramble")).toHaveText(sScramble ?? "");
});
