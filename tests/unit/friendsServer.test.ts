import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { friendsRequestSchema, N_FRIENDS_MAX, OPEN_PREFS, type Doing, type FriendPrefs, type FriendsRequest, type FriendsState, type Numbers } from "@/lib/friends/protocol";
import * as schema from "@/lib/server/db/schema";
import { FriendsRefused, handleFriends, N_ADD_RATE_MAX, N_ASK_KEEP_MS, N_CHAT_KEEP_MS, N_FEED_KEEP_MS, N_FRIENDS_RATE_MAX, N_ONLINE_MS, N_ASK_RATE_MAX, N_SAY_RATE_MAX, takeFriendsLimit } from "@/lib/server/friends";
import { N_RUNNING_MAX_MS } from "@/lib/server/playGame";
import { ensureUser, type Db } from "@/lib/server/sync";
import { testDb } from "./testDb";

let db: Db;
beforeAll(async () => {
  db = (await testDb()).db;
});

const N0 = 1_800_000_000_000;
let nPeople = 0;
/** Somebody with an account. */
async function person(sName: string): Promise<{ id: string; sWca: string }> {
  nPeople++;
  const sWca = `2020TEST${String(nPeople).padStart(2, "0")}`;
  const id = `u${nPeople}`;
  await ensureUser(db, { id, wcaId: sWca, name: sName, avatarUrl: null }, N0);
  return { id, sWca };
}
type P = Awaited<ReturnType<typeof person>>;
const send = (p: P, request: FriendsRequest, nNow = N0): Promise<FriendsState> => handleFriends(db, p.id, friendsRequestSchema.parse(request), nNow);
const poll = (p: P, nNow = N0, patch: Partial<FriendsRequest> = {}) => send(p, { action: "poll", ...patch } as FriendsRequest, nNow);
const share = (p: P, patch: Partial<FriendPrefs> = {}, nNow = N0) => send(p, { action: "prefs", prefs: { ...OPEN_PREFS, ...patch } }, nNow);
const kinds = (s: FriendsState) => s.feed.map((f) => f.entry.k);

const doing = (patch: Partial<Doing> = {}): Doing => ({ event: "333", type: "pll", best: 8000, log: [{ id: "solve-000001", ms: 9500, pen: "none", bPb: false, aAvg: [9700.5], scramble: "R U" }], aStats: ["ao5"], scramble: null, room: null, ...patch });
const pb = (id: string, ms = 8000): FriendsRequest => ({ action: "pb", id, event: "333", pbs: [{ kind: "single", ms, before: 9000 }] });
const numbers: Numbers = { events: { 333: { single: 8000, ao5: 9000, month: 10_000, official: null } }, aWeek: [0, 1, 2, 3, 4, 5, 6] };

/** Two friends who share everything. */
async function pair(): Promise<[P, P]> {
  const [a, b] = [await person("Anna Muster"), await person("Ben Muster")];
  await share(a);
  await share(b);
  await send(a, { action: "add", wcaId: b.sWca });
  await send(b, { action: "accept", id: a.id, bYes: true });
  return [a, b];
}

