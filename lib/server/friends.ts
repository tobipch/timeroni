import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, lt, lte, ne, or, sql } from "drizzle-orm";
import { N_FRIENDS_MAX, type Ask, type AskKind, type Chat, type ChatMessage, type Doing, type Friend, type FriendPrefs, type FriendsError, type FriendsFeed, type FriendsParsed, type FriendsState, type Numbers, type RaceRules } from "@/lib/friends/protocol";
import type { FeedEntry } from "@/lib/play/protocol";
import { getEvent } from "@/lib/scramble/events";
import * as schema from "@/lib/server/db/schema";
import { N_RUNNING_MAX_MS } from "@/lib/server/playGame";
import { takeRateLimit, type Db } from "@/lib/server/sync";

/**
 * Friends on the server (user request 2027-01-01). What a person does not share is not stored, and it is checked again
 * for everyone who asks: the settings, "hidden from this friend" and that both are friends.
 */

/** A device with nobody online asks once a minute, so this long without a request is offline. */
export const N_ONLINE_MS = 130_000;
/** last_seen is written at most this often. */
const N_SEEN_WRITE_MS = 20_000;
/** Somebody with the menu open asks at least every 20 s, and that is written every N_SEEN_WRITE_MS. */
const N_WATCH_MS = 45_000;
/** A challenge or invitation stays open this long. */
export const N_ASK_KEEP_MS = 10 * 60_000;
export const N_FEED_KEEP_MS = 30 * 86_400_000;
export const N_CHAT_KEEP_MS = 30 * 86_400_000;
/** Messages of a chat that are shown. */
const N_CHAT_MAX = 200;
const N_FEED_FIRST = 60;
const N_FEED_MAX = 300;
/** Requests per minute and account: a poll every few seconds, and two per solve. */
export const N_FRIENDS_RATE_MAX = 150;
export const N_ASK_RATE_MAX = 15;
export const N_SAY_RATE_MAX = 30;
/** Friendship requests and looks at a link per hour: nobody tries out WCA IDs or codes. */
export const N_ADD_RATE_MAX = 40;
const N_HOUR_MS = 3_600_000;

const { friends, friendStatus, friendFeed, friendAsks, friendMessages, users } = schema;
type Status = typeof friendStatus.$inferSelect;
type Action<K extends FriendsParsed["action"]> = Extract<FriendsParsed, { action: K }>;
type NewEntry = FeedEntry extends infer E ? (E extends FeedEntry ? Omit<E, "n" | "pid" | "name" | "id" | "k"> : never) : never;

export class FriendsRefused extends Error {
  constructor(readonly code: FriendsError) {
    super(code);
  }
}

/**
 * Requests per person in the current minute. Only in the memory of this server instance (there are few): two queries
 * for every poll would cost more than what they guard. What others notice is counted in the database.
 */
const mMinute = new Map<string, number>();
let nMinute = 0;
function takeMinute(sMe: string, nNow: number): boolean {
  const nThis = Math.floor(nNow / 60_000);
  if (nThis !== nMinute) mMinute.clear();
  nMinute = nThis;
  const n = (mMinute.get(sMe) ?? 0) + 1;
  mMinute.set(sMe, n);
  return n <= N_FRIENDS_RATE_MAX;
}

export async function takeFriendsLimit(db: Db, sMe: string, sAction: FriendsParsed["action"], nNow: number): Promise<boolean> {
  if (!takeMinute(sMe, nNow)) return false;
  if (sAction === "ask") return takeRateLimit(db, `frask:${sMe}`, nNow, N_ASK_RATE_MAX);
  if (sAction === "say") return takeRateLimit(db, `frsay:${sMe}`, nNow, N_SAY_RATE_MAX);
  if (sAction === "add" || sAction === "who") return takeRateLimit(db, `fradd:${sMe}`, nNow, N_ADD_RATE_MAX, N_HOUR_MS);
  return true;
}

const prefsOf = (s: Pick<Status, "prefs"> | null | undefined): FriendPrefs | null => (s?.prefs as FriendPrefs | null | undefined) ?? null;
/** Hidden from everybody: chosen, or never asked. */
const isHidden = (prefs: FriendPrefs | null, nNow: number): boolean => prefs === null || prefs.hide === "on" || (prefs.hide === "day" && (prefs.nUntil ?? 0) > nNow);

