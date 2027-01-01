import { afterEach, describe, expect, it, vi } from "vitest";
import type { Session, Solve } from "@/lib/db/schema";
import { friendNumbers } from "@/lib/friends/numbers";
import { cleanDoing, OPEN_PREFS, type Ask, type Doing, type Friend, type FriendsState } from "@/lib/friends/protocol";
import { isShared, N_SESSION_IDS_MAX, shareAll, shareNew, shareSessions, type Sharing } from "@/lib/friends/sharing";
import { closeFriends, connectFriends, getFriendsView, getServerFriendsView, isTimerTaken, openFriends, rememberSignedIn, restorePanel, setFriendsSlot, setFriendsView, setTimerTaken, subscribeFriendsView, tellPbs, tellPhase, tellSolve, wasSignedIn } from "@/lib/friends/timerLink";
import { agoText, askText, asksText, isHidden, lastEntry, mergeFriends, messageTime, onlineFriends, pollMs, shortNames, shownFeed, stateText, unreadCount } from "@/lib/friends/view";
import { averagesAt, chosenAverages } from "@/lib/friends/times";
import type { FeedEntry } from "@/lib/play/protocol";

const N_NOW = Date.UTC(2027, 0, 10, 12);
const N_DAY = 86_400_000;
const solve = (i: number, timeMs: number, patch: Partial<Solve> = {}): Solve => ({ id: `solve-${i}`, sessionId: "a", timeMs, penalty: "none", scramble: "R U", event: "333", createdAt: N_NOW - 3_600_000 + i * 1000, updatedAt: 1, deleted: false, ...patch });
const session = (id: string, patch: Partial<Session> = {}): Session => ({ id, name: id, event: "333", type: "standard", sortOrder: 0, createdAt: 1, updatedAt: 1, deleted: false, ...patch }) as Session;
const friend = (id: string, patch: Partial<Friend> = {}): Friend => ({ id, name: `${id} Muster`, bHidden: false, bAsks: true, bBlind: false, bOnline: false, nSeenAt: null, doing: null, nStartedAt: null, ...patch });
const doing = (patch: Partial<Doing> = {}): Doing => ({ event: "333", type: "", best: 9000, log: [], aStats: [], scramble: null, room: null, ...patch });
const ask = (id: string, patch: Partial<Ask> = {}): Ask => ({ id, name: id, kind: "royale", code: "ABCD", race: null, answer: "", at: 1, ...patch });

describe("numbers for the ranking", () => {
  const aMs = [15_000, 14_000, 16_000, 15_500, 14_500, 13_000];
  const aSolves = aMs.map((n, i) => solve(i, n));
  const options = { sharing: OPEN_PREFS, official: undefined, nDayStartHour: 0, nNow: N_NOW };

  it("takes the bests per event, the mean of the month and the solves per day", () => {
    const numbers = friendNumbers([...aSolves, solve(20, 9000, { createdAt: N_NOW - 2 * N_DAY, scrambleType: "pll" })], [session("a")], options);
    expect(numbers.events["333"]).toEqual({ single: 13_000, ao5: 14_667, month: 14_667, official: null });
    expect(numbers.aWeek).toEqual([0, 0, 0, 0, 1, 0, 6]);
  });

  it("leaves out private sessions, deleted solves and Timer Only, and never averages over two sessions", () => {
    const aMore = [solve(7, 5000, { sessionId: "secret" }), solve(8, 4000, { deleted: true }), solve(9, 3000, { sessionId: "only" }), solve(10, 12_000, { sessionId: "b" })];
    const numbers = friendNumbers([...aSolves.slice(0, 4), ...aMore], [session("a"), session("b"), session("secret"), session("only", { type: "timeronly" })], { ...options, sharing: { aPrivate: ["secret"], aShared: null } });
    expect(numbers.events["333"]).toMatchObject({ single: 12_000, ao5: null });
    expect(numbers.aWeek.at(-1)).toBe(5);
  });

  it("shows official averages also without solves", () => {
    expect(friendNumbers([], [], { ...options, official: { "222": { average: 312 }, "444": {} } }).events).toEqual({ "222": { single: null, ao5: null, month: null, official: 3120 } });
  });
});

