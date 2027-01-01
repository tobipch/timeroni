import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { OPEN_PREFS, type ChatMessage, type FriendsState } from "@/lib/friends/protocol";
import type { PgGame, PgMember, PgState } from "@/lib/play/protocol";
import { consoleProblems, createSession, expectPhase, openTimer, pointer, swipe } from "./helpers";

/* The friends, a race and a full Battle royale with a faked server: they fit on small and wide screens and pass WCAG A/AA. */

// The service worker would pass the API calls on past page.route (WebKit).
test.use({ serviceWorkers: "block" });

const S_ME = "e2ePlayer00000000001";
const A_NAMES = ["Tobi", "Anna", "Luca", "Mia", "Christoph Alexander", "Ben", "Noemi", "Jan", "Alexandra"];
const A_EVENTS = ["333", "333", "444", null, "333oh", "minx", "222", "sq1", "333"];
const S_SCRAMBLE = "R2 U' F2 D L2 B2 U2 R' F D2 L' U B2 R2 F' D";
const pid = (i: number): string => (i === 0 ? S_ME : `person-${i}`);

const members = (nNow: number): PgMember[] =>
  A_NAMES.map((name, i) => ({
    pid: pid(i),
    name,
    bActive: true,
    event: A_EVENTS[i] ?? null,
    best: 8000 + i * 900,
    log: Array.from({ length: 11 }, (_, k) => ({ id: `solve-${i}-${k}`, ms: 9000 + i * 1100 + ((k * 731) % 2600), pen: k === 4 ? "dnf" : k === 7 ? "plus2" : "none", bPb: k === 9 })),
    sScramble: S_SCRAMBLE,
    nStartedAt: i === 1 ? nNow - 7300 : null,
  }));

function state(patch: Partial<PgState> = {}): PgState {
  const nNow = Date.now();
  const who = (i: number) => ({ pid: pid(i), name: A_NAMES[i] ?? "" });
  return {
    code: "KXRT",
    kind: "race",
    nVersion: nNow,
    nNow,
    members: members(nNow),
    game: null,
    rounds: [
      { k: "sys", n: 1, ...who(1), text: "is here" },
      { k: "win", n: 2, ...who(2), id: "game-0", text: "won the race in 3x3, 2 people" },
      { k: "pb", n: 3, ...who(3), id: "pb-000001", event: "333", pbs: [{ kind: "single", ms: 9120, before: 9870 }] },
      { k: "re", n: 4, ...who(1), id: "pb-000001", word: "Wow" },
      { k: "win", n: 5, ...who(1), id: "game-1", text: "won the race in 3x3, 4 people" },
    ],
    ...patch,
  };
}

function game(patch: Partial<PgGame> = {}): PgGame {
  const players = A_NAMES.slice(0, 8).map((name, i) => ({ pid: pid(i), name, base: { ms: 10_000 + i * 1500, src: "month" as const }, nHearts: i === 7 ? 0 : 3 - (i % 3), nPoints: i, nOut: i === 7 ? 3 : 0, bLeft: false }));
  const res = Object.fromEntries(players.slice(0, 7).map((p, i) => [p.pid, { id: `res-${i}-00`, ms: 9900 + i * 1600, pen: "none" as const }]));
  return { nId: 4, type: "royale", by: pid(1), event: "333", n: 3, fair: "month", st: "result", aAsked: [], aNo: [], players, nRound: 5, cur: { scramble: S_SCRAMBLE, res, bDone: true }, aRounds: [], sNext: null, nUntil: Date.now() + 60_000, bLast: false, bStopped: false, aDone: Object.keys(res), ...patch };
}