async function statusOf(db: Db, sMe: string, nNow: number): Promise<Status> {
  const [found] = await db.select().from(friendStatus).where(eq(friendStatus.userId, sMe));
  if (found) return found;
  await db
    .insert(friendStatus)
    .values({ userId: sMe, code: randomBytes(9).toString("base64url"), prefs: null, lastSeen: nNow, now: null, startedAt: null, watchAt: null, numbers: null })
    .onDuplicateKeyUpdate({ set: { lastSeen: nNow } });
  const [made] = await db.select().from(friendStatus).where(eq(friendStatus.userId, sMe));
  return made as Status;
}

const NOTHING: Doing = { event: null, type: "", best: null, log: [], aStats: [], scramble: null, room: null };

/** Keeps what the device says, as far as the person shares it. */
async function keep(db: Db, before: Status, request: FriendsParsed, nNow: number): Promise<Status> {
  const prefs = request.action === "prefs" ? request.prefs : prefsOf(before);
  const bHidden = isHidden(prefs, nNow) || !prefs?.bOnline;
  const bSolving = !bHidden && prefs?.bSolving === true;
  const told = request.doing ?? (before.now as Doing | null);
  const now: Doing | null = bHidden || !told ? null : bSolving ? told : { ...NOTHING, room: told.room };
  const startedAt = bSolving && request.bRunning ? (before.startedAt ?? nNow) : null;
  const numbers = isHidden(prefs, nNow) || !prefs?.bNumbers ? null : request.action === "numbers" ? request.numbers : before.numbers;
  const bPrefs = request.action === "prefs";
  const bChanged = bPrefs || startedAt !== before.startedAt || numbers !== before.numbers || (now === null) !== (before.now === null) || request.doing !== undefined || (request.bWatch && (before.watchAt ?? 0) <= nNow - N_SEEN_WRITE_MS);
  if (!bChanged && before.lastSeen > nNow - N_SEEN_WRITE_MS) return before;
  const patch = { prefs, lastSeen: nNow, now, startedAt, numbers, watchAt: request.bWatch ? nNow : before.watchAt };
  await db.update(friendStatus).set(patch).where(eq(friendStatus.userId, before.userId));
  return { ...before, ...patch };
}

/** The friends of a person: both said yes. */
async function friendRows(db: Db, sMe: string) {
  const aRows = await db
    .select({ row: friends, name: users.name, status: friendStatus })
    .from(friends)
    .innerJoin(users, sql`${users.id} = if(${friends.userId} = ${sMe}, ${friends.friendId}, ${friends.userId})`)
    .leftJoin(friendStatus, eq(friendStatus.userId, users.id))
    .where(or(eq(friends.userId, sMe), eq(friends.friendId, sMe)))
    .orderBy(asc(friends.at));
  const mPeople = new Map<string, { id: string; name: string; status: Status | null; mine: typeof friends.$inferSelect | null; theirs: typeof friends.$inferSelect | null }>();
  for (const { row, name, status } of aRows) {
    const bMine = row.userId === sMe;
    const id = bMine ? row.friendId : row.userId;
    const old = mPeople.get(id) ?? { id, name, status, mine: null, theirs: null };
    mPeople.set(id, { ...old, ...(bMine ? { mine: row } : { theirs: row }) });
  }
  return [...mPeople.values()];
}
type Row = Awaited<ReturnType<typeof friendRows>>[number];
const isFriend = (p: Row): boolean => p.mine?.on === true && p.theirs?.on === true;
/** Shows nothing to the one who asks. */
const isDark = (p: Row, nNow: number): boolean => isHidden(prefsOf(p.status), nNow) || p.theirs?.blind === true;