describe("averages beside the times", () => {
  it("takes the first two averages of the session's list", () => {
    expect(chosenAverages(null)).toEqual(["ao5", "ao12"]);
    expect(chosenAverages(session("a", { stats: ["best", "mo3", "mean", "ao50", "ao100"] }))).toEqual(["mo3", "ao50"]);
    expect(chosenAverages(session("a", { event: "333bf" }))).toEqual(["ao5", "wo50"]);
    expect(chosenAverages(session("a", { stats: ["mean"] }))).toEqual([]);
  });

  it("says them as they were after that solve", () => {
    const aNewest = [solve(4, 10_000), solve(3, 11_000, { penalty: "dnf" }), solve(2, 12_000), solve(1, 13_000, { penalty: "plus2" }), solve(0, 14_000)];
    expect(averagesAt(["ao3", "mo3"], aNewest, 0)).toEqual([12_000, "dnf"]);
    expect(averagesAt(["ao3", "mo3"], aNewest, 2)).toEqual([14_000, (12_000 + 15_000 + 14_000) / 3]);
    expect(averagesAt(["ao3", "mean"], aNewest, 3)).toEqual([null, null]);
  });
});

describe("shared sessions", () => {
  const aAll = ["a", "b", "c"];
  const shown = (sharing: Sharing, aOf = aAll) => aOf.filter((s) => isShared(sharing, s));

  it("switches one, an event or all, and says what happens with new ones", () => {
    const off = shareSessions(OPEN_PREFS, aAll, ["a", "b"], false);
    expect(shown(off, [...aAll, "new"])).toEqual(["c", "new"]);
    expect(shown(shareSessions(off, aAll, ["a"], true))).toEqual(["a", "c"]);
    const none = shareAll(aAll, false);
    expect(shown(none, [...aAll, "new"])).toEqual([]);
    const one = shareSessions(none, aAll, ["b"], true);
    expect(shown(one, [...aAll, "new"])).toEqual(["b"]);
    expect(shown(shareSessions(one, aAll, ["b"], false))).toEqual([]);
    expect(shown(shareAll(aAll, true), [...aAll, "new"])).toEqual([...aAll, "new"]);
  });

  it("changes only the new ones, and keeps the old list for older versions of the app", () => {
    const off = shareSessions(OPEN_PREFS, aAll, ["a"], false);
    const closed = shareNew(off, aAll, false);
    expect(closed).toEqual({ aPrivate: ["a"], aShared: ["b", "c"] });
    expect(shareNew(closed, [...aAll, "new"], true)).toEqual({ aPrivate: ["a", "new"], aShared: null });
  });

  it("never shares by accident when there are more sessions than the list takes", () => {
    const aMany = Array.from({ length: N_SESSION_IDS_MAX + 20 }, (_, i) => `s${i}`);
    const off = shareSessions(OPEN_PREFS, aMany, aMany.slice(1), false);
    expect(shown(off, aMany)).toEqual(["s0"]);
    expect(off.aPrivate).toHaveLength(N_SESSION_IDS_MAX);
  });
});

describe("what is sent", () => {
  it("drops what the server would refuse and keeps the rest", () => {
    const bad = doing({ best: -1, scramble: "<b>", log: [{ id: "solve-0001", ms: 9000, pen: "none", bPb: false, aAvg: [9100.5, "dnf"], scramble: "R U" }, { id: "solve-0002", ms: 9000, pen: "none", bPb: false, aAvg: [], scramble: "typed <b>" }, { id: "x", ms: 1, pen: "none", bPb: false, aAvg: [], scramble: null }], event: "333fm" as "333" });
    expect(cleanDoing(bad)).toEqual({ event: null, type: "", best: null, aStats: [], scramble: null, room: null, log: [{ id: "solve-0001", ms: 9000, pen: "none", bPb: false, aAvg: [9100.5, "dnf"], scramble: "R U" }, { id: "solve-0002", ms: 9000, pen: "none", bPb: false, aAvg: [], scramble: null }] });
    expect(cleanDoing(doing())).toEqual(doing());
  });
});

