import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { consoleProblems, expectPhase, openTimer, pointer, setSetting, swipe } from "./helpers";
import { sessionCookie } from "./syncAuth";

/* Friends on the timer. With E2E_DATABASE_URL several signed-in devices meet on the real server; how it looks: playLayout.spec.ts. */

const bDb = Boolean(process.env.E2E_DATABASE_URL);
const S_NEEDS_DB = "needs E2E_DATABASE_URL (MariaDB) for the friends";
const N_LONG = 30_000;

const shot = async (page: Page, sName: string): Promise<void> => {
  if (process.env.PLAY_SHOTS) await page.screenshot({ path: `${process.env.PLAY_SHOTS}/${test.info().project.name}-${sName}.png` });
};

/** A signed-in device on its timer. */
async function device(browser: Browser, sName: string): Promise<Page> {
  // No service worker: in WebKit it takes the requests, and page.route never sees them (the broken connection below).
  const context = await browser.newContext({ serviceWorkers: "block" });
  await context.addCookies([await sessionCookie(`friend-${sName}-${crypto.randomUUID()}`, `${sName} Muster`)]);
  const page = await context.newPage();
  await openTimer(page);
  await expect(page.getByTestId("friends-bar")).toBeVisible();
  return page;
}

/**
 * WebKit logs the blocked service worker, and a poll that page.goto cuts off ("Load failed" is its word for it). The devices
 * of all tests share one address, so the measurements run into their rate limit.
 */
const A_NOISE = [/service worker/i, /^Friends: no answer TypeError: Load failed$/, /\/api\/friends due to access control checks\.$/, /429 \(Too Many Requests\) \S+\/api\/(signals|vitals)$/];
/** Console problems of a device. */
const problems = (page: Page): string[] => consoleProblems(page).filter((s) => !A_NOISE.some((re) => re.test(s)));

const isWide = (page: Page): boolean => (page.viewportSize()?.width ?? 0) >= 1024;
async function openMenu(page: Page): Promise<void> {
  const bOpen = (await page.locator("dialog[open]").count()) > 0 || (await page.getByRole("complementary", { name: "Friends" }).count()) > 0;
  if (!bOpen) await page.getByTestId("friends-bar").getByRole("button").click();
}
/** Closes the sheets of the menu and the menu itself. */
async function closeMenu(page: Page): Promise<void> {
  const elOpen = page.locator("dialog[open]");
  for (let n = await elOpen.count(); n > 0; n--) {
    await elOpen.last().getByRole("button", { name: "Close" }).click();
    await expect(elOpen).toHaveCount(n - 1);
  }
  if (isWide(page) && (await page.getByRole("complementary", { name: "Friends" }).isVisible())) await page.getByRole("complementary", { name: "Friends" }).getByRole("button", { name: "Close" }).click();
}
async function share(page: Page): Promise<void> {
  await openMenu(page);
  await page.getByRole("button", { name: /^Share my activity/ }).click();
  await expect(page.getByTestId("friends-menu")).toBeVisible();
}

/** Anna and Ben, friends over Anna's link; both share what they do. */
async function twoFriends(browser: Browser): Promise<[Page, Page]> {
  const [a, b] = await Promise.all([device(browser, "Anna"), device(browser, "Ben")]);
  await share(a);
  await a.getByRole("button", { name: "Add a friend" }).click();
  await a.context().grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
  await a.evaluate(() => {
    Object.assign(navigator, { share: undefined });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: (s: string) => Promise.resolve(Object.assign(window, { sCopied: s })) }, configurable: true });
  });
  await a.getByRole("button", { name: /my friend link/ }).click();
  await expect(a.getByText("Link copied.")).toBeVisible();
  const sUrl = await a.evaluate(() => (window as unknown as { sCopied: string }).sCopied);
  await closeMenu(a);
  await b.goto(sUrl);
  await expect(b.getByTestId("friends-link")).toContainText("Anna Muster wants to be friends");
  await shot(b, "friends-link");
  await b.getByRole("button", { name: "Add as a friend" }).click();
  await share(b);
  await expect(b.getByTestId("friends-online")).toContainText("Anna");
  await openMenu(a);
  await expect(a.getByTestId("friends-online")).toContainText("Ben");
  return [a, b];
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