describe("becoming friends", () => {
  it("one asks, the other accepts; until then nothing is seen", async () => {
    const [a, b] = [await person("Anna"), await person("Ben")];
    await share(a);
    let s = await send(a, { action: "add", wcaId: b.sWca, doing: doing() });
    expect(s).toMatchObject({ friends: [], asked: [{ id: b.id, name: "Ben" }], aRequests: [] });
    s = await poll(b);
    expect(s).toMatchObject({ friends: [], aRequests: [{ id: a.id, name: "Anna" }], asked: [] });
    // Nobody makes friends alone.
    await send(a, { action: "accept", id: b.id, bYes: true });
    expect((await poll(a)).friends).toEqual([]);
    s = await send(b, { action: "accept", id: a.id, bYes: true });
    expect(s.friends).toMatchObject([{ id: a.id, name: "Anna", bOnline: true, doing: { event: "333" } }]);
    expect(s.aRequests).toEqual([]);
  });

  it("both asked, or somebody's link: friends at once", async () => {
    const [a, b, c] = [await person("Anna"), await person("Ben"), await person("Cleo")];
    await send(a, { action: "add", wcaId: b.sWca });
    expect((await send(b, { action: "add", wcaId: a.sWca })).friends.map((f) => f.id)).toEqual([a.id]);
    const { sCode } = await poll(c);
    expect((await send(a, { action: "who", code: sCode })).who).toEqual({ id: c.id, name: "Cleo" });
    expect((await send(a, { action: "who", code: "abcdefghijkl" })).who).toBeNull();
    expect((await send(a, { action: "add", code: sCode })).friends.map((f) => f.id)).toEqual([b.id, c.id]);
    // Once more changes nothing.
    expect((await send(a, { action: "add", code: sCode })).friends).toHaveLength(2);
  });

  it("an unknown WCA ID looks like any other answer; not oneself; ignored and removed", async () => {
    const [a, b] = [await person("Anna"), await person("Ben")];
    for (const wcaId of ["2099NOBO01", a.sWca]) expect(await send(a, { action: "add", wcaId })).toMatchObject({ friends: [], asked: [] });
    await send(a, { action: "add" });
    await send(a, { action: "add", wcaId: b.sWca });
    await send(a, { action: "add", wcaId: b.sWca }, N0 + 5);
    expect(await send(b, { action: "accept", id: a.id, bYes: false })).toMatchObject({ friends: [], aRequests: [] });
    expect((await poll(a)).asked).toEqual([]);
    const [c, d] = await pair();
    await send(c, { action: "ask", to: [d.id], kind: "royale", code: "ABCD" });
    expect((await send(c, { action: "remove", id: d.id })).friends).toEqual([]);
    expect(await poll(d)).toMatchObject({ friends: [], asksIn: [] });
  });

  it("a list has an end", async () => {
    const [a, b] = [await person("Anna"), await person("Ben")];
    const aIds = Array.from({ length: N_FRIENDS_MAX }, (_, i) => `full-${i}`);
    await db.insert(schema.users).values(aIds.map((id) => ({ id, wcaId: null, name: id, avatarUrl: null, createdAt: N0, updatedAt: N0, lastSyncAt: null })) as (typeof schema.users.$inferInsert)[]);
    const isFull = (promise: Promise<unknown>) => expect(promise).rejects.toSatisfy((e: unknown) => e instanceof FriendsRefused && e.code === "full");
    await db.insert(schema.friends).values(aIds.map((friendId) => ({ userId: a.id, friendId, at: N0, on: false, blind: false })));
    await isFull(send(a, { action: "add", wcaId: b.sWca }));
    await db.update(schema.friends).set({ on: true }).where(eq(schema.friends.userId, a.id));
    await isFull(send(b, { action: "add", code: (await poll(a)).sCode }));
  });
});

