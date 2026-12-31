import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { consoleProblems, expectPhase, openTimer, pointer, setSetting, swipe } from "./helpers";
import { sessionCookie } from "./syncAuth";

/* The Playground on the timer and Battle royale (Tools). With E2E_DATABASE_URL several devices play against the real server. */

const bDb = Boolean(process.env.E2E_DATABASE_URL);
const S_NEEDS_DB = "needs E2E_DATABASE_URL (MariaDB) for the rooms";
const N_LONG = 30_000;

/** Screenshots for a look at the screens (PLAY_SHOTS=directory). */
const shot = async (page: Page, sName: string): Promise<void> => {
  if (process.env.PLAY_SHOTS) await page.screenshot({ path: `${process.env.PLAY_SHOTS}/${test.info().project.name}-${sName}.png` });
};

async function openRoyale(page: Page, sRoom = ""): Promise<void> {
  await openTimer(page);
  await page.goto(`/tools?tool=royale${sRoom ? `&room=${sRoom}` : ""}`);
  await expect(page.getByTestId("royale")).toBeVisible();
}

async function royaleDevice(browser: Browser, sName: string, sRoom = ""): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await openRoyale(page, sRoom);
  await page.getByLabel("Your name").fill(sName);
  if (sRoom) {
    await page.getByRole("button", { name: "Join", exact: true }).click();
    await expect(page.getByTestId("play-room")).toBeVisible();
  }
  return page;
}

/** A signed-in device on its timer. */
async function timerDevice(browser: Browser, sName: string): Promise<Page> {
  const context = await browser.newContext();
  await context.addCookies([await sessionCookie(`play-${sName}-${Date.now()}`, `${sName} Muster`)]);
  const page = await context.newPage();
  await openTimer(page);
  return page;
}

const isWide = (page: Page): boolean => (page.viewportSize()?.width ?? 0) >= 1024;
/** The overview: a sheet on phones, beside the timer on wide screens. */
async function openOverview(page: Page): Promise<void> {
  if (!isWide(page)) await page.getByTestId("pg-bar").getByRole("button").click();
  await expect(page.getByTestId("pg-overview")).toBeVisible();
}
async function closeOverview(page: Page): Promise<void> {
  if (!isWide(page)) await page.getByRole("dialog", { name: "Playground" }).getByRole("button", { name: "Close" }).click();
}

/** Types a time on the timer screen. */
async function typeOwn(page: Page, sTime: string): Promise<void> {
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: N_LONG });
  const elField = page.getByRole("textbox", { name: "Enter time" });
  if (!(await elField.isVisible())) await setSetting(page, "Timer Mode", "Typing");
  await elField.fill(sTime);
  await elField.press("Enter");
  await expect(elField).toHaveValue("");
}

/** Types a time into the timer of a race; it goes to the room without "Send" in between. */
async function type(page: Page, sTime: string): Promise<void> {
  await expect(page.getByTestId("play-scramble")).not.toHaveText(/Generating/, { timeout: N_LONG });
  const elField = page.getByRole("textbox", { name: "Enter time" });
  if (!(await elField.isVisible())) await page.getByRole("button", { name: "Enter time" }).click();
  await elField.fill(sTime);
  await page.getByRole("button", { name: "Send", exact: true }).first().click();
}

async function noViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations).toEqual([]);
}

test("without the server the royale's lobby opens and says that the rooms are not available", async ({ page }) => {
  test.skip(bDb, "runs without a database");
  await openRoyale(page);
  await page.getByRole("button", { name: "Real times" }).click();
  await page.getByRole("button", { name: "Open a room" }).click();
  // Without a name it asks for it.
  await expect(page.getByLabel("Your name")).toBeFocused();
  await page.getByLabel("Your name").fill("Tobi");
  await page.getByRole("button", { name: "Open a room" }).click();
  await expect(page.getByTestId("play-problem")).toHaveText(/not available/);
  await noViolations(page);
  expect(consoleProblems(page).filter((s) => !/503/.test(s))).toEqual([]);
});