function friendFor(p: Row, nNow: number): Friend {
  const prefs = prefsOf(p.status);
  const base: Friend = { id: p.id, name: p.name, bHidden: isDark(p, nNow), bAsks: prefs?.bAsks !== false, bBlind: p.mine?.blind === true, bOnline: false, nSeenAt: null, doing: null, nStartedAt: null };
  if (base.bHidden || !p.status || !prefs?.bOnline) return base;
  const { lastSeen, startedAt } = p.status;
  const bOnline = lastSeen > nNow - N_ONLINE_MS;
  return {
    ...base,
    bOnline,
    nSeenAt: lastSeen,
    doing: bOnline ? (p.status.now as Doing | null) : null,
    nStartedAt: bOnline && startedAt !== null && startedAt > nNow - N_RUNNING_MAX_MS ? startedAt : null,
  };
}

async function feedFor(db: Db, sMe: string, aFriends: readonly Row[], nSince: number, nNow: number): Promise<FriendsFeed[]> {
  const mNames = new Map(aFriends.map((p) => [p.id, p.name]));
  // Reactions are made for the friends; PBs and races are activity.
  const aTalk = aFriends.filter((p) => p.theirs?.blind !== true).map((p) => p.id);
  const aPbs = aFriends.filter((p) => !isDark(p, nNow) && prefsOf(p.status)?.bPbs).map((p) => p.id);
  const bOwn = eq(friendFeed.userId, sMe);
  const aRows = await db
    .select()
    .from(friendFeed)
    .where(
      and(
        gt(friendFeed.n, nSince),
        // Messages were taken out on 2027-01-01; the stored ones go after N_FEED_KEEP_MS.
        ne(friendFeed.kind, "msg"),
        gt(friendFeed.at, nNow - N_FEED_KEEP_MS),
        or(bOwn, aTalk.length > 0 ? and(inArray(friendFeed.userId, aTalk), eq(friendFeed.kind, "re")) : undefined, aPbs.length > 0 ? and(inArray(friendFeed.userId, aPbs), inArray(friendFeed.kind, ["pb", "win", "gone"])) : undefined),
      ),
    )
    .orderBy(desc(friendFeed.n))
    .limit(nSince === 0 ? N_FEED_FIRST : N_FEED_MAX);
  return aRows.reverse().map((r) => ({ at: r.at, entry: { ...(r.data as NewEntry), k: r.kind, n: r.n, pid: r.userId, name: r.userId === sMe ? "" : (mNames.get(r.userId) ?? ""), id: r.id } as FeedEntry }));
}

const askFor = (r: { ask: typeof friendAsks.$inferSelect; name: string }, sMe: string): Ask => ({
  id: r.ask.fromId === sMe ? r.ask.toId : r.ask.fromId,
  name: r.name,
  kind: r.ask.kind as AskKind,
  code: r.ask.code,
  race: r.ask.race as RaceRules | null,
  answer: r.ask.answer as Ask["answer"],
  at: r.ask.at,
});

async function asksFor(db: Db, sMe: string, nNow: number): Promise<Pick<FriendsState, "asksIn" | "asksOut">> {
  const aRows = await db
    .select({ ask: friendAsks, name: users.name })
    .from(friendAsks)
    .innerJoin(users, sql`${users.id} = if(${friendAsks.fromId} = ${sMe}, ${friendAsks.toId}, ${friendAsks.fromId})`)
    .where(and(or(eq(friendAsks.fromId, sMe), eq(friendAsks.toId, sMe)), gt(friendAsks.at, nNow - N_ASK_KEEP_MS)))
    .orderBy(asc(friendAsks.at));
  return {
    asksIn: aRows.filter((r) => r.ask.toId === sMe && r.ask.answer === "").map((r) => askFor(r, sMe)),
    asksOut: aRows.filter((r) => r.ask.fromId === sMe).map((r) => askFor(r, sMe)),
  };
}

const messageFor = (r: typeof friendMessages.$inferSelect, sMe: string): ChatMessage => ({ n: r.n, id: r.id, bMine: r.fromId === sMe, text: r.text, at: r.at });
const between = (sA: string, sB: string) => or(and(eq(friendMessages.fromId, sA), eq(friendMessages.toId, sB)), and(eq(friendMessages.fromId, sB), eq(friendMessages.toId, sA)));