/** Types a time for the open round of a race, in the normal timer (typing mode is on). */
async function typeRace(page: Page, sTime: string): Promise<void> {
  await expect(page.getByTestId("race-board")).toContainText("your turn", { timeout: N_LONG });
  const elField = page.getByRole("textbox", { name: "Enter time" });
  await elField.fill(sTime);
  await elField.press("Enter");
  await expect(page.getByTestId("race-board")).not.toContainText("your turn");
}

test("signed out there is no line, a friend link asks for the sign-in", async ({ page }) => {
  await openTimer(page);
  await expect(page.getByTestId("friends-bar")).toHaveCount(0);
  // No fade-in: its half-way colours are no finding.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?friend=abcdefghijkl");
  await expect(page.getByTestId("friends-sign-in").getByRole("button", { name: "Sign in with WCA" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations).toEqual([]);
});

test("friends see solves and PBs, react, hide, and race each other", async ({ browser }) => {
  test.skip(!bDb, S_NEEDS_DB);
  test.setTimeout(200_000);
  const [a, b] = await twoFriends(browser);

  // Anna solves with her timer: Ben sees it running, then the time.
  await closeMenu(a);
  await expect(a.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: N_LONG });
  await pointer(a, "pointerdown");
  await expectPhase(a, "ready");
  await pointer(a, "pointerup");
  await expect(b.getByTestId("friends-online")).toContainText(/Anna 3x3\s*\d+\.\d$/);
  await pointer(a, "pointerdown");
  await pointer(a, "pointerup");
  await expect(b.getByTestId("friends-online")).toContainText(/\d\.\d\d\d$/);
  await a.keyboard.press("Backspace");

  // Five solves to have a best, then a PB: Ben sees it on his timer and reacts to it.
  for (const s of ["15.00", "14.50", "15.20", "14.80", "15.10"]) await typeOwn(a, s);
  await expect(a.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: N_LONG });
  const sScramble = (await a.getByTestId("scramble").textContent()) ?? "";
  await typeOwn(a, "12.34");
  await expect(b.getByTestId("friends-online")).toContainText("12.34");
  // A wrong stop, deleted right away: nobody hears of it. The real PB is told after 30 s.
  await typeOwn(a, "7.50");
  await expect(b.getByTestId("friends-online")).toContainText("7.50");
  await expect(b.getByTestId("play-feed")).not.toContainText("12.34");
  // The timer takes the key, the typing field does not.
  await setSetting(a, "Timer Mode", "Timer");
  await a.keyboard.press("Backspace");
  await expect(b.getByTestId("friends-online")).not.toContainText("7.50", { timeout: N_LONG });
  await closeMenu(b);
  await expect(b.getByTestId("friends-note")).toContainText(/Anna.*12\.34/, { timeout: 45_000 });
  await shot(b, "friends-pb");
  await openMenu(b);
  await expect(b.getByTestId("play-feed")).toContainText("12.34");
  await expect(b.getByTestId("play-feed")).not.toContainText("7.50");
  // A flame for the PB, taken back and given again; Anna sees it.
  const elFlame = b.getByTestId("play-feed").getByRole("button", { name: /^Flame for Anna/ }).last();
  await elFlame.click();
  await expect(b.getByTestId("play-feed")).toContainText("Flame from you");
  await elFlame.click();
  await expect(b.getByTestId("play-feed")).not.toContainText("Flame from you");
  await elFlame.click();
  await expect(elFlame).toHaveAccessibleName("Flame for Anna, 1 flame");
  await openMenu(a);
  await expect(a.getByTestId("play-feed").getByRole("img", { name: "1 flame" })).toBeVisible();
  await expect(a.getByTestId("play-feed")).toContainText("Flame from Ben");
  await closeMenu(a);
  // Nobody writes to all friends at once (user decision 2027-01-01); chats are their own test.
  await expect(b.getByTestId("friends-menu").getByRole("textbox")).toHaveCount(0);

  // Ben looks at Anna: her times, newest first, with the averages of her session; the comparison is folded away.
  await b.getByTestId("friends-online").getByRole("button", { name: /Anna/ }).click();
  const elTimes = b.getByTestId("friends-times");
  await expect(elTimes.getByRole("columnheader")).toHaveText(["Time", "AO5", "AO12"]);
  await expect(elTimes.getByRole("row").nth(1)).toHaveText(/^12\.340( PB)?14\.800-$/);
  await expect(elTimes.getByRole("row").nth(6)).toHaveText(/^15\.000--$/);
  await elTimes.getByText("12.340").click();
  await expect(b.getByTestId("friends-scramble")).toHaveText(sScramble);
  await shot(b, "friends-person");
  await closeMenu(b);

  // Anna hides: Ben only sees her name, and she still sees him.
  await openMenu(a);
  await a.getByRole("button", { name: "Settings", exact: true }).click();
  await a.getByRole("button", { name: "Hidden", exact: true }).click();
  await expect(a.getByTestId("friends-activity")).toContainText("They see only your name");
  await shot(a, "friends-hidden");
  await openMenu(b);
  await expect(b.getByTestId("friends-menu")).toContainText("Nobody is online right now");
  await expect(b.getByTestId("play-feed")).not.toContainText("12.34");
  await a.getByRole("button", { name: "Visible", exact: true }).click();
  await a.getByRole("dialog", { name: "Friends settings" }).getByRole("button", { name: "Close" }).click();
  await expect(b.getByTestId("friends-online")).toContainText("Anna");

  // A race without a limit, fair by the own mean. Ben has too few solves, so he types his usual time.
  await closeMenu(a);
  await closeMenu(b);
  for (const page of [a, b]) await setSetting(page, "Timer Mode", "Typing");
  const sOwnA = (await a.getByTestId("scramble").textContent()) ?? "";
  await openMenu(a);
  await a.getByRole("button", { name: "Start a race" }).click();
  await a.getByRole("button", { name: "No limit" }).click();
  await expect(a.getByLabel("Solve in")).toHaveText(/Session 1/);
  await a.getByRole("button", { name: "Ask them" }).click();
  // Until Ben answers the own solves go on.
  await expect(a.getByTestId("race-board")).toContainText(/Ben\s*asked/);
  await expect(a.getByTestId("scramble")).toHaveText(sOwnA);
  await shot(a, "friends-race-wait");
  await expect(b.getByTestId("friends-note")).toContainText("Anna challenges you: 3x3, no limit", { timeout: N_LONG });
  await shot(b, "friends-challenge");
  await openMenu(b);
  await b.getByLabel("Solve in").selectOption({ label: "Temporary session" });
  await shot(b, "friends-offer");
  await b.getByRole("button", { name: "Accept" }).click();
  await b.getByLabel(/Your usual 3x3 time/).fill("20.00");
  await b.getByRole("button", { name: "Join", exact: true }).click();
  // Everybody asked is in: it starts by itself, after a countdown.
  await expect(b.getByTestId("race-wait")).toHaveText(/^Race starts in \d s$/);
  await expect(a.getByTestId("race-board")).toContainText("your turn", { timeout: N_LONG });
  await expect(b.getByTestId("race-board")).toContainText("your turn", { timeout: N_LONG });
  await expect(b.getByTestId("session-pill")).toContainText("Race 3x3");
  const sRace = (await a.getByTestId("scramble").textContent()) ?? "";
  expect(sRace).not.toBe(sOwnA);
  await expect(b.getByTestId("scramble")).toHaveText(sRace);
  await shot(a, "friends-race-turn");
  await typeRace(b, "18.00");
  await expect(b.getByTestId("race-note")).toHaveText("Waiting for Anna");
  await expect(b.getByTestId("race-wait")).toBeVisible();
  // Another tab: the race goes on, a dot says whose turn it is.
  await a.getByRole("link", { name: "Stats" }).click();
  await expect(a.getByTestId("nav-race-dot")).toBeVisible();
  await a.getByRole("link", { name: /^Timer/ }).click();
  await typeRace(a, "14.00");
  await expect(a.getByTestId("race-note")).toContainText("Ben wins the round");
  await expect(b.getByTestId("race-note")).toContainText("You win the round");
  await shot(b, "friends-race-round");
  await a.getByTestId("race-board").click();
  await expect(a.getByTestId("race-people").getByTestId("race-results")).toContainText("18.00");
  await a.getByRole("button", { name: "Stop race" }).click();
  // The last solve can still get a penalty: with a DNF for Ben the round is Anna's.
  await expect(b.getByTestId("race-wait")).toHaveText(/^Final in \d+ s$/);
  await expect(b.getByTestId("race-note")).toContainText("You win");
  await shot(b, "friends-race-final");
  await b.getByRole("button", { name: "DNF", exact: true }).click();
  await expect(b.getByTestId("race-note")).toContainText("Anna wins");
  // On a phone the DNF key itself takes it back, a computer has the penalty bar.
  await b.getByRole("button", { name: (await b.getByTestId("typing-pad").isVisible()) ? "DNF" : "OK", exact: true }).click();
  await expect(b.getByTestId("race-note")).toContainText("You win");
  // All times of the round, the own one first.
  await expect(a.getByRole("dialog", { name: "Ben wins" })).toBeVisible({ timeout: 20_000 });
  await expect(b.getByRole("dialog", { name: "You win" })).toBeVisible({ timeout: 20_000 });
  await expect(a.getByTestId("race-results").getByRole("row").nth(1)).toContainText(/14\.00.*18\.00/);
  await expect(b.getByTestId("race-results").getByRole("row").nth(1)).toContainText(/18\.00.*14\.00/);
  // Ben raced in a temporary session: his solve moves to the normal one.
  await shot(b, "friends-race-results");
  await expect(a.getByTestId("race-temporary")).toHaveCount(0);
  await b.getByRole("button", { name: "Move to Session 1" }).click();
  await expect(b.getByText("Moved to Session 1.")).toBeVisible();
  for (const page of [a, b]) {
    await page.locator("dialog[open]").getByRole("button", { name: "Close" }).click();
    await expect(page.getByTestId("race-board")).toHaveCount(0);
  }
  // The own scramble is back, and the own session.
  await expect(a.getByTestId("scramble")).toHaveText(sOwnA);
  await expect(b.getByTestId("session-pill")).toContainText("Session 1");
  await openMenu(a);
  await expect(a.getByTestId("play-feed")).toContainText("Ben won a race in 3x3, 2 people");

  // The race went into the own sessions.
  // By the tab bar: a reload would abort a poll for the friends, which WebKit logs as an error.
  await closeMenu(a);
  await a.getByRole("link", { name: "Times" }).click();
  await expect(a.getByText("14.00").first()).toBeVisible();
  await b.getByRole("link", { name: "Times" }).click();
  await expect(b.getByText("18.00").first()).toBeVisible();
  expect([...problems(a), ...problems(b)]).toEqual([]);
});