test("Playground: signed out there is no button, an invite link asks for the sign-in", async ({ page }) => {
  await openTimer(page);
  await expect(page.getByTestId("pg-start")).toHaveCount(0);
  // No fade-in: its half-way colours are no finding.
  await page.emulateMedia({ reducedMotion: "reduce" });
  // The link of its first day as a tool leads there, too.
  await page.goto("/tools?tool=playground&room=ABCD");
  await expect(page.getByTestId("play-start").getByRole("button", { name: "Sign in with WCA" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await noViolations(page);
});

test("Playground: solves of the own session, a PB for everyone, messages, a race, and the room stays", async ({ browser }) => {
  test.skip(!bDb, S_NEEDS_DB);
  test.setTimeout(150_000);
  const a = await timerDevice(browser, "Anna");
  await a.getByTestId("pg-start").click();
  // The first name of the account is filled in.
  await expect(a.getByLabel("Your name")).toHaveValue("Anna");
  await shot(a, "start");
  await a.getByRole("button", { name: "Create a room" }).click();
  await expect(a.getByText("Nobody else is here yet")).toBeVisible();
  const sCode = (await a.getByTestId("play-code").textContent()) ?? "";
  await a.getByRole("button", { name: /^Invite/ }).click();
  await expect(a.getByTestId("cb-invite-url")).toHaveText(new RegExp(`/\\?playground=${sCode}$`));
  await shot(a, "invite");
  await a.getByRole("dialog", { name: "Invite" }).getByRole("button", { name: "Close" }).click();
  await closeOverview(a);
  await expect(a.getByTestId("pg-start")).toHaveCount(0);

  const b = await timerDevice(browser, "Ben");
  await b.goto(`/?playground=${sCode}`);
  await expect(b.getByLabel("Room code")).toHaveValue(sCode);
  await b.getByRole("button", { name: "Join", exact: true }).click();
  await openOverview(b);
  await expect(b.getByTestId("play-people")).toContainText("Anna");
  if (!isWide(a)) await expect(a.getByTestId("pg-bar").getByRole("button")).toHaveText("2");

  // Anna solves with her timer: Ben sees it running, then the time, the penalty, and that it was deleted.
  await expect(a.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: N_LONG });
  await pointer(a, "pointerdown");
  await expectPhase(a, "ready");
  await pointer(a, "pointerup");
  await expect(b.getByTestId("play-people")).toContainText(/Anna 3x3\s*\d\.\d$/);
  await shot(a, "running");
  await pointer(a, "pointerdown");
  await pointer(a, "pointerup");
  await expect(b.getByTestId("play-people")).toContainText(/\d\.\d\d\d$/);
  await a.keyboard.press("3");
  await expect(b.getByTestId("play-people")).toContainText("DNF");
  await a.keyboard.press("Backspace");
  await expect(b.getByTestId("play-people")).toContainText("scrambles");

  // Five solves to have a best, then a PB: Ben sees it on his timer.
  for (const s of ["15.00", "14.50", "15.20", "14.80", "15.10"]) await typeOwn(a, s);
  await typeOwn(a, "12.34");
  await expect(b.getByTestId("play-people")).toContainText("12.34");
  await b.getByTestId("play-feed").getByRole("button", { name: "Wow" }).click();
  await expect(b.getByTestId("play-feed")).toContainText("Wow: You");
  await b.getByRole("textbox", { name: "Message" }).fill("how did you do that");
  await b.getByRole("textbox", { name: "Message" }).press("Enter");
  await expect(isWide(a) ? a.getByTestId("play-feed") : a.getByTestId("pg-note")).toContainText("how did you do that");
  await shot(a, "message");

  // Ben tries Anna's scramble.
  await b.getByTestId("play-people").getByRole("button", { name: /Anna/ }).click();
  await expect(b.getByTestId("play-who")).toContainText("12.34");
  await shot(b, "who");
  await b.getByRole("button", { name: "Try this scramble" }).click();
  await expect(b.getByRole("dialog")).toHaveCount(0);
  await typeOwn(b, "19.00");
  await openOverview(a);
  await expect(a.getByTestId("play-feed")).toContainText("Anna did 12.34");
  await expect(a.getByTestId("play-people")).toContainText("19.00");

  // Another session: the room follows.
  await b.getByRole("link", { name: "Sessions" }).click();
  await b.getByRole("button", { name: "New Session" }).click();
  await expect(b.getByRole("dialog", { name: "Add New Session" }).getByRole("button", { name: "Playground" })).toHaveCount(0);
  await b.getByRole("button", { name: "Standard Session", exact: true }).click();
  await b.getByLabel("Session Name").fill("Twos");
  await b.getByLabel("Session Event").selectOption({ label: "2x2" });
  await b.getByRole("button", { name: "Create", exact: true }).click();
  await expect(a.getByTestId("play-people")).toContainText("2x2");
  await b.getByRole("link", { name: "Timer" }).click();

  // A race without a limit, fair by the own mean. Ben has too few solves, so he types his usual time.
  await a.getByRole("button", { name: "Start a race" }).click();
  await a.getByRole("button", { name: "No limit" }).click();
  await a.getByRole("button", { name: "Ask everyone" }).click();
  if (!isWide(b)) await expect(b.getByTestId("pg-note")).toContainText("Anna challenges you: 3x3, no limit");
  await shot(b, "challenge");
  await openOverview(b);
  await b.getByLabel(/Your usual 3x3 time/).fill("20.00");
  await shot(b, "offer");
  await b.getByRole("button", { name: "Accept" }).click();
  await expect(a.getByTestId("play-game")).toContainText("Ben");
  await expect(b.getByTestId("play-game")).toBeVisible();
  await type(b, "18.00");
  await expect(b.getByTestId("play-sent")).toContainText("Waiting for Anna");
  await expect(a.getByTestId("play-game")).toContainText("done");
  await type(a, "14.00");
  await expect(a.getByRole("heading", { name: "Ben wins the round" })).toBeVisible();
  await expect(b.getByRole("heading", { name: "You win the round" })).toBeVisible();
  await shot(a, "race-result");
  await a.getByRole("button", { name: "Stop race" }).click();
  await expect(b.getByRole("heading", { name: "You win" })).toBeVisible();
  await a.getByRole("button", { name: "Back to the timer" }).click();
  await b.getByRole("button", { name: "Back to the timer" }).click();
  await expect(b.getByTestId("timer-root")).toBeVisible();

  // A reload keeps the room; leaving it takes the line away, and the room is still in the list.
  await b.reload();
  await openOverview(b);
  await expect(b.getByTestId("play-people")).toContainText("Anna");
  await openOverviewAndLeave(a);
  await openOverviewAndLeave(b);
  await expect(b.getByTestId("pg-bar")).toHaveCount(0);
  await b.getByTestId("pg-start").click();
  await expect(b.getByTestId("play-my-rooms")).toContainText(/Nobody here, closes in 24 hours/);
  await shot(b, "my-rooms");
  await b.getByTestId("play-my-rooms").getByRole("button").click();
  await expect(b.getByTestId("pg-start")).toHaveCount(0);

  // The race went into the own session, too.
  await a.goto("/times");
  await expect(a.getByText("14.00").first()).toBeVisible();
  expect([...consoleProblems(a), ...consoleProblems(b)]).toEqual([]);
});

async function openOverviewAndLeave(page: Page): Promise<void> {
  if (!(await page.getByTestId("pg-overview").isVisible())) await openOverview(page);
  await page.getByRole("button", { name: "Leave the room" }).click();
  await expect(page.getByTestId("pg-start")).toBeVisible();
}

test("Playground: a swipe up opens the overview, touches on a notice go to the timer", async ({ browser }) => {
  test.skip(!bDb, S_NEEDS_DB);
  const a = await timerDevice(browser, "Anna");
  test.skip(isWide(a), "the overview is always open on wide screens");
  await a.getByTestId("pg-start").click();
  await a.getByRole("button", { name: "Create a room" }).click();
  const sCode = (await a.getByTestId("play-code").textContent()) ?? "";
  await closeOverview(a);
  const b = await timerDevice(browser, "Ben");
  await b.goto(`/?playground=${sCode}`);
  await b.getByRole("button", { name: "Join", exact: true }).click();
  await expect(b.getByTestId("pg-bar")).toBeVisible();
  await swipe(b, "up");
  await b.getByRole("textbox", { name: "Message" }).fill("hello");
  await b.getByRole("textbox", { name: "Message" }).press("Enter");
  await expect(a.getByTestId("pg-note")).toContainText("Ben hello");
  const sHit = await a.getByTestId("pg-note").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.getAttribute("data-testid");
  });
  expect(sHit).toBe("timer-surface");
});

test("Battle royale: three devices, the last one standing wins", async ({ browser }) => {
  test.skip(!bDb, S_NEEDS_DB);
  test.setTimeout(120_000);
  const a = await royaleDevice(browser, "Anna");
  await a.getByRole("button", { name: "1, out at once" }).click();
  await a.getByRole("button", { name: "Real times" }).click();
  await shot(a, "royale-lobby");
  await a.getByRole("button", { name: "Open a room" }).click();
  await expect(a.getByRole("button", { name: "3 people needed" })).toBeDisabled();
  const sCode = (await a.getByTestId("play-big-code").textContent()) ?? "";
  // Who opens the link is in the game at once.
  const b = await royaleDevice(browser, "Ben", sCode);
  const c = await royaleDevice(browser, "Cleo", sCode);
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