/** The newest message with every friend, and what is not read yet. */
async function chatsFor(db: Db, sMe: string, aFriends: readonly Row[], nNow: number): Promise<Chat[]> {
  if (aFriends.length === 0) return [];
  const other = sql<string>`if(${friendMessages.fromId} = ${sMe}, ${friendMessages.toId}, ${friendMessages.fromId})`;
  const aSums = await db
    .select({ id: other, n: sql<number>`max(${friendMessages.n})`, nUnread: sql<number>`sum(${friendMessages.toId} = ${sMe} and not ${friendMessages.bRead})` })
    .from(friendMessages)
    .where(and(or(eq(friendMessages.fromId, sMe), eq(friendMessages.toId, sMe)), gt(friendMessages.at, nNow - N_CHAT_KEEP_MS)))
    .groupBy(other);
  const aOf = aSums.filter((c) => aFriends.some((p) => p.id === c.id));
  if (aOf.length === 0) return [];
  const aLast = await db
    .select()
    .from(friendMessages)
    .where(inArray(friendMessages.n, aOf.map((c) => Number(c.n))))
    .orderBy(desc(friendMessages.n));
  return aLast.map((r) => {
    const last = messageFor(r, sMe);
    const id = last.bMine ? r.toId : r.fromId;
    return { id, last, nUnread: Number(aOf.find((c) => c.id === id)?.nUnread ?? 0) };
  });
}

/** The chat of two friends; what the other one wrote is read now. */
async function readChat(db: Db, sMe: string, sOther: string, nNow: number): Promise<ChatMessage[]> {
  const aRows = await db
    .select()
    .from(friendMessages)
    .where(and(between(sMe, sOther), gt(friendMessages.at, nNow - N_CHAT_KEEP_MS)))
    .orderBy(desc(friendMessages.n))
    .limit(N_CHAT_MAX);
  const nLast = aRows[0]?.n;
  // Only up to what is handed out: one that arrives meanwhile stays unread.
  if (nLast !== undefined && aRows.some((r) => r.toId === sMe && !r.bRead))
    await db.update(friendMessages).set({ bRead: true }).where(and(eq(friendMessages.fromId, sOther), eq(friendMessages.toId, sMe), lte(friendMessages.n, nLast)));
  return aRows.reverse().map((r) => messageFor(r, sMe));
}

async function onSay(db: Db, sMe: string, { id, to, text }: Action<"say">, aFriends: readonly Row[], nNow: number): Promise<void> {
  if (!aFriends.some((p) => p.id === to)) throw new FriendsRefused("gone");
  await db.delete(friendMessages).where(lt(friendMessages.at, nNow - N_CHAT_KEEP_MS));
  await db
    .insert(friendMessages)
    .values({ fromId: sMe, toId: to, at: nNow, id, text, bRead: false })
    .onDuplicateKeyUpdate({ set: { id: sql`${friendMessages.id}` } });
}

async function addFeed(db: Db, sMe: string, sKind: FeedEntry["k"], sId: string, data: object, nNow: number): Promise<void> {
  await db.delete(friendFeed).where(lt(friendFeed.at, nNow - N_FEED_KEEP_MS));
  await db.insert(friendFeed).values({ userId: sMe, at: nNow, kind: sKind, id: sId, data });
}

/** The same entry again (a lost answer, a penalty back and forth) is not told twice. */
async function newestOf(db: Db, sMe: string, sId: string, aKinds: FeedEntry["k"][]) {
  const [row] = await db
    .select()
    .from(friendFeed)
    .where(and(eq(friendFeed.userId, sMe), eq(friendFeed.id, sId), inArray(friendFeed.kind, aKinds)))
    .orderBy(desc(friendFeed.n))
    .limit(1);
  return row ?? null;
}

async function onPb(db: Db, me: Status, { id, event, pbs }: Action<"pb">, nNow: number): Promise<void> {
  const old = await newestOf(db, me.userId, id, ["pb", "gone"]);
  if (pbs.length === 0) {
    // Taken back is always possible, also while hidden.
    if (old?.kind === "pb") await addFeed(db, me.userId, "gone", id, {}, nNow);
    return;
  }
  const prefs = prefsOf(me);
  if (isHidden(prefs, nNow) || !prefs?.bPbs) return;
  if (old?.kind === "pb" && JSON.stringify((old.data as { pbs: unknown }).pbs) === JSON.stringify(pbs)) return;
  await addFeed(db, me.userId, "pb", id, { event, pbs }, nNow);
}