const N_MIN = 60_000;
const M_NUMBERS = { single: 8120, ao5: 9870, month: 10_430, official: 10_120 };
const message = (n: number, bMine: boolean, text: string): ChatMessage => ({ n, id: `message-${n}`, bMine, text, at: Date.now() - (5 - n) * 9 * N_MIN });
/** Eight people online, two away, one who keeps it private, a request. */
function friends(patch: Partial<FriendsState> = {}): FriendsState {
  const nNow = Date.now();
  const aPeople = members(nNow).slice(1);
  const entry = (n: number, i: number, data: object) => ({ at: nNow - (9 - n) * 7 * N_MIN, entry: { n, pid: i === 0 ? S_ME : pid(i), name: A_NAMES[i] ?? "", ...data } }) as FriendsState["feed"][number];
  const away = { bHidden: false, bAsks: true, bBlind: false, bOnline: false, doing: null, nStartedAt: null };
  return {
    nNow,
    sMe: S_ME,
    sCode: "abcdefghijkl",
    prefs: OPEN_PREFS,
    friends: [
      ...aPeople.map((m, i) => ({ ...away, id: m.pid, name: m.name.includes(" ") ? m.name : `${m.name} Muster`, bOnline: true, nSeenAt: nNow, nStartedAt: m.nStartedAt, doing: { event: m.event as "333" | null, type: i === 0 ? "pll" : i === 1 ? "domino" : "", best: m.best, log: m.log.map((s, k) => ({ ...s, aAvg: [k < 4 ? null : s.ms + 312.4, k === 10 ? "dnf" as const : null], scramble: k === 8 ? null : S_SCRAMBLE })), aStats: ["ao5", "ao12"], scramble: null, room: i === 4 ? { kind: "royale" as const, code: "KXRT" } : i === 5 ? { kind: "race" as const, code: "RUFF" } : null } })),
      { ...away, id: "person-20", name: "Lea Koch", nSeenAt: nNow - 200 * N_MIN },
      { ...away, id: "person-21", name: "Nils Frei", bHidden: true, nSeenAt: null },
    ],
    aRequests: [{ id: "person-30", name: "Sara Keller" }],
    asked: [],
    asksIn: [],
    asksOut: [],
    chats: [
      { id: "person-3", last: message(4, false, "see you on Saturday in Zurich, I bring the 7x7"), nUnread: 2 },
      { id: "person-4", last: message(2, true, "ok"), nUnread: 0 },
    ],
    messages: [message(1, false, "are you going to the competition on Saturday?"), message(2, true, "yes! my first one with 7x7"), message(3, false, "https://example.com/" + "long".repeat(30)), message(4, false, "see you on Saturday in Zurich, I bring the 7x7")],
    feed: [
      entry(1, 2, { k: "win", id: "game-000", text: "won a race in OH, 2 people" }),
      entry(2, 3, { k: "pb", id: "pb-000001", event: "333", pbs: [{ kind: "single", ms: 9120, before: 9870 }] }),
      entry(3, 1, { k: "re", id: "pb-000001", word: "Wow" }),
      entry(4, 1, { k: "win", id: "game-001", text: "won a race in 3x3, 4 people" }),
      entry(5, 0, { k: "pb", id: "pb-000009", event: "333", pbs: [{ kind: "ao5", ms: 11_230, before: 11_870 }] }),
    ],
    numbers: Object.fromEntries(aPeople.map((m, i) => [m.pid, { events: { "333": { ...M_NUMBERS, ao5: M_NUMBERS.ao5 + i * 840 }, "222": { ...M_NUMBERS, single: 2100 + i } }, aWeek: [20, 0, 45, 80, 12, 33, 51] }])),
    ...patch,
  };
}

/** PBs with 0 to 9 flames, the last one also from this person, and an own PB. */
function flames(): FriendsState {
  const base = friends();
  const nAt = base.nNow - 20 * N_MIN;
  const aFriends = base.friends.filter((f) => !f.bHidden);
  const aFeed: FriendsState["feed"] = [];
  const add = (data: object) => aFeed.push({ at: nAt, entry: { n: 100 + aFeed.length, ...data } as FriendsState["feed"][number]["entry"] });
  for (let nFlames = 0; nFlames <= 9; nFlames++) {
    const bOwn = nFlames === 6;
    const owner = bOwn ? { id: S_ME, name: "Tobi" } : aFriends[nFlames % aFriends.length]!;
    const id = `pb-flames-${nFlames}`;
    add({ k: "pb", pid: owner.id, name: owner.name, id, event: "333", pbs: [{ kind: "single", ms: 9990 - nFlames * 110, before: 10_500 }] });
    const aFrom = [...(bOwn ? [] : [{ id: S_ME, name: "Tobi" }]), ...aFriends.filter((f) => f.id !== owner.id), { id: "person-21", name: "Nils Frei" }].slice(nFlames === 1 ? 1 : 0);
    for (const f of aFrom.slice(0, nFlames)) add({ k: "re", pid: f.id, name: f.name, id, word: "Flame" });
  }
  return { ...base, feed: aFeed };
}