describe("what friends see", () => {
  it("event, times, running timer, room; offline after a while", async () => {
    const [a, b] = await pair();
    await poll(a, N0, { doing: doing({ room: { kind: "royale", code: "ABCD" } }), bRunning: true });
    // The start stays the one of the first word.
    await poll(a, N0 + 3000, { bRunning: true });
    expect((await poll(b, N0 + 4000)).friends[0]).toMatchObject({ bOnline: true, nSeenAt: N0, nStartedAt: N0, doing: { type: "pll", best: 8000, room: { code: "ABCD" } } });
    // A forgotten timer is not shown for ever.
    await poll(a, N0 + N_RUNNING_MAX_MS, { bRunning: true });
    expect((await poll(b, N0 + N_RUNNING_MAX_MS)).friends[0]?.nStartedAt).toBeNull();
    const nLater = N0 + N_RUNNING_MAX_MS + N_ONLINE_MS;
    expect((await poll(b, nLater)).friends[0]).toMatchObject({ bOnline: false, doing: null, nStartedAt: null, nSeenAt: N0 + N_RUNNING_MAX_MS });
  });

  it("nothing before the first choice, nothing while hidden; what was there is deleted", async () => {
    const [a, b] = [await person("Anna"), await person("Ben")];
    await send(a, { action: "add", code: (await poll(b)).sCode });
    await send(a, { action: "numbers", numbers, doing: doing() });
    await send(a, pb("solve-hidden-1"));
    let s = await poll(b);
    expect(s.friends[0]).toEqual({ id: a.id, name: "Anna", bHidden: true, bAsks: true, bBlind: false, bOnline: false, nSeenAt: null, doing: null, nStartedAt: null });
    expect(s.feed).toEqual([]);
    const row = async () => (await db.select().from(schema.friendStatus).where(eq(schema.friendStatus.userId, a.id)))[0];
    expect(await row()).toMatchObject({ prefs: null, now: null, numbers: null, startedAt: null });

    await share(a);
    await send(a, { action: "numbers", numbers, doing: doing() });
    await send(a, pb("solve-shown-01"));
    s = await send(b, { action: "ranking" });
    expect(s.friends[0]?.doing).not.toBeNull();
    expect(s.numbers).toEqual({ [a.id]: numbers });
    expect(kinds(s)).toEqual(["pb"]);

    await share(a, { hide: "on" });
    expect(await row()).toMatchObject({ now: null, numbers: null });
    s = await send(b, { action: "ranking" });
    expect(s).toMatchObject({ friends: [{ bHidden: true, doing: null, nSeenAt: null }], numbers: {}, feed: [] });
    // Hidden for today: over by itself.
    await share(a, { hide: "day", nUntil: N0 + 1000 });
    expect((await poll(b, N0 + 999)).friends[0]?.bHidden).toBe(true);
    await poll(a, N0 + 1000, { doing: doing() });
    expect((await poll(b, N0 + 1000)).friends[0]).toMatchObject({ bHidden: false, bOnline: true });
  });

  it("every switch for itself", async () => {
    const [a, b] = await pair();
    await share(a, { bSolving: false });
    await poll(a, N0, { doing: doing({ room: { kind: "battle", code: "ABCD" } }), bRunning: true });
    expect((await poll(b)).friends[0]).toMatchObject({ bOnline: true, nStartedAt: null, doing: { event: null, type: "", best: null, log: [], aStats: [], scramble: null, room: { code: "ABCD" } } });
    await share(a, { bOnline: false });
    await poll(a, N0, { doing: doing() });
    expect((await poll(b)).friends[0]).toMatchObject({ bHidden: false, bOnline: false, nSeenAt: null, doing: null });
    await share(a, { bPbs: false, bNumbers: false });
    await send(a, pb("solve-no-pbs-1"));
    await send(a, { action: "win", id: "race-no-pbs-1", event: "333", nPeople: 2 });
    await send(a, { action: "numbers", numbers });
    expect(await send(b, { action: "ranking" })).toMatchObject({ feed: [], numbers: {} });
  });

  it("hidden from one friend only", async () => {
    const [a, b] = await pair();
    const c = await person("Cleo");
    await send(c, { action: "add", code: (await poll(a)).sCode });
    await send(a, pb("solve-blind-01"));
    await send(a, { action: "win", id: "race-blind-01", event: "333", nPeople: 2 });
    expect((await send(a, { action: "blind", id: b.id, bOn: true })).friends[0]).toMatchObject({ id: b.id, bBlind: true });
    expect(await send(b, { action: "ranking" })).toMatchObject({ friends: [{ bHidden: true, doing: null }], feed: [] });
    expect(kinds(await poll(c))).toEqual(["pb", "win"]);
  });
});