describe("how friends look", () => {
  it("uses first names unless two have the same", () => {
    expect([...shortNames([{ id: "1", name: "Mia Muster" }, { id: "2", name: "Jan Meier" }, { id: "3", name: "Jan Koch" }, { id: "4", name: "" }]).values()]).toEqual(["Mia", "Jan Meier", "Jan Koch", "Somebody"]);
  });

  it("is hidden until somebody chooses, for a day or for good", () => {
    expect(isHidden(null, 0)).toBe(true);
    expect(isHidden(OPEN_PREFS, 0)).toBe(false);
    expect(isHidden({ ...OPEN_PREFS, hide: "on" }, 0)).toBe(true);
    const today = { ...OPEN_PREFS, hide: "day" as const, nUntil: 100 };
    expect([isHidden(today, 99), isHidden(today, 100), isHidden({ ...today, nUntil: null }, 1)]).toEqual([true, false, false]);
  });

  it("puts people who wait in a room first", () => {
    const aAll = [friend("a", { bOnline: true }), friend("b"), friend("c", { bOnline: true, doing: doing({ room: { kind: "royale", code: "ABCD" } }) }), friend("d", { bOnline: true, doing: doing({ room: { kind: "race", code: "ABCD" } }) })];
    expect(onlineFriends(aAll).map((f) => f.id)).toEqual(["c", "a", "d"]);
  });

  it("says when somebody was here", () => {
    const ago = (nMin: number) => agoText(N_NOW - nMin * 60_000, N_NOW);
    expect([0, 25, 180, 20 * 60, 4 * 1440, 60 * 1440].map(ago)).toEqual(["now", "25 min ago", "3 h ago", "yesterday", "4 days ago", "a while ago"]);
    expect(stateText(friend("a", { bHidden: true }), N_NOW)).toBe("Activity hidden");
    expect(stateText(friend("a"), N_NOW)).toBe("Not online");
    expect(stateText(friend("a", { nSeenAt: N_NOW }), N_NOW)).toBe("Here 1 min ago");
    expect(stateText(friend("a", { bOnline: true }), N_NOW)).toBe("Online");
    expect(stateText(friend("a", { bOnline: true, doing: doing() }), N_NOW)).toBe("Online, 3x3");
    expect(stateText(friend("a", { bOnline: true, doing: doing({ type: "pll" }) }), N_NOW)).toBe("Online, 3x3, PLL");
    // A type of a newer version of the app.
    expect(stateText(friend("a", { bOnline: true, doing: doing({ type: "new1" }) }), N_NOW)).toBe("Online, 3x3");
    expect(stateText(friend("a", { bOnline: true, doing: doing({ room: { kind: "race", code: "ABCD" } }) }), N_NOW)).toBe("In a race");
    expect(stateText(friend("a", { bOnline: true, doing: doing({ room: { kind: "battle", code: "ABCD" } }) }), N_NOW)).toBe("In a Cube Battle");
  });

  it("says when a message was written", () => {
    const at = (nDay: number, nHour: number) => new Date(2027, 0, nDay, nHour, 5).getTime();
    expect([at(10, 9), at(9, 23), at(3, 14)].map((n) => messageTime(n, at(10, 12)))).toEqual(["9:05", "Yesterday 23:05", "3 Jan, 14:05"]);
    expect(unreadCount([{ id: "a", last: { n: 1, id: "m", bMine: false, text: "hi", at: 1 }, nUnread: 2 }, { id: "b", last: { n: 2, id: "n", bMine: true, text: "hi", at: 1 }, nUnread: 0 }])).toBe(2);
  });

  it("says who was asked and what somebody asks", () => {
    expect(asksText([ask("Mia", { answer: "yes" }), ask("Tim"), ask("Jan", { answer: "no" })], (s) => s)).toBe("Mia is in, Tim asked, Jan not now");
    expect(asksText([ask("Mia", { answer: "yes" }), ask("Tim", { answer: "yes" })], (s) => s)).toBe("Mia and Tim are in");
    expect(askText(ask("Mia"))).toBe("invites you: Battle royale");
    expect(askText(ask("Mia", { kind: "race", race: { event: "222", n: 0, fair: "real" } }))).toBe("challenges you: 2x2, no limit");
  });
});