/** A signed-in device with faked servers. */
async function signedIn(page: Page): Promise<void> {
  await page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: { id: S_ME, name: "Tobi Muster", image: null, wcaId: null } } }));
  await page.route("**/api/sync", (route) => route.fulfill({ status: 503, json: { error: "unavailable" } }));
}

/** The timer with friends; the returned function changes what the server answers from then on. */
async function openFriends(page: Page, first: () => FriendsState): Promise<(next: () => FriendsState) => void> {
  let answer = first;
  await signedIn(page);
  await page.route("**/api/friends", (route) => {
    const { nSince } = route.request().postDataJSON() as { nSince: number };
    const state = answer();
    return route.fulfill({ json: { ...state, feed: state.feed.filter((f) => f.entry.n > nSince) } });
  });
  await openTimer(page);
  await expect(page.getByTestId("friends-bar").getByRole("button", { name: /8 online/ })).toBeVisible();
  await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  return (next) => (answer = next);
}

/** Battle royale in a joined room. */
async function openRoyale(page: Page, first: () => PgState): Promise<(next: () => PgState) => void> {
  const show = await fakeRoom(page, first);
  await signedIn(page);
  await openTimer(page);
  const identity = { pid: S_ME, token: "e2eToken000000000000000000000000000001", name: "Tobi", room: "KXRT" };
  await page.evaluate((sValue) => localStorage.setItem("timeroni.royale.v1", sValue), JSON.stringify(identity));
  await page.goto("/tools?tool=royale");
  await expect(page.getByTestId("play-room")).toBeVisible();
  return show;
}
async function fakeRoom(page: Page, first: () => PgState): Promise<(next: () => PgState) => void> {
  let answer = first;
  await page.route("**/api/play", (route) => {
    const { pid: sPid } = route.request().postDataJSON() as { pid: string };
    // The device made its own id: it is the person of these rooms.
    return route.fulfill({ contentType: "application/json", body: JSON.stringify({ bUnchanged: false, state: answer() }).replaceAll(S_ME, sPid) });
  });
  return (next) => (answer = next);
}

const withPb = (): FriendsState => {
  const now = friends();
  return { ...now, feed: [...now.feed, { at: now.nNow, entry: { k: "pb", n: 6, pid: pid(4), name: "Christoph Alexander", id: "pb-000002", event: "333oh", pbs: [{ kind: "single", ms: 14_120, before: 15_870 }, { kind: "ao5", ms: 16_020, before: 16_100 }] } }] };
};
const openMenu = (page: Page) => page.getByTestId("friends-bar").getByRole("button").click();

const shot = async (page: Page, sName: string): Promise<void> => {
  if (process.env.PLAY_SHOTS) await page.screenshot({ path: `${process.env.PLAY_SHOTS}/${sName}.png` });
};
const overflow = (page: Page, sTestId: string) => page.getByTestId(sTestId).evaluate((el) => ({ nOver: Math.max(0, el.scrollHeight - el.clientHeight), nWide: el.scrollWidth - el.clientWidth }));

