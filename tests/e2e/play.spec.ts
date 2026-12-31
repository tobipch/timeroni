import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { consoleProblems, openTimer } from "./helpers";

/* Playground and Battle royale (Tools). With E2E_DATABASE_URL several devices play against the real server. */

const bDb = Boolean(process.env.E2E_DATABASE_URL);
const S_NEEDS_DB = "needs E2E_DATABASE_URL (MariaDB) for the rooms";
const N_LONG = 30_000;

/** Screenshots for a look at the screens (PLAY_SHOTS=directory). */
const shot = async (page: Page, sName: string): Promise<void> => {
  if (process.env.PLAY_SHOTS) await page.screenshot({ path: `${process.env.PLAY_SHOTS}/${test.info().project.name}-${sName}.png` });
};

async function openTool(page: Page, kind: "playground" | "royale", sRoom = ""): Promise<void> {
  await openTimer(page);
  await page.goto(`/tools?tool=${kind}${sRoom ? `&room=${sRoom}` : ""}`);
  await expect(page.getByTestId(kind)).toBeVisible();
}

async function device(browser: Browser, kind: "playground" | "royale", sName: string, sRoom = ""): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await openTool(page, kind, sRoom);
  await page.getByLabel("Your name").fill(sName);
  if (sRoom) {
    await page.getByRole("button", { name: "Join", exact: true }).click();
    await expect(page.getByTestId("play-room")).toBeVisible();
  }
  return page;
}

async function roomCode(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Invite", exact: true }).click();
  const sUrl = (await page.getByTestId("cb-invite-url").textContent()) ?? "";
  await shot(page, "invite");
  await page.getByRole("dialog", { name: "Invite" }).getByRole("button", { name: "Close" }).click();
  return sUrl.slice(-4);
}

/** Types a time into the own timer; it goes to the room without "Send" in between. */
async function type(page: Page, sTime: string): Promise<void> {
  await expect(page.getByTestId("play-scramble")).not.toHaveText(/Generating/, { timeout: N_LONG });
  const elField = page.getByRole("textbox", { name: "Enter time" });
  if (!(await elField.isVisible())) await page.getByRole("button", { name: "Enter time" }).click();
  await elField.fill(sTime);
  await page.getByRole("button", { name: "Send", exact: true }).first().click();
}

/** The message goes through the sheet on phones, the column on wide screens. */
async function say(page: Page, sText: string): Promise<void> {
  const bWide = (page.viewportSize()?.width ?? 0) >= 900;
  if (!bWide) await page.getByTestId("play-ticker").click();
  await page.getByRole("textbox", { name: "Message" }).fill(sText);
  await page.getByRole("textbox", { name: "Message" }).press("Enter");
  if (!bWide) await page.getByRole("dialog", { name: "Messages and PBs" }).getByRole("button", { name: "Close" }).click();
}

const touch = (page: Page, sType: "pointerdown" | "pointerup") =>
  page.evaluate((s) => {
    document.querySelector("[data-testid=play-surface]")?.dispatchEvent(new PointerEvent(s, { pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, bubbles: true, cancelable: true }));
  }, sType);

test("without the server both lobbies open and say that the rooms are not available", async ({ page }) => {
  test.skip(bDb, "runs without a database");
  await openTimer(page);
  await page.goto("/tools");
  for (const [sName, sButton] of [
    ["Playground", "Open a new room"],
    ["Battle royale", "Open a room"],
  ] as const) {
    await page.getByRole("button", { name: sName }).click();
    await page.getByRole("button", { name: sButton }).isEnabled();
    if (sName === "Battle royale") await page.getByRole("button", { name: "Real times" }).click();
    await page.getByRole("button", { name: sButton }).click();
    // Without a name it asks for it.
    await expect(page.getByLabel("Your name")).toBeFocused();
    await page.getByLabel("Your name").fill("Tobi");
    await page.getByRole("button", { name: sButton }).click();
    await expect(page.getByTestId("play-problem")).toHaveText(/not available/);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations).toEqual([]);
    await page.getByRole("button", { name: "Close" }).click();
  }
  expect(consoleProblems(page).filter((s) => !/503/.test(s))).toEqual([]);
});