test("two friends write to each other, only the line says who, not what", async ({ browser }) => {
  test.skip(!bDb, S_NEEDS_DB);
  test.setTimeout(90_000);
  const [a, b] = await twoFriends(browser);
  await closeMenu(b);
  await a.getByTestId("friends-online").getByRole("button", { name: /Ben/ }).click();
  await a.getByRole("button", { name: "Message Ben" }).click();
  const chatOf = (page: Page) => page.getByTestId("friends-chat");
  await expect(chatOf(a)).toContainText("No messages yet");
  await chatOf(a).getByRole("textbox", { name: "Message" }).fill("race tonight?");
  await chatOf(a).getByRole("textbox", { name: "Message" }).press("Enter");
  await expect(chatOf(a).getByRole("listitem")).toContainText("You: race tonight?");
  await expect(chatOf(a).getByRole("textbox")).toHaveValue("");

  await expect(b.getByTestId("friends-note")).toHaveText("Anna wrote to you", { timeout: N_LONG });
  await expect(b.getByTestId("friends-bar").getByRole("button", { name: /1 new message/ })).toBeVisible();
  await shot(b, "friends-wrote");
  await openMenu(b);
  await b.getByRole("button", { name: /^Chats/ }).click();
  await b.getByTestId("friends-chats").getByRole("button", { name: /Anna/ }).click();
  await expect(chatOf(b)).toContainText("race tonight?");
  // With a broken connection the text stays and goes out with the next try.
  // In the page itself: in WebKit the service worker sends requests past b.route.
  await b.evaluate(() => {
    const real = window.fetch;
    window.fetch = (input, init) => ((window as { bCut?: boolean }).bCut && String(input).includes("/api/friends") ? Promise.reject(new TypeError("cut")) : real(input, init));
    Object.assign(window, { bCut: true });
  });
  await chatOf(b).getByRole("textbox").fill("yes!");
  await chatOf(b).getByRole("button", { name: "Send" }).click();
  await expect(chatOf(b).getByRole("alert")).toHaveText("Not sent. Try again.");
  await expect(chatOf(b).getByRole("textbox")).toHaveValue("yes!");
  await b.evaluate(() => Object.assign(window, { bCut: false }));
  await chatOf(b).getByRole("button", { name: "Send" }).click();
  // Anna's chat is open: it comes by itself.
  await expect(chatOf(a).getByRole("listitem")).toHaveCount(2);
  await expect(chatOf(a)).toContainText("yes!");
  // Back to the list, then out.
  await b.getByRole("dialog", { name: "Anna Muster" }).getByRole("button", { name: "Close" }).click();
  await expect(b.getByTestId("friends-chats")).toContainText("You: yes!");
  await closeMenu(b);
  await expect(b.getByTestId("friends-unread")).toHaveCount(0);
  expect(problems(a)).toEqual([]);
});