describe("the answers, one on top of the other", () => {
  const entry = (n: number, pid: string, patch: Partial<FeedEntry> = {}): { at: number; entry: FeedEntry } => ({ at: n * 1000, entry: { k: "re", n, pid, name: pid, id: `solve-${n}`, word: "Wow", ...patch } as FeedEntry });
  const state = (patch: Partial<FriendsState> = {}): FriendsState => ({ nNow: 1000, sMe: "me", sCode: "abcdefghijkl", prefs: OPEN_PREFS, friends: [], aRequests: [], asked: [], asksIn: [], asksOut: [], chats: [], feed: [], ...patch });

  it("goes on with the feed, takes nothing twice and tells who came online", () => {
    const first = mergeFriends(null, state({ friends: [friend("a")], feed: [entry(3, "a")], numbers: {} }), 1500);
    expect([lastEntry(first), first.nClockMs, first.feed.length]).toEqual([3, 500, 1]);
    const next = mergeFriends(first, state({ friends: [friend("a", { bOnline: true }), friend("new", { bOnline: true })], feed: [entry(3, "a"), entry(5, "me")] }), 1500);
    expect(next.feed.map((e) => e.k)).toEqual(["re", "re", "sys"]);
    expect(lastEntry(next)).toBe(5);
    expect(next.mAt.get(5)).toBe(5000);
    expect(next.numbers).toEqual({});
  });

  it("shows nothing of people who left, and only reactions of those who hide", () => {
    const aFeed = [entry(1, "me"), entry(2, "a"), entry(3, "gone"), entry(4, "b"), entry(5, "b", { k: "win" } as Partial<FeedEntry>)].map((e) => e.entry);
    expect(shownFeed(aFeed, "me", [friend("a"), friend("b", { bHidden: true })], (s) => s.toUpperCase()).map((e) => `${e.name}${e.n}`)).toEqual(["ME1", "A2", "B4"]);
  });

  it("asks quickly only when it matters", () => {
    const now = (patch: Partial<FriendsState>, nAnswered = 0) => ({ ...mergeFriends(null, state(patch), 0), nAnsweredAt: nAnswered });
    const needs = { watch: "" as const, bRunning: false, nQuietMs: 0 };
    const look = { ...needs, watch: "menu" as const };
    const online = { friends: [friend("a", { bOnline: true })] };
    expect(pollMs(null, needs)).toBe(15_000);
    expect(pollMs(now({}), needs)).toBe(300_000);
    expect(pollMs(now({ friends: [friend("a")] }), needs)).toBe(60_000);
    expect(pollMs(now(online), needs)).toBe(20_000);
    // The menu: quick while something moves.
    expect(pollMs(now(online), look)).toBe(4000);
    expect(pollMs(now(online), { ...look, watch: "panel" })).toBe(8000);
    expect(pollMs(now(online, 60_000), look)).toBe(10_000);
    expect(pollMs(now({ friends: [friend("a")] }, 60_000), look)).toBe(20_000);
    // A question: quick at first.
    expect(pollMs(now({ nNow: 50_000, asksOut: [ask("a")] }), needs)).toBe(4000);
    expect(pollMs(now({ nNow: 70_000, asksOut: [ask("a")] }), needs)).toBe(10_000);
    expect(pollMs(now({ asksOut: [ask("a", { answer: "no" })], asksIn: [ask("b")] }), needs)).toBe(10_000);
    // Nothing is shown during an attempt, and nobody looks at a page that was left alone.
    expect(pollMs(now(online), { ...look, bRunning: true })).toBe(60_000);
    expect(pollMs(now(online), { ...look, nQuietMs: 10 * 60_000 })).toBe(60_000);
    expect(pollMs(now(online), { ...look, nQuietMs: 30 * 60_000 })).toBe(300_000);
  });

  it("knows when something moved", () => {
    const first = mergeFriends(null, state({ friends: [friend("a", { nSeenAt: 1 })] }), 1000);
    const same = mergeFriends(first, state({ friends: [friend("a", { nSeenAt: 2 })] }), 2000);
    expect([same.nChangedAt, same.nAnsweredAt]).toEqual([1000, 2000]);
    expect(mergeFriends(same, state({ friends: [friend("a", { nStartedAt: 5 })] }), 3000).nChangedAt).toBe(3000);
    expect(mergeFriends(same, state({ friends: [friend("a", { bOnline: true })] }), 3000).nChangedAt).toBe(3000);
  });
});

