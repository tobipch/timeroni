import { expect, test, type Browser, type Page } from "@playwright/test";
import { consoleProblems, openTimer, sendRoomTime } from "./helpers";

const bDb = Boolean(process.env.E2E_DATABASE_URL);

async function openPrestige(page: Page): Promise<void> {
  await openTimer(page);
  await page.goto("/tools");
  await page.getByRole("button", { name: /Manchester Prestige/ }).click();
  await expect(page.getByTestId("prestige")).toBeVisible();
}

async function device(browser: Browser, sName: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await openPrestige(page);
  await page.getByRole("button", { name: "English" }).click();
  await page.getByLabel("Your name").fill(sName);
  return page;
}

/** A press or release on the player's timer (synthetic touch). */
async function touch(page: Page, type: "pointerdown" | "pointerup"): Promise<void> {
  await page.evaluate((sType) => {
    const el = document.querySelector("[data-testid=mp-surface]");
    if (!el) throw new Error("prestige surface missing");
    el.dispatchEvent(new PointerEvent(sType, { pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, bubbles: true, cancelable: true }));
  }, type);
}

/** Closes the full-screen legends (x.50 / x.49) that are showing or queued. */
async function closeLegends(page: Page): Promise<void> {
  const legend = page.getByTestId("mp-legend");
  // A legend also closes by itself: a click that finds it gone is fine, whether it is closed is checked below.
  for (let i = 0; i < 4 && (await legend.isVisible()); i++) await legend.click({ timeout: 5000 }).catch(() => undefined);
  await expect(legend).toHaveCount(0);
}

test("without the server the lobby says the game is not available", async ({ page }) => {
  test.skip(bDb, "runs without a database");
  await openPrestige(page);
  // Swiss German first, English on request.
  await expect(page.getByRole("button", { name: "Raum erstelle" })).toBeVisible();
  await page.getByRole("button", { name: "English" }).click();
  await page.getByLabel("Your name").fill("Tobi");
  await page.getByRole("button", { name: "Create room" }).click();
  await expect(page.getByTestId("mp-problem")).toHaveText(/not available/);
  // The only console message is the failed request (503).
  expect(consoleProblems(page).filter((s) => !/503/.test(s))).toEqual([]);
});