test("Playground: own solves, a PB for everyone, messages, a race, and the room stays", async ({ browser }) => {
  test.skip(!bDb, S_NEEDS_DB);
  test.setTimeout(120_000);
  const a = await device(browser, "playground", "Anna");
  await shot(a, "lobby");
  await a.getByRole("button", { name: "Open a new room" }).click();
  await expect(a.getByTestId("play-room")).toBeVisible();
  await expect(a.getByText("Nobody else is here yet")).toBeVisible();
  const sCode = await roomCode(a);
  const b = await device(browser, "playground", "Ben", sCode);
  await expect(b.getByTestId("play-people")).toContainText("Anna");

  // Anna solves with the timer: Ben sees it running, then the time.
  await expect(a.getByTestId("play-scramble")).not.toHaveText(/Generating/, { timeout: N_LONG });
  await touch(a, "pointerdown");
  await expect(a.getByTestId("play-timer")).toHaveAttribute("data-phase", "ready");
  await touch(a, "pointerup");
  await expect(b.getByTestId("play-people")).toContainText(/Anna 3x3\s*\d\.\d$/);
  await shot(a, "running");
  await touch(a, "pointerdown");
  await touch(a, "pointerup");
  await expect(a.getByTestId("play-penalty").getByRole("button", { name: "OK" })).toHaveAttribute("aria-pressed", "true");
  await a.getByTestId("play-penalty").getByRole("button", { name: "DNF" }).click();
  await expect(b.getByTestId("play-people")).toContainText("DNF");

  // Five solves to have a best, then a PB: both see it.
  for (const s of ["15.00", "14.50", "15.20", "14.80", "15.10"]) await type(a, s);
  await type(b, "20.00");
  await expect(b.getByTestId("play-people")).toContainText("15.10");
  await type(a, "12.34");
  await expect(b.getByTestId("play-pb")).toContainText("Anna set a PB: 3x3 single");
  await expect(b.getByTestId("play-pb")).toContainText("12.34");
  await shot(b, "pb");
  await b.getByRole("button", { name: "Wow" }).click();
  await expect(a.getByTestId("play-pb")).toContainText("You set a PB");
  await expect(a.getByTestId("play-pb")).toContainText("Wow: Ben");
  await a.getByTestId("play-pb").getByRole("button", { name: "Close" }).click();
  await b.getByTestId("play-pb").getByRole("button", { name: "Close" }).click();
  await say(b, "how did you do that");
  await expect(a.getByText("how did you do that").locator("visible=true").first()).toBeVisible();
  await shot(a, "room");

  // Ben tries Anna's scramble.
  await b.getByTestId("play-people").getByRole("button", { name: /Anna/ }).click();
  await expect(b.getByTestId("play-who")).toContainText("12.34");
  await shot(b, "who");
  await b.getByRole("button", { name: "Try this scramble" }).click();
  await type(b, "19.00");
  await expect(b.getByText("Anna did 12.34", { exact: false }).locator("visible=true").first()).toBeVisible();

  // A race without a limit, fair by the own mean. Ben has too few solves, so he types his usual time.
  await a.getByRole("button", { name: "Race", exact: true }).click();
  await a.getByRole("button", { name: "No limit" }).click();
  await shot(a, "race-setup");
  await a.getByRole("button", { name: "Ask everyone" }).click();
  await expect(b.getByTestId("play-offer")).toContainText("Anna challenges you");
  await shot(b, "offer");
  await b.getByLabel(/Your usual 3x3 time/).fill("20.00");
  await b.getByRole("button", { name: "Accept" }).click();
  await expect(a.getByTestId("play-game")).toContainText("Ben");
  await expect(b.getByTestId("play-game")).toBeVisible();
  await type(b, "18.00");
  await expect(b.getByTestId("play-sent")).toContainText("Waiting for Anna");
  await expect(a.getByTestId("play-game")).toContainText("done");
  await shot(b, "race-waiting");
  await type(a, "14.00");
  await expect(a.getByRole("heading", { name: "Ben wins the round" })).toBeVisible();
  await expect(b.getByRole("heading", { name: "You win the round" })).toBeVisible();
  await shot(a, "race-result");
  await a.getByRole("button", { name: "Stop race" }).click();
  await expect(b.getByRole("heading", { name: "You win" })).toBeVisible();
  await shot(b, "race-end");
  await b.getByRole("button", { name: "Keep going" }).click();
  await expect(a.getByTestId("play-scramble")).toBeVisible({ timeout: N_LONG });
  await a.getByRole("button", { name: "Stop race" }).click();
  await a.getByRole("button", { name: "Back to the room" }).click();
  await expect(a.getByTestId("play-people")).toContainText("Ben");

  // Only hanging out, then out of the room; it is still there.
  await a.getByTestId("play-event").click();
  await shot(a, "event");
  await a.getByRole("button", { name: /Only hang out/ }).click();
  await expect(a.getByTestId("play-timer")).toHaveCount(0);
  await shot(a, "hang");
  await a.getByRole("button", { name: "Leave the room" }).click();
  await b.getByRole("button", { name: "Back to the room" }).click();
  await b.getByRole("button", { name: "Leave the room" }).click();
  await expect(b.getByTestId("play-my-rooms")).toContainText(/Nobody here, closes in 24 hours/);
  await shot(b, "my-rooms");
  await b.getByTestId("play-my-rooms").getByRole("button").click();
  await expect(b.getByTestId("play-room")).toBeVisible();
  await say(b, "still here");

  // The solves are in the own session, too.
  await a.goto("/times");
  await expect(a.getByText("12.34").first()).toBeVisible();
  expect([...consoleProblems(a), ...consoleProblems(b)]).toEqual([]);
});