test("another scramble type is named to friends and never gives them a PB", async ({ browser }) => {
  test.skip(!bDb, S_NEEDS_DB);
  test.setTimeout(150_000);
  const [a, b] = await twoFriends(browser);
  await closeMenu(a);
  const pickType = async (sName: RegExp, sShown: string) => {
    await a.getByRole("button", { name: /^Scramble type:/ }).click();
    await a.getByTestId("scramble-type-sheet").getByRole("button", { name: sName }).click();
    await a.getByRole("button", { name: "Switch this session" }).click();
    // Saved, before the page is left.
    await expect(a.getByRole("button", { name: /^Scramble type:/ })).toHaveAccessibleName(`Scramble type: ${sShown}. Change`);
  };
  for (const s of ["15.00", "14.50", "15.20", "14.80", "15.10"]) await typeOwn(a, s);
  await pickType(/^PLL/, "PLL");
  await typeOwn(a, "8.00");
  const elOnline = b.getByTestId("friends-online");
  await expect(elOnline).toContainText(/Anna 3x3\s*PLL\s*8\.000$/);
  await shot(b, "friends-type");
  await elOnline.getByRole("button", { name: /Anna/ }).click();
  await expect(b.getByTestId("friends-person")).toContainText("Online, 3x3, PLL");
  // Only the PLL time, and no PB of WCA scrambles beside it.
  await expect(b.getByTestId("friends-times").getByRole("row")).toHaveCount(2);
  await expect(b.getByTestId("friends-person")).not.toContainText("PB");
  await shot(b, "friends-type-person");

  // Back on WCA, a PLL scramble done again stays a PLL one.
  await pickType(/^Random state/, "WCA");
  await a.goto("/times");
  await a.getByText("8.000").first().click();
  await a.getByRole("button", { name: "Redo scramble" }).click();
  await typeOwn(a, "8.10");
  // The PB with a WCA scramble afterwards is told, the two before it were not.
  await typeOwn(a, "12.34");
  await expect(b.getByTestId("friends-times").getByRole("row").nth(1)).toContainText("12.340");
  await expect(b.getByTestId("friends-person")).toContainText(/3x3 [\s\S]*12\.340/, { timeout: 60_000 });
  await closeMenu(b);
  await openMenu(b);
  await expect(b.getByTestId("play-feed")).toContainText("12.34");
  await expect(b.getByTestId("play-feed")).not.toContainText(/8\.[01]0/);
  expect([...problems(a), ...problems(b)]).toEqual([]);
});