const pair = (sA: string, sB: string) => or(and(eq(friends.userId, sA), eq(friends.friendId, sB)), and(eq(friends.userId, sB), eq(friends.friendId, sA)));

/** Both are friends from now on. */
async function befriend(db: Db, sMe: string, sOther: string, nNow: number): Promise<void> {
  for (const sId of [sMe, sOther]) {
    const [count] = await db.select({ n: sql<number>`count(*)` }).from(friends).where(and(eq(friends.userId, sId), eq(friends.on, true)));
    if (Number(count?.n ?? 0) >= N_FRIENDS_MAX) throw new FriendsRefused("full");
  }
  await db
    .insert(friends)
    .values([
      { userId: sMe, friendId: sOther, at: nNow, on: true, blind: false },
      { userId: sOther, friendId: sMe, at: nNow, on: true, blind: false },
    ])
    .onDuplicateKeyUpdate({ set: { on: true } });
}

async function onAdd(db: Db, sMe: string, { wcaId, code }: Action<"add">, aPeople: readonly Row[], nNow: number): Promise<void> {
  const [other] = code
    ? await db.select({ id: friendStatus.userId }).from(friendStatus).where(eq(friendStatus.code, code))
    : wcaId
      ? await db.select({ id: users.id }).from(users).where(eq(users.wcaId, wcaId))
      : [];
  // Somebody without Timeroni: not told, or anybody could find out who uses it.
  if (!other || other.id === sMe) return;
  const known = aPeople.find((p) => p.id === other.id);
  if (known && isFriend(known)) return;
  // With the other's link, or when the other has asked already, it is a yes from both.
  if (code || known?.theirs) return befriend(db, sMe, other.id, nNow);
  if (aPeople.filter((p) => p.mine && !p.theirs).length >= N_FRIENDS_MAX) throw new FriendsRefused("full");
  await db
    .insert(friends)
    .values({ userId: sMe, friendId: other.id, at: nNow, on: false, blind: false })
    .onDuplicateKeyUpdate({ set: { at: nNow } });
}

async function onAsk(db: Db, sMe: string, request: Action<"ask">, aFriends: readonly Row[], nNow: number): Promise<void> {
  await db.delete(friendAsks).where(lt(friendAsks.at, nNow - N_ASK_KEEP_MS));
  // One thing at a time: a question for another room takes the place of the old one.
  await db.delete(friendAsks).where(and(eq(friendAsks.fromId, sMe), or(sql`${friendAsks.code} <> ${request.code}`, sql`${friendAsks.kind} <> ${request.kind}`)));
  const aTo = aFriends.filter((p) => request.to.includes(p.id) && prefsOf(p.status)?.bAsks !== false);
  if (aTo.length === 0) return;
  const race = request.kind === "race" ? (request.race ?? null) : null;
  await db
    .insert(friendAsks)
    .values(aTo.map((p) => ({ fromId: sMe, toId: p.id, at: nNow, kind: request.kind, code: request.code, race, answer: "" })))
    .onDuplicateKeyUpdate({ set: { at: nNow, kind: request.kind, code: request.code, race, answer: "" } });
}