for (const [nWidth, nHeight] of [
  [360, 640],
  [390, 780],
  [900, 700],
  [1280, 800],
] as const) {
  test(`the friends and a full royale fit on ${nWidth} x ${nHeight}`, async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith("desktop") && nWidth >= 900, "wide screens on the desktop project only");
    await page.setViewportSize({ width: nWidth, height: nHeight });
    await openTimer(page);
    const nTimeY = (await page.getByTestId("time").boundingBox())?.y;
    const show = await openFriends(page, () => friends());
    await shot(page, `fit-${nWidth}-rest`);
    show(withPb);
    await openMenu(page);
    await expect(page.getByTestId("play-feed")).toContainText("14.120");
    await expect(page.getByTestId("friends-online").getByRole("listitem")).toHaveCount(8);
    await shot(page, `fit-${nWidth}-menu`);
    await expect(page.getByTestId("play-feed").getByRole("textbox")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^All friends ?1 request$/ })).toBeInViewport({ ratio: 1 });
    expect(await overflow(page, "friends-menu")).toEqual({ nOver: 0, nWide: 0 });
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page.getByTestId("friends-menu")).toHaveCount(0);
    // A notice on the line: whole, above the scramble, and the time stays where it always is.
    show(() => ({ ...friends(), asksIn: [{ id: pid(4), name: "Christoph Alexander", kind: "race", code: "ABCD", race: { event: "333", n: 3, fair: "month" }, answer: "", at: Date.now() }] }));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByTestId("friends-note")).toContainText("Christoph challenges you: 3x3, first to 3");
    const [note, scramble] = await Promise.all([page.getByTestId("friends-note").boundingBox(), page.getByTestId("scramble").boundingBox()]);
    expect((note?.x ?? 0) + (note?.width ?? 0)).toBeLessThanOrEqual(nWidth - 16);
    expect((note?.y ?? 0) + (note?.height ?? 0)).toBeLessThanOrEqual(scramble?.y ?? 0);
    expect((await page.getByTestId("time").boundingBox())?.y).toBe(nTimeY);
    await shot(page, `fit-${nWidth}-note`);

    const showRoom = await openRoyale(page, () => state({ kind: "royale", game: game() }));
    // The one who loses the heart is in view, even at the end of the list.
    await expect(page.getByTestId("play-game").locator("[data-hit]")).toBeInViewport({ ratio: 0.9 });
    expect(await overflow(page, "royale")).toEqual({ nOver: 0, nWide: 0 });
    await shot(page, `fit-${nWidth}-royale`);
    showRoom(() => state({ kind: "royale", game: game({ st: "solve", cur: { scramble: S_SCRAMBLE, res: {}, bDone: false }, aDone: [pid(2)], nUntil: null }) }));
    await expect(page.getByTestId("play-timer")).toBeVisible();
    expect(await overflow(page, "royale")).toEqual({ nOver: 0, nWide: 0 });
    await shot(page, `fit-${nWidth}-round`);
    // The faked account has no sync behind it.
    expect(consoleProblems(page).filter((s) => !/sync/i.test(s))).toEqual([]);
  });
}

/** Starts a race; the server answers with the given room from then on. */
async function startRace(page: Page, first: () => PgState): Promise<(next: () => PgState) => void> {
  const show = await fakeRoom(page, first);
  await openMenu(page);
  await page.getByRole("button", { name: "Start a race" }).click();
  await page.getByRole("button", { name: "Real times" }).click();
  await page.getByRole("button", { name: "Ask them" }).click();
  await expect(page.getByTestId("race-board")).toBeVisible();
  return show;
}