test("one tap invites into a Battle royale, the friend walks in without a code", async ({ browser }) => {
  test.skip(!bDb, S_NEEDS_DB);
  test.setTimeout(90_000);
  const [a, b] = await twoFriends(browser);
  await closeMenu(b);
  await a.getByRole("button", { name: "Invite", exact: true }).click();
  await a.getByRole("button", { name: "Invite Ben" }).click();
  await expect(a.getByRole("dialog", { name: "Invite friends" }).getByTestId("friends-asked")).toContainText("Ben asked");
  await shot(a, "friends-invited");
  await expect(b.getByTestId("friends-note")).toContainText("Anna invites you: Battle royale", { timeout: N_LONG });
  // Touches on the notice go to the timer.
  const hit = () =>
    b.getByTestId("friends-note").evaluate((el) => {
      const r = el.getBoundingClientRect();
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.getAttribute("data-testid");
    });
  // It slides out first.
  await expect.poll(hit).toBe("timer-surface");
  // A swipe up opens the menu, too.
  await swipe(b, "up");
  await b.getByTestId("friends-ask").getByRole("button", { name: "Join" }).click();
  await expect(b.getByTestId("play-room")).toBeVisible();
  await expect(a.getByRole("dialog", { name: "Invite friends" }).getByTestId("friends-asked")).toContainText("Ben is in");
  await a.getByRole("dialog", { name: "Invite friends" }).getByRole("button", { name: "Go in" }).click();
  await expect(a.getByTestId("play-room")).toContainText("Ben");
  await shot(a, "friends-royale");
  expect([...problems(a), ...problems(b)]).toEqual([]);
});