describe("the feed", () => {
  it("PBs, taken back and again, reactions, a won race; each of them once", async () => {
    const [a, b] = await pair();
    await send(a, pb("solve-feed-001"));
    await send(a, pb("solve-feed-001"));
    let s = await poll(b);
    expect(s.feed).toMatchObject([{ at: N0, entry: { k: "pb", pid: a.id, name: "Anna Muster", id: "solve-feed-001", pbs: [{ ms: 8000 }] } }]);
    const nSince = s.feed[0]?.entry.n ?? 0;
    await send(b, { action: "react", id: "solve-feed-001", word: "Flame" });
    // Only to a PB of a friend.
    await send(b, { action: "react", id: "solve-nobody-1", word: "Wow" });
    // From before messages were taken out: nobody gets it any more.
    for (const p of [a, b]) await db.insert(schema.friendFeed).values({ userId: p.id, at: N0, kind: "msg", id: "say-feed-00001", data: { text: "hi" } });
    for (let i = 0; i < 2; i++) await send(a, { action: "win", id: "race-feed-0001", event: "222", nPeople: 3 });
    await send(a, { ...pb("solve-feed-001", 8100) });
    await send(a, { action: "pb", id: "solve-feed-001", event: "333", pbs: [] });
    await send(a, { action: "pb", id: "solve-feed-001", event: "333", pbs: [] });
    s = await poll(a, N0, { nSince });
    expect(kinds(s)).toEqual(["re", "win", "pb", "gone"]);
    // The own name is not needed.
    expect(s.feed.map((f) => f.entry.pid === a.id)).toEqual([false, true, true, true]);
    expect(s.feed[1]?.entry).toMatchObject({ name: "", text: "won a race in 2x2, 3 people" });
  });

  it("reactions need a friend; old entries go", async () => {
    const a = await person("Anna");
    await share(a);
    await send(a, { action: "react", id: "solve-alone-01", word: "Nice" });
    await send(a, { action: "win", id: "race-alone-001", event: "333", nPeople: 2 });
    await send(a, { action: "win", id: "race-alone-002", event: "333", nPeople: 2 }, N0 + N_FEED_KEEP_MS + 1);
    const aRows = await db.select().from(schema.friendFeed).where(eq(schema.friendFeed.userId, a.id));
    expect(aRows.map((r) => r.id)).toEqual(["race-alone-002"]);
  });
});

describe("chats", () => {
  const say = (to: P, id: string, text: string): FriendsRequest => ({ action: "say", id, to: to.id, text });

  it("reach only the other one, unread until opened, each message once", async () => {
    const [a, b] = await pair();
    const c = await person("Cleo");
    await send(c, { action: "add", code: (await poll(a)).sCode });
    await send(c, { action: "add", code: (await poll(b)).sCode });
    for (let i = 0; i < 2; i++) await send(a, say(b, "chat-00001", "  hi \n Ben \u{1F44D} "));
    let s = await send(a, say(b, "chat-00002", "race?"), N0 + 5);
    expect(s.messages).toMatchObject([{ bMine: true, text: "hi Ben \u{1F44D}", at: N0 }, { bMine: true, text: "race?" }]);
    expect(s.chats).toMatchObject([{ id: b.id, last: { text: "race?", bMine: true }, nUnread: 0 }]);
    s = await poll(b, N0 + 5);
    expect(s.messages).toBeUndefined();
    expect(s.chats).toMatchObject([{ id: a.id, last: { text: "race?", bMine: false }, nUnread: 2 }]);
    // Nobody else gets anything of it, in no way.
    s = await send(c, { action: "chat", id: a.id });
    expect([s.chats, s.messages, s.feed]).toEqual([[], [], []]);
    s = await send(b, { action: "chat", id: a.id });
    expect(s.messages?.map((m) => m.bMine)).toEqual([false, false]);
    expect(s.chats[0]?.nUnread).toBe(0);
    await send(c, say(b, "chat-00001", "me too"), N0 + 6);
    expect((await poll(b, N0 + 6)).chats.map((x) => [x.id, x.nUnread])).toEqual([[c.id, 1], [a.id, 0]]);
  });

  it("also while hidden; not to strangers; gone with the friendship and after 30 days", async () => {
    const [a, b] = await pair();
    const d = await person("Dan");
    await share(a, { hide: "on" });
    await send(a, { action: "blind", id: b.id, bOn: true });
    await send(a, say(b, "chat-hidden-1", "hi"));
    expect((await poll(b)).chats).toHaveLength(1);
    await expect(send(d, say(a, "chat-strange-1", "hi"))).rejects.toMatchObject({ code: "gone" });
    expect((await send(d, { action: "chat", id: a.id })).messages).toBeUndefined();
    expect((await poll(b, N0 + N_CHAT_KEEP_MS)).chats).toEqual([]);
    await send(b, { action: "remove", id: a.id });
    expect(await db.select().from(schema.friendMessages).where(eq(schema.friendMessages.toId, b.id))).toEqual([]);
    await expect(send(a, say(b, "chat-hidden-2", "hi"))).rejects.toMatchObject({ code: "gone" });
  });
});