const times = (n: number, sMove: string): string => Array(n).fill(sMove).join(" ");
const A_LONG = [
  ["3x3 on three lines", times(21, "R2"), 360, 640],
  ["4x4", times(46, "Rw2"), 390, 780],
  ["Megaminx", Array(7).fill(`${times(10, "R++")} U'`).join("\n"), 390, 780],
  ["7x7", times(100, "3Rw2"), 390, 844],
  ["7x7", times(100, "3Rw2"), 1280, 800],
] as const;
test("a race stands in the normal timer: the board above the scramble, the time in its place", async ({ page }) => {
  test.setTimeout(60_000);
  let sLong: string = S_SCRAMBLE;
  const next = (): PgState => state({ game: game({ type: "race", n: 0, nRound: 2, st: "solve", cur: { scramble: sLong, res: {}, bDone: false }, aDone: [], nUntil: null }) });
  await openFriends(page, () => friends());
  const nTimeY = (await page.getByTestId("time").boundingBox())?.y;
  await startRace(page, next);
  await expect(page.getByTestId("race-board")).toContainText(/You0your turn.*\+5/, { timeout: 15_000 });
  expect((await page.getByTestId("time").boundingBox())?.y).toBe(nTimeY);
  for (const [sName, sScramble, nWidth, nHeight] of A_LONG) {
    await page.setViewportSize({ width: nWidth, height: nHeight });
    sLong = sScramble;
    await expect(page.getByTestId("scramble")).toContainText(sScramble.slice(-11));
    await shot(page, `long-${sName.split(" ")[0]}-${nWidth}`);
    await expect(page.getByTestId("time")).toBeInViewport({ ratio: 1 });
    const [board, scramble] = await Promise.all([page.getByTestId("race-board").boundingBox(), page.getByTestId("scramble").boundingBox()]);
    expect((board?.x ?? 0) + (board?.width ?? 0), sName).toBeLessThanOrEqual(nWidth - 16);
    expect((board?.y ?? 0) + (board?.height ?? 0), sName).toBeLessThanOrEqual(scramble?.y ?? 0);
  }
  // No other scramble than the race's, and the way out is behind the board.
  await swipe(page, "right");
  await expect(page.getByTestId("scramble")).toContainText(sLong.slice(-11));
  // One attempt with the normal timer, then it waits for the others.
  await pointer(page, "pointerdown");
  await expectPhase(page, "ready");
  await pointer(page, "pointerup");
  await expectPhase(page, "running");
  await pointer(page, "pointerdown");
  await pointer(page, "pointerup");
  await expect(page.getByTestId("race-wait")).toHaveText("Next scramble when everyone is done");
  await pointer(page, "pointerdown");
  await page.waitForTimeout(700);
  await expectPhase(page, "result");
  await pointer(page, "pointerup");
  await page.getByTestId("race-board").click();
  await page.getByRole("button", { name: "Leave race" }).click();
  await page.getByRole("button", { name: "Leave now" }).click();
  await expect(page.getByTestId("race-board")).toHaveCount(0);
  await expect(page.getByTestId("scramble")).not.toContainText(sLong.slice(-11));
});