test("Battle royale: three devices, the last one standing wins", async ({ browser }) => {
  test.skip(!bDb, S_NEEDS_DB);
  test.setTimeout(120_000);
  const a = await device(browser, "royale", "Anna");
  await a.getByRole("button", { name: "1, out at once" }).click();
  await a.getByRole("button", { name: "Real times" }).click();
  await shot(a, "royale-lobby");
  await a.getByRole("button", { name: "Open a room" }).click();
  await expect(a.getByRole("button", { name: "3 people needed" })).toBeDisabled();
  const sCode = (await a.getByTestId("play-big-code").textContent()) ?? "";
  // Who opens the link is in the game at once.
  const b = await device(browser, "royale", "Ben", sCode);
  const c = await device(browser, "royale", "Cleo", sCode);
  await expect(c.getByRole("heading", { name: "Anna starts the game" })).toBeVisible();
  await shot(a, "royale-join");
  await a.getByRole("button", { name: "Start with 3" }).click();
  await type(a, "10.00");
  await type(b, "12.00");
  await type(c, "11.00");
  await expect(a.getByRole("heading", { name: "Ben is out" })).toBeVisible();
  await shot(a, "royale-result");
  await expect(b.getByRole("heading", { name: "You are out" })).toBeVisible({ timeout: N_LONG });
  await shot(b, "royale-out");
  await type(a, "10.00");
  await type(c, "9.00");
  for (const page of [a, b]) await expect(page.getByRole("heading", { name: "Cleo wins" })).toBeVisible();
  await expect(c.getByRole("heading", { name: "You win" })).toBeVisible();
  await expect(b.getByRole("button", { name: "Play again" })).toBeVisible({ timeout: N_LONG });
  await shot(a, "royale-end");
  await b.getByRole("button", { name: "Play again" }).click();
  await expect(b.getByRole("button", { name: "Start with 3" })).toBeEnabled();
  expect([a, b, c].flatMap(consoleProblems)).toEqual([]);
});