describe("asking", () => {
  const race = { event: "333", n: 3, fair: "month" } as const;

  it("a challenge: asked, answered, gone", async () => {
    const [a, b] = await pair();
    let s = await send(a, { action: "ask", to: [b.id, "stranger"], kind: "race", code: "ABCD", race });
    expect(s.asksOut).toEqual([{ id: b.id, name: "Ben Muster", kind: "race", code: "ABCD", race, answer: "", at: N0 }]);
    expect((await poll(b)).asksIn).toMatchObject([{ id: a.id, name: "Anna Muster", code: "ABCD", race }]);
    s = await send(b, { action: "answer", id: a.id, bYes: false });
    expect(s.asksIn).toEqual([]);
    expect((await poll(a)).asksOut[0]?.answer).toBe("no");
    // For another room: the old question is gone.
    s = await send(a, { action: "ask", to: [b.id], kind: "royale", code: "EFGH", race });
    expect(s.asksOut).toMatchObject([{ code: "EFGH", race: null, answer: "" }]);
    await send(b, { action: "answer", id: a.id, bYes: true });
    expect((await poll(a)).asksOut[0]?.answer).toBe("yes");
    expect((await poll(a, N0 + N_ASK_KEEP_MS)).asksOut).toEqual([]);
    await send(a, { action: "ask", to: [b.id], kind: "battle", code: "EFGH" });
    expect((await send(a, { action: "unask", id: b.id })).asksOut).toEqual([]);
    await send(a, { action: "ask", to: [b.id], kind: "battle", code: "EFGH" });
    expect((await send(a, { action: "unask" })).asksOut).toEqual([]);
  });

  it("not who does not want it, not strangers", async () => {
    const [a, b] = await pair();
    await share(b, { bAsks: false });
    expect((await poll(a)).friends[0]?.bAsks).toBe(false);
    await send(a, { action: "ask", to: [b.id], kind: "race", code: "ABCD" });
    await send(await person("Dan"), { action: "ask", to: [b.id], kind: "race", code: "ABCD" });
    expect((await poll(b)).asksIn).toEqual([]);
    // Who keeps the activity hidden can still be asked.
    await share(b, { hide: "on" });
    await send(a, { action: "ask", to: [b.id], kind: "race", code: "ABCD" });
    expect((await poll(b)).asksIn).toMatchObject([{ race: null }]);
  });

  it("limits per minute and hour", async () => {
    const until = async (sAction: "poll" | "ask" | "say" | "add", nStepMs: number) => {
      const sMe = `limit-${sAction}`;
      let n = 0;
      while (await takeFriendsLimit(db, sMe, sAction, N0 - (N0 % 3_600_000) + n * nStepMs)) n++;
      return n;
    };
    expect(await until("poll", 1)).toBe(N_FRIENDS_RATE_MAX);
    expect(await until("say", 1)).toBe(N_SAY_RATE_MAX);
    expect(await until("ask", 1)).toBe(N_ASK_RATE_MAX);
    expect(await until("add", 1000)).toBe(N_ADD_RATE_MAX);
  });

  it("tells who is looked at right now", async () => {
    const [a, b] = await pair();
    expect((await poll(a)).bWatched).toBe(false);
    await poll(b, N0 + 1000, { bWatch: true });
    expect((await poll(a, N0 + 2000)).bWatched).toBe(true);
    // Not by somebody who sees nothing of it, and not when the menu is closed again.
    await send(a, { action: "blind", id: b.id, bOn: true }, N0 + 2000);
    expect((await poll(a, N0 + 2000)).bWatched).toBe(false);
    await send(a, { action: "blind", id: b.id, bOn: false }, N0 + 2000);
    await poll(b, N0 + 30_000);
    expect((await poll(a, N0 + 47_000)).bWatched).toBe(false);
  });

  it("requests are checked", () => {
    const isOk = (raw: unknown) => friendsRequestSchema.safeParse(raw).success;
    expect(isOk({ action: "add", wcaId: "nobody" })).toBe(false);
    expect(isOk({ action: "say", id: "say-000001", to: "u1", text: " \n " })).toBe(false);
    expect(isOk({ action: "ask", to: [], kind: "race", code: "ABCD" })).toBe(false);
    expect(isOk({ action: "numbers", numbers: { ...numbers, aWeek: [1] } })).toBe(false);
  });
});
