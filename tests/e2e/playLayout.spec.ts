import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { PgGame, PgMember, PgState } from "@/lib/play/protocol";
import { consoleProblems, openTimer } from "./helpers";

/* Full Playground and Battle royale rooms with a faked server: they fit on small and wide screens and pass WCAG A/AA. */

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
    log: Array.from({ length: 11 }, (_, k) => ({ id: `s-${i}-${k}`, ms: 9000 + i * 1100 + ((k * 731) % 2600), pen: k === 4 ? "dnf" : k === 7 ? "plus2" : "none", bPb: k === 9 })),
    sScramble: S_SCRAMBLE,
    nStartedAt: i === 1 ? nNow - 7300 : null,
  }));

function state(patch: Partial<PgState> = {}): PgState {
  const nNow = Date.now();
  const who = (i: number) => ({ pid: pid(i), name: A_NAMES[i] ?? "" });
  return {
    code: "KXRT",
    kind: "playground",
    nVersion: nNow,
    nNow,
    members: members(nNow),
    game: null,
    rounds: [
      { k: "sys", n: 1, ...who(1), text: "opened the Playground" },
      { k: "msg", n: 2, ...who(2), id: "msg-00001", text: "one-handed only today, my left hand needs it more than ever before" },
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
  return { nId: 4, type: "royale", by: pid(1), event: "333", n: 3, fair: "month", st: "result", aAsked: [], aNo: [], players, nRound: 5, cur: { scramble: S_SCRAMBLE, res, bDone: true }, sNext: null, nUntil: Date.now() + 60_000, bLast: false, bStopped: false, aDone: Object.keys(res), ...patch };
}

/** Opens the timer or the tool in a joined room; `show` changes what the server answers from then on. */
async function openRoom(page: Page, kind: "playground" | "royale", first: () => PgState): Promise<(next: () => PgState) => void> {
  let answer = first;
  await page.route("**/api/play", (route) => {
    const { action } = route.request().postDataJSON() as { action: string };
    return route.fulfill({ json: action === "rooms" ? { rooms: [{ code: "KXRT", names: ["Anna", "Mia", "Ben", "Luca", "Jan"], nClosesAt: null }, { code: "RUFF", names: [], nClosesAt: Date.now() + 9 * 3_600_000 }], nNow: Date.now() } : { bUnchanged: false, state: answer() } });
  });
  await page.route("**/api/account", (route) => route.fulfill({ json: { bConfigured: true, user: { id: "u1", name: "Tobi Muster", image: null, wcaId: null } } }));
  await page.route("**/api/sync", (route) => route.fulfill({ status: 503, json: { error: "unavailable" } }));
  await openTimer(page);
  const identity = { pid: S_ME, token: "e2eToken000000000000000000000000000001", name: "Tobi", room: "KXRT", aRooms: ["KXRT", "RUFF"] };
  await page.evaluate(([sKey, sValue]) => localStorage.setItem(sKey, sValue), [`timeroni.${kind}.v1`, JSON.stringify(identity)] as const);
  if (kind === "playground") {
    // As after a reload: back into the room.
    await page.evaluate(() => localStorage.setItem("timeroni.playground.on", String(Date.now())));
    await page.goto("/");
    await expect(page.getByTestId("timer-root")).toHaveAttribute("data-playground");
    await expect(page.getByTestId("scramble")).not.toHaveText(/Generating/, { timeout: 20_000 });
  } else {
    await page.goto("/tools?tool=royale");
    await expect(page.getByTestId("play-room")).toBeVisible();
  }
  return (next) => (answer = next);
}

const withPb = (): PgState => {
  const now = state();
  return { ...now, rounds: [...now.rounds, { k: "pb", n: 6, pid: pid(4), name: "Christoph Alexander", id: "pb-000002", event: "333oh", pbs: [{ kind: "single", ms: 14_120, before: 15_870 }, { kind: "ao5", ms: 16_020, before: 16_100 }] }] };
};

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
  test(`a full Playground and a royale fit on ${nWidth} x ${nHeight}`, async ({ page }, testInfo) => {
    test.skip(!testInfo.project.name.startsWith("desktop") && nWidth >= 900, "wide screens on the desktop project only");
    await page.setViewportSize({ width: nWidth, height: nHeight });
    await openTimer(page);
    const nTimeY = (await page.getByTestId("time").boundingBox())?.y;
    const showOwn = await openRoom(page, "playground", () => state());
    await shot(page, `fit-${nWidth}-rest`);
    showOwn(withPb);
    if (nWidth < 1024) {
      await expect(page.getByTestId("pg-note")).toHaveText("Christoph AlexanderOH PB14.120");
      const [note, scramble] = await Promise.all([page.getByTestId("pg-note").boundingBox(), page.getByTestId("scramble").boundingBox()]);
      expect((note?.x ?? 0) + (note?.width ?? 0)).toBeLessThanOrEqual(nWidth - 16);
      expect((note?.y ?? 0) + (note?.height ?? 0)).toBeLessThanOrEqual(scramble?.y ?? 0);
      // The line takes no space from the timer: the time stays where it always is.
      expect((await page.getByTestId("time").boundingBox())?.y).toBe(nTimeY);
      await shot(page, `fit-${nWidth}-pb`);
      await page.getByTestId("pg-bar").getByRole("button").click();
    }
    await expect(page.getByTestId("play-people").getByRole("listitem")).toHaveCount(8);
    await expect(page.getByTestId("play-feed").getByRole("textbox")).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Leave the room" })).toBeInViewport({ ratio: 1 });
    expect(await overflow(page, "pg-overview")).toEqual({ nOver: 0, nWide: 0 });
    await shot(page, `fit-${nWidth}-overview`);
    await page.unrouteAll();
    const show = await openRoom(page, "royale", () => state({ kind: "royale", game: game() }));
    // The one who loses the heart is in view, even at the end of the list.
    await expect(page.getByTestId("play-game").locator("[data-hit]")).toBeInViewport({ ratio: 0.9 });
    expect(await overflow(page, "royale")).toEqual({ nOver: 0, nWide: 0 });
    await shot(page, `fit-${nWidth}-royale`);
    show(() => state({ kind: "royale", game: game({ st: "solve", cur: { scramble: S_SCRAMBLE, res: {}, bDone: false }, aDone: [pid(2)], nUntil: null }) }));
    await expect(page.getByTestId("play-timer")).toBeVisible();
    expect(await overflow(page, "royale")).toEqual({ nOver: 0, nWide: 0 });
    await shot(page, `fit-${nWidth}-round`);
    // The faked account has no sync behind it.
    expect(consoleProblems(page).filter((s) => !/sync/i.test(s))).toEqual([]);
  });
}

const times = (n: number, sMove: string): string => Array(n).fill(sMove).join(" ");
const A_LONG = [
  ["3x3 on three lines", times(21, "R2"), 360, 640],
  ["4x4", times(46, "Rw2"), 390, 780],
  ["Megaminx", Array(7).fill(`${times(10, "R++")} U'`).join("\n"), 390, 780],
  ["7x7", times(100, "3Rw2"), 390, 844],
  ["7x7", times(100, "3Rw2"), 1280, 800],
] as const;
test("long scrambles take their space from the list, the time stays in view", async ({ page }) => {
  let sLong: string = S_SCRAMBLE;
  const show = await openRoom(page, "playground", () => state({ game: game({ type: "race", n: 0, st: "solve", cur: { scramble: sLong, res: {}, bDone: false }, aDone: [], nUntil: null }) }));
  const next = (): PgState => state({ game: game({ type: "race", n: 0, st: "solve", cur: { scramble: sLong, res: {}, bDone: false }, aDone: [], nUntil: null }) });
  show(next);
  for (const [sName, sScramble, nWidth, nHeight] of A_LONG) {
    await page.setViewportSize({ width: nWidth, height: nHeight });
    sLong = sScramble;
    await expect(page.getByTestId("play-scramble")).toContainText(sScramble.slice(-11));
    await shot(page, `long-${sName.split(" ")[0]}-${nWidth}`);
    expect({ sName, nWidth, ...(await overflow(page, "playground-race")) }).toEqual({ sName, nWidth, nOver: 0, nWide: 0 });
    await expect(page.getByTestId("play-time")).toBeInViewport({ ratio: 1 });
    // Nothing runs into the row below the timer.
    const [timer, scramble] = await Promise.all([page.getByTestId("play-timer").boundingBox(), page.getByTestId("play-scramble").boundingBox()]);
    expect((scramble?.y ?? 0) + (scramble?.height ?? 0), sName).toBeLessThan((timer?.y ?? 0) + (timer?.height ?? 0) - 50);
  }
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
    const closeSheet = async () => {
      await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    };
    const show = await openRoom(page, "playground", () => state());
    const bWide = (page.viewportSize()?.width ?? 0) >= 1024;
    const openOverview = async () => {
      if (!bWide) await page.getByTestId("pg-bar").getByRole("button").click();
      await expect(page.getByTestId("pg-overview")).toBeVisible();
    };
    await check("rest");
    await openOverview();
    await check("overview");
    await page.getByTestId("play-people").getByRole("button", { name: /Christoph/ }).click();
    await check("person");
    await page.getByRole("button", { name: "Challenge Christoph Alexander" }).click();
    await check("race");
    await page.getByRole("dialog", { name: "Start a race" }).getByRole("button", { name: "Close" }).click();
    if (!bWide) await closeSheet();
    const race = (patch: Partial<PgGame>) => game({ type: "race", n: 0, ...patch });
    const offer = race({ st: "join", aAsked: [S_ME], players: game().players.slice(1, 2) });
    show(() => state({ game: offer }));
    if (!bWide) {
      await expect(page.getByTestId("pg-note")).toContainText("Anna challenges you: 3x3, no limit");
      await check("challenge");
    }
    await openOverview();
    await expect(page.getByTestId("play-offer")).toBeVisible();
    await check("offer");
    if (!bWide) await closeSheet();
    show(withPb);
    if (!bWide) await expect(page.getByTestId("pg-note")).toContainText("14.12");
    await check("pb");
    show(() => state({ game: race({ st: "join", by: S_ME, aAsked: [pid(1), pid(2), pid(3)], aNo: [pid(3)], players: game().players.slice(0, 2) }) }));
    await expect(page.getByTestId("play-game")).toBeVisible();
    await check("race-join");
    show(() => state({ game: race({}) }));
    await expect(page.getByRole("button", { name: "Back to the timer" }).or(page.getByRole("heading", { name: /win/ }))).toBeVisible();
    await check("race-result");
    show(() => state({ game: race({ st: "end", bStopped: true, by: S_ME }) }));
    await expect(page.getByRole("button", { name: "Keep going" })).toBeVisible();
    await check("race-end");
    await page.getByRole("button", { name: "Back to the timer" }).click();
    await openOverview();
    await page.getByRole("button", { name: "Leave the room" }).click();
    await page.getByTestId("pg-start").click();
    await expect(page.getByTestId("play-my-rooms").getByRole("listitem")).toHaveCount(2);
    await check("start");
    expect(aReport).toEqual([]);
  });
}