async function act(db: Db, me: Status, request: FriendsParsed, aPeople: readonly Row[], nNow: number): Promise<void> {
  const sMe = me.userId;
  const aFriends = aPeople.filter(isFriend);
  switch (request.action) {
    case "pb":
      return onPb(db, me, request, nNow);
    case "win": {
      const prefs = prefsOf(me);
      if (isHidden(prefs, nNow) || !prefs?.bPbs || (await newestOf(db, sMe, request.id, ["win"]))) return;
      return addFeed(db, sMe, "win", request.id, { text: `won a race in ${getEvent(request.event).name}, ${request.nPeople} people` }, nNow);
    }
    case "say":
      return onSay(db, sMe, request, aFriends, nNow);
    case "react": {
      const aOf = aFriends.map((p) => p.id);
      if (aOf.length === 0) return;
      const [pb] = await db.select({ n: friendFeed.n }).from(friendFeed).where(and(inArray(friendFeed.userId, aOf), eq(friendFeed.id, request.id), eq(friendFeed.kind, "pb"))).limit(1);
      if (pb) await addFeed(db, sMe, "re", request.id, { word: request.word }, nNow);
      return;
    }
    case "add":
      return onAdd(db, sMe, request, aPeople, nNow);
    case "accept": {
      const other = aPeople.find((p) => p.id === request.id);
      if (!other?.theirs || other.mine) return;
      if (request.bYes) return befriend(db, sMe, request.id, nNow);
      await db.delete(friends).where(pair(sMe, request.id));
      return;
    }
    case "remove":
      await db.delete(friends).where(pair(sMe, request.id));
      await db.delete(friendMessages).where(between(sMe, request.id));
      await db.delete(friendAsks).where(or(and(eq(friendAsks.fromId, sMe), eq(friendAsks.toId, request.id)), and(eq(friendAsks.fromId, request.id), eq(friendAsks.toId, sMe))));
      return;
    case "blind":
      await db.update(friends).set({ blind: request.bOn }).where(and(eq(friends.userId, sMe), eq(friends.friendId, request.id), eq(friends.on, true)));
      return;
    case "ask":
      return onAsk(db, sMe, request, aFriends, nNow);
    case "unask":
      await db.delete(friendAsks).where(and(eq(friendAsks.fromId, sMe), request.id === undefined ? undefined : eq(friendAsks.toId, request.id)));
      return;
    case "answer":
      await db.update(friendAsks).set({ answer: request.bYes ? "yes" : "no" }).where(and(eq(friendAsks.fromId, request.id), eq(friendAsks.toId, sMe)));
      return;
  }
}

/** One request of a signed-in person; every answer is the whole picture, only the feed goes on from nSince. */
export async function handleFriends(db: Db, sMe: string, request: FriendsParsed, nNow: number): Promise<FriendsState> {
  const me = await keep(db, await statusOf(db, sMe, nNow), request, nNow);
  let aPeople = await friendRows(db, sMe);
  if (request.action !== "poll") {
    await act(db, me, request, aPeople, nNow);
    if (["add", "accept", "remove", "blind"].includes(request.action)) aPeople = await friendRows(db, sMe);
  }
  const aFriends = aPeople.filter(isFriend);
  const sChat = request.action === "chat" ? request.id : request.action === "say" ? request.to : null;
  const messages = sChat !== null && aFriends.some((p) => p.id === sChat) ? await readChat(db, sMe, sChat, nNow) : undefined;
  const stranger = ({ id, name }: Row) => ({ id, name });
  const state: FriendsState = {
    nNow,
    sMe,
    sCode: me.code,
    prefs: prefsOf(me),
    friends: aFriends.map((p) => friendFor(p, nNow)),
    aRequests: aPeople.filter((p) => p.theirs && !p.mine).map(stranger),
    asked: aPeople.filter((p) => p.mine && !p.theirs).map(stranger),
    ...(await asksFor(db, sMe, nNow)),
    chats: await chatsFor(db, sMe, aFriends, nNow),
    ...(messages ? { messages } : {}),
    bWatched: aFriends.some((p) => (p.status?.watchAt ?? 0) > nNow - N_WATCH_MS && p.mine?.blind !== true),
    feed: await feedFor(db, sMe, aFriends, request.nSince, nNow),
  };
  if (request.action === "ranking") {
    const aShown = aFriends.filter((p) => !isDark(p, nNow) && prefsOf(p.status)?.bNumbers && p.status?.numbers);
    state.numbers = Object.fromEntries(aShown.map((p) => [p.id, p.status?.numbers as Numbers]));
  }
  if (request.action === "who") {
    const [other] = await db.select({ id: users.id, name: users.name }).from(friendStatus).innerJoin(users, eq(users.id, friendStatus.userId)).where(eq(friendStatus.code, request.code));
    state.who = other ?? null;
  }
  return state;
}