describe("the timer and the friends", () => {
  const mStore = new Map<string, string>();
  const storage = () => vi.stubGlobal("localStorage", { getItem: (s: string) => mStore.get(s) ?? null, setItem: (s: string, v: string) => mStore.set(s, v), removeItem: (s: string) => mStore.delete(s) });
  const width = (bWide: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: bWide }));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    mStore.clear();
  });

  it("the friends hear the timer until they are gone", () => {
    const side = { onPhase: vi.fn(), onSolve: vi.fn(), onPbs: vi.fn() };
    tellPhase("running");
    const off = connectFriends(side);
    const offLate = connectFriends({ ...side });
    off();
    tellPhase("holding");
    tellSolve(solve(1, 9000));
    tellPbs("solve-0001", "333", []);
    offLate();
    offLate();
    tellPhase("idle");
    tellSolve(solve(2, 9000));
    tellPbs("solve-0001", "333", []);
    for (const fn of Object.values(side)) expect(fn).toHaveBeenCalledOnce();
  });

  it("says what changed, and only then", () => {
    const listener = vi.fn();
    const off = subscribeFriendsView(listener);
    expect(getFriendsView()).toBe(getServerFriendsView());
    setFriendsView({ room: { kind: "battle", code: "ABCD" } });
    setFriendsSlot(null);
    expect(listener).toHaveBeenCalledOnce();
    off();
    setFriendsView({ room: null });
    expect(listener).toHaveBeenCalledOnce();
    setTimerTaken(true);
    expect(isTimerTaken()).toBe(true);
    setTimerTaken(false);
  });

  it("opens a sheet, on wide screens a column that stays until it is closed", () => {
    storage();
    width(false);
    openFriends();
    expect(getFriendsView()).toMatchObject({ bOpen: true, bPanel: false });
    closeFriends();
    width(true);
    openFriends();
    expect(getFriendsView()).toMatchObject({ bOpen: false, bPanel: true });
    setFriendsView({ bPanel: false });
    restorePanel();
    expect(getFriendsView().bPanel).toBe(true);
    closeFriends();
    restorePanel();
    expect(getFriendsView().bPanel).toBe(false);
  });

  it("remembers who was signed in, if the storage works", () => {
    storage();
    rememberSignedIn(true);
    expect(wasSignedIn()).toBe(true);
    rememberSignedIn(false);
    expect(wasSignedIn()).toBe(false);
    vi.stubGlobal("localStorage", undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    rememberSignedIn(true);
    expect(wasSignedIn()).toBe(false);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