test("two devices play a room: rounded sum, Root, story, leave", async ({ browser }) => {
  test.skip(!bDb, "needs E2E_DATABASE_URL (MariaDB) for the rooms");
  test.setTimeout(90_000);
  const a = await device(browser, "Anna");
  await a.getByLabel("Event of the new room").selectOption("skewb");
  await a.getByRole("button", { name: "Create room" }).click();
  const sCode = (await a.getByTestId("mp-code").textContent()) ?? "";
  expect(sCode).toMatch(/^[A-Z]{4}$/);

  const b = await device(browser, "Ben");
  await b.getByLabel("Or room code").fill(sCode);
  await b.getByRole("button", { name: "Join" }).click();
  await expect(b.getByTestId("mp-players").getByRole("listitem")).toHaveCount(2);
  await expect(a.getByTestId("mp-players").getByRole("listitem")).toHaveCount(2, { timeout: 10_000 });

  // The room's event gives the scrambles; Ben switches everyone to 3x3.
  for (const page of [a, b]) {
    await expect(page.getByTestId("mp-event-button")).toHaveText("Skewb");
    await expect(page.getByTestId("mp-scramble")).toHaveText(/^([RLUB]'?\s*){6,}$/, { timeout: 20_000 });
  }
  await b.getByTestId("mp-event-button").click();
  await b.getByTestId("mp-events").getByRole("button", { name: "3x3" }).click();
  await b.getByRole("button", { name: "Switch everyone to 3x3" }).click();
  for (const page of [a, b]) {
    await expect(page.getByTestId("mp-notice")).toHaveText("Now 3x3 for everyone", { timeout: 10_000 });
    await expect(page.getByTestId("mp-round")).toHaveText(/Round 2/);
    await expect(page.getByTestId("mp-scramble")).toHaveText(/[FD]/, { timeout: 20_000 });
  }

  // A times a solve with the timer (hold, release, stop), sets +2 and sends it.
  await expect(a.getByTestId("mp-scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await touch(a, "pointerdown");
  await expect(a.getByTestId("mp-timer")).toHaveAttribute("data-phase", "ready");
  await touch(a, "pointerup");
  await expect(a.getByTestId("mp-timer")).toHaveAttribute("data-phase", "running");
  // While running the timer covers the whole screen.
  await expect(a.getByTestId("mp-timer")).toHaveCSS("position", "fixed");
  await touch(a, "pointerdown");
  await touch(a, "pointerup");
  await expect(a.getByTestId("mp-pending")).toBeVisible();
  await expect(a.getByTestId("mp-timer")).not.toHaveCSS("position", "fixed");
  await a.getByRole("button", { name: "Redo" }).click();
  await expect(a.getByTestId("mp-pending")).toHaveCount(0);
  // Typed instead: 9.49 is a marokannest Marokanner, rounded 9.
  await sendRoomTime(a, "9.49");
  await expect(a.getByTestId("mp-sent")).toHaveText("Waiting for Ben...");
  // x.49 on the own screen: the full-screen legend.
  await expect(a.getByTestId("mp-legend")).toHaveAttribute("data-kind", "m0");
  await a.getByTestId("mp-legend").click();

  // Ben counts the sum himself: neither the rounding nor the legend may give it away before.
  await b.getByRole("switch", { name: "Count it myself" }).check();
  await sendRoomTime(b, "10.50");
  await expect(b.getByTestId("mp-count")).toBeVisible({ timeout: 10_000 });
  await expect(b.getByTestId("mp-result")).toContainText("?");
  await expect(b.getByTestId("mp-sum")).toHaveCount(0);
  await expect(b.getByTestId("mp-root")).toHaveText("\u2013");
  await expect(b.getByTestId("mp-legend")).toHaveCount(0);
  for (const s of ["1", "9", "Check"]) await b.getByRole("button", { name: s, exact: true }).click();
  await expect(b.getByTestId("mp-count")).toContainText("19 is not it. Try again!");
  for (const s of ["2", "0", "Check"]) await b.getByRole("button", { name: s, exact: true }).click();
  await expect(b.getByTestId("mp-result")).toContainText("Correct!");
  // 9 + 11: the first sum is the Root. Anna sees it at once.
  for (const page of [a, b]) {
    await expect(page.getByTestId("mp-sum")).toHaveText("20", { timeout: 10_000 });
    await expect(page.getByTestId("mp-root")).toHaveText("20");
    await expect(page.getByTestId("mp-result")).toContainText("the marokannest Marokanner");
    await expect(page.getByTestId("mp-result")).toContainText("the wiisest Wiise");
    await expect(page.getByTestId("mp-round")).toHaveText(/Round 3/);
  }
  // Ben sees his own legend, then Anna's, then the Root.
  await expect(b.getByTestId("mp-legend")).toHaveAttribute("data-kind", "w0");
  await expect(b.getByTestId("mp-legend")).toContainText("Your time");
  await b.getByTestId("mp-legend").click();
  await expect(b.getByTestId("mp-legend")).toContainText("Anna got");
  await b.getByTestId("mp-legend").click();
  await expect(b.getByTestId("mp-fx")).toHaveAttribute("data-kind", "rootPlanted");
  await closeLegends(a);
  for (const page of [a, b]) {
    await expect(page.getByTestId("mp-fx")).toHaveCount(0, { timeout: 10_000 });
    await page.getByTestId("mp-next").click();
    await expect(page.getByTestId("mp-result")).toHaveCount(0);
  }

  // Story mode for everyone: Root and PB start over. Swiss German on one device only.
  await a.getByTestId("mp-story-start").click();
  await expect(a.getByTestId("mp-new-story")).toContainText("Root and PB start over");
  await a.getByRole("button", { name: "Start the story" }).click();
  await expect(a.getByTestId("mp-stage-title")).toHaveText("Setting off at dawn");
  await expect(a.getByTestId("mp-root")).toHaveText("\u2013");
  await a.getByRole("button", { name: "History" }).click();
  await expect(a.getByTestId("mp-history")).toContainText("New story: Root and PB start over");
  await a.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await b.getByRole("button", { name: "Menu" }).click();
  await b.getByRole("button", { name: "Schwiizerd\u00fctsch" }).click();
  await b.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(b.getByTestId("mp-stage-title")).toHaveText("Ufbruch i de D\u00e4mmerig", { timeout: 10_000 });

  // A leave is seen by the other device; Root and PB start over for the new line-up.
  await expect(b.getByTestId("mp-root")).toHaveText("\u2013");
  await b.getByRole("button", { name: "Men\u00fc" }).click();
  await b.getByRole("button", { name: "Raum verlah" }).click();
  await expect(b.getByRole("button", { name: "Raum erstelle" })).toBeVisible();
  await expect(a.getByTestId("mp-players").getByRole("listitem")).toHaveCount(1, { timeout: 10_000 });
  await expect(a.getByTestId("mp-root")).toHaveText("\u2013");
  // A normal Wiise: a small popup on the own screen only (Anna is alone now).
  await expect(a.getByTestId("mp-scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  await sendRoomTime(a, "9.53");
  await expect(a.getByTestId("mp-toast")).toHaveAttribute("data-kind", "w");

  expect(consoleProblems(a)).toEqual([]);
});