for (const colorScheme of ["dark", "light"] as const) {
  test(`rooms, notices and sheets have no WCAG A/AA violations (${colorScheme})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const aReport: string[] = [];
    const check = async (sWhere: string) => {
      await shot(page, `look-${colorScheme}-${sWhere}`);
      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      for (const v of result.violations) aReport.push(`${sWhere}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).slice(0, 4).join(" | ")}`);
    };
    const show = await openFriends(page, () => friends());
    await check("rest");
    await openMenu(page);
    await expect(page.getByTestId("friends-menu")).toBeVisible();
    await check("menu");
    const back = async (sName: string) => {
      const elSheet = page.getByRole("dialog", { name: sName, exact: true });
      await elSheet.getByRole("button", { name: "Close" }).click();
      await expect(elSheet).toHaveCount(0);
    };
    // Every number of flames up to nine.
    await show(() => flames());
    await expect(page.getByRole("button", { name: /9 flames$/ })).toBeVisible();
    expect((await overflow(page, "friends-menu")).nWide).toBe(0);
    await check("flames");
    await page.getByRole("button", { name: "Invite", exact: true }).click();
    await check("invite");
    await back("Invite friends");
    await page.getByRole("button", { name: /^All friends/ }).click();
    await check("all");
    await page.getByRole("button", { name: "Add a friend" }).click();
    await check("add");
    await back("Add a friend");
    await back("All friends");
    await page.getByRole("button", { name: /^Chats/ }).click();
    await expect(page.getByTestId("friends-chats").getByRole("button")).toHaveCount(10);
    await check("chats");
    await page.getByTestId("friends-chats").getByRole("button", { name: /^Mia/ }).click();
    await expect(page.getByTestId("friends-chat").getByRole("listitem")).toHaveCount(4);
    expect((await overflow(page, "friends-chat")).nWide).toBe(0);
    await check("chat");
    await back("Mia Muster");
    await back("Chats");
    await page.getByRole("button", { name: "Ranking" }).click();
    await expect(page.getByTestId("friends-ranking").getByRole("listitem")).not.toHaveCount(1);
    await check("ranking");
    await back("Ranking");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.getByTestId("friends-sessions")).toBeVisible();
    await check("activity");
    await back("Friends settings");
    await page.getByTestId("friends-online").getByRole("button", { name: /^Christoph/ }).click();
    const elPerson = page.getByTestId("friends-person");
    await expect(elPerson.getByTestId("friends-times").getByRole("columnheader")).toHaveText(["Time", "AO5", "AO12"]);
    // Newest first, with the averages after that solve.
    await expect(elPerson.getByTestId("friends-times").getByRole("row").nth(1)).toHaveText("15.51015.822DNF");
    await expect(elPerson.getByRole("table")).toHaveCount(1);
    await check("person");
    // A tap anywhere on a time shows its scramble, the next tap another one or none; not every time has one.
    await elPerson.getByText("15.822").click();
    await expect(elPerson.getByTestId("friends-scramble")).toHaveText(S_SCRAMBLE);
    await expect(elPerson.getByRole("button", { name: "15.510" })).toHaveAttribute("aria-expanded", "true");
    await elPerson.getByRole("button", { name: "14.779" }).click();
    await expect(elPerson.getByTestId("friends-scramble")).toHaveCount(1);
    await check("person-scramble");
    await elPerson.getByRole("button", { name: "14.779" }).click();
    await expect(elPerson.getByTestId("friends-scramble")).toHaveCount(0);
    await expect(elPerson.getByRole("button", { name: "14.048" })).toHaveCount(0);
    await elPerson.getByText("Christoph and you").click();
    await expect(elPerson.getByRole("table")).toHaveCount(2);
    await check("person-compare");
    await page.getByRole("button", { name: "Challenge Christoph" }).click();
    await check("race");
    await back("Start a race");
    await back("Christoph Alexander");
    const asks = { code: "ABCD", race: null, answer: "" as const, at: Date.now() };
    show(() => ({ ...friends(), asksIn: [{ ...asks, id: pid(7), name: "Jan Muster", kind: "race", race: { event: "333", n: 3, fair: "month" } }], asksOut: [{ ...asks, id: pid(3), name: "Mia Muster", kind: "royale" }] }));
    await expect(page.getByTestId("friends-ask")).toBeVisible({ timeout: 15_000 });
    await check("offer");
    show(() => ({ ...friends(), prefs: { ...OPEN_PREFS, hide: "on" } }));
    await expect(page.getByRole("button", { name: /^You are hidden/ })).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: /^You are hidden/ }).click();
    await check("hidden");
    await back("Friends settings");
    show(() => friends({ friends: [], prefs: null, feed: [] }));
    await expect(page.getByTestId("friends-first")).toBeVisible({ timeout: 15_000 });
    await check("first");
    show(() => friends({ friends: [], feed: [] }));
    await expect(page.getByTestId("friends-menu")).toContainText("No friends here yet", { timeout: 15_000 });
    await check("nobody");

    show(() => friends());
    await expect(page.getByTestId("friends-online")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Close" }).click();
    const race = (patch: Partial<PgGame>) => game({ type: "race", n: 0, ...patch });
    show(() => ({ ...friends(), asksOut: [{ ...asks, id: pid(1), name: "Anna Muster", kind: "race", code: "KXRT", answer: "yes" }, { ...asks, id: pid(3), name: "Mia Muster", kind: "race", code: "KXRT" }, { ...asks, id: pid(7), name: "Jan Muster", kind: "race", code: "KXRT", answer: "no" }] }));
    const showRoom = await startRace(page, () => state({ game: race({ st: "join", by: S_ME, nUntil: null, players: game().players.slice(0, 2) }) }));
    await expect(page.getByTestId("race-board")).toContainText(/Anna.*Mia\s*asked/);
    await check("race-join");
    showRoom(() => state({ game: race({}) }));
    await expect(page.getByTestId("race-note")).toContainText(/win/, { timeout: 15_000 });
    await check("race-result");
    await page.getByTestId("race-board").click();
    await expect(page.getByTestId("race-people")).toContainText("Christoph");
    await check("race-people");
    const aRounds = Array.from({ length: 12 }, (_, k) => ({ nRound: k + 1, res: Object.fromEntries(game().players.map((p, i) => [p.pid, { ms: 9500 + i * 1300 + ((k * 731) % 2600), pen: k === 3 && i === 1 ? ("dnf" as const) : ("none" as const) }])), aHit: [pid(k % 3)] }));
    showRoom(() => state({ game: race({ st: "end", bStopped: true, by: S_ME, nRound: 13, aRounds }) }));
    await expect(page.getByRole("button", { name: "Keep going" })).toBeVisible({ timeout: 15_000 });
    // Every round of everybody, right there; many people scroll inside the table.
    await expect(page.getByTestId("race-results").getByRole("row")).toHaveCount(16);
    await expect(page.getByTestId("race-results")).toContainText("DNF");
    await expect(page.getByRole("button", { name: "Keep going" })).toBeInViewport({ ratio: 1 });
    expect((await overflow(page, "race-end")).nWide).toBe(0);
    await check("race-end");
    await page.locator("dialog[open]").getByRole("button", { name: "Close" }).click();
    await expect(page.getByTestId("race-board")).toHaveCount(0);
    // And later, from the friends' menu (wide screens: the column is still there).
    if ((await page.getByRole("complementary", { name: "Friends" }).count()) === 0) await openMenu(page);
    await page.getByRole("button", { name: "Races", exact: true }).click();
    await expect(page.getByTestId("friends-races").getByRole("listitem")).toHaveCount(1);
    await check("races");
    await page.getByTestId("friends-races").getByRole("button").click();
    await expect(page.getByRole("dialog", { name: "Race in 3x3" }).getByTestId("race-results").getByRole("row")).toHaveCount(16);
    await check("race-past");
    expect(aReport).toEqual([]);
  });
}

test("sessions are shared all at once, per event or one by one, also from the Settings tab", async ({ page }) => {
  let prefs: unknown = OPEN_PREFS;
  await openFriends(page, () => friends());
  await page.unroute("**/api/friends");
  await page.route("**/api/friends", (route) => {
    const body = route.request().postDataJSON() as { action: string; prefs?: unknown };
    if (body.action === "prefs") prefs = body.prefs;
    return route.fulfill({ json: { ...friends({ feed: [] }), prefs } });
  });
  for (const [sName, sEvent] of [["Slow solves", "3x3"], ["Big cubes at home", "5x5"], ["One-handed", "OH"]] as const) await createSession(page, sName, "Standard", sEvent);
  await page.goto("/settings");
  await page.getByTestId("friends-row").scrollIntoViewIfNeeded();
  await shot(page, "sessions-row");
  await page.getByTestId("friends-row").click();
  const elSheet = page.getByRole("dialog", { name: "Friends settings" });
  const elPart = elSheet.getByTestId("friends-sessions");
  const all = elPart.getByRole("checkbox", { name: "All sessions", exact: true });
  const cubes = elPart.getByRole("checkbox", { name: "All 3x3 sessions" });
  const fresh = elPart.getByRole("switch", { name: /^New sessions/ });
  await expect(all).toBeChecked();

  // One event.
  await cubes.click();
  await expect(cubes).not.toBeChecked();
  await expect(all).toBeChecked({ indeterminate: true });
  await elPart.getByRole("button", { name: /^3x3/ }).click();
  await elPart.getByRole("switch", { name: "Slow solves" }).click();
  await expect(cubes).toBeChecked({ indeterminate: true });
  await fresh.scrollIntoViewIfNeeded();
  await shot(page, "sessions-some");

  // Everything: on, then off, the new ones too.
  await all.click();
  await expect(all).toBeChecked();
  await all.click();
  await expect(fresh).not.toBeChecked();
  await expect(elPart.getByRole("switch", { name: "One-handed" })).not.toBeChecked();
  await elPart.getByRole("switch", { name: "Slow solves" }).click();
  await expect.poll(() => (prefs as { aShared: string[] }).aShared.length).toBe(1);
  await elSheet.getByRole("button", { name: "Close" }).click();
  await expect(elSheet).toHaveCount(0);
  await expect(page.getByTestId("friends-menu")).toHaveCount(0);

  // As the server has it after a reload.
  await page.reload();
  await page.getByTestId("friends-row").click();
  await expect(cubes).toBeChecked({ indeterminate: true });
  await expect(fresh).not.toBeChecked();
  // The faked sync server always refuses, and this file blocks the service worker (WebKit logs that).
  expect(consoleProblems(page).filter((p) => !/sync|service worker/i.test(p))).toEqual([]);
});
