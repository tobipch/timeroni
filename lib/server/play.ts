import { and, asc, desc, eq, gt, inArray, lt, sql } from "drizzle-orm";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";
import { canStop, isIn, N_MAX_PLAYERS, N_MIN_PLAYERS, newPlayer, newRound, type Base, type Fair, type Game, type GameType } from "@/lib/play/game";
import type { PbClaim } from "@/lib/play/history";
import { N_LOG_MAX, type FeedEntry, type MyRoom, type PersonSolve, type PgMember, type PgParsedRequest, type PgResponse, type PgRooms, type PgState, type RoomKind } from "@/lib/play/protocol";
import { getEvent, type EventId } from "@/lib/scramble/events";
import { authed, createRoom, hashToken, isIdle, joinRoom, leaveRoom, N_INACTIVE_MS, N_SEEN_WRITE_MS, RoomError, type PeopleTables, type Tx } from "@/lib/server/rooms";
import { begin, dropPlayer, finish, mustSolve, N_AFTER_PENALTY_MS, N_JOIN_MS, N_RUNNING_MAX_MS, resume, settle, winId, type Note, type People } from "@/lib/server/playGame";
import { formatResult } from "@/lib/timer/time";

/**
 * Playground and Battle royale rooms (people, tokens and codes as in lib/server/rooms.ts). In a Playground everyone
 * solves what they like; it stays open for a day after the last person has left, with its messages. A Battle royale
 * room has one game after the other and goes with the last player. The row lock on the room keeps its changes in order.
 */

/** Requests per minute and device: polling (30 to 60), and two or three requests per solve. */
export const N_PG_RATE_MAX = 200;
/** A Playground without anybody closes after a day (user decision 2026-12-31). */
export const N_PLAYGROUND_KEEP_MS = 24 * 3_600_000;
/** Feed entries a device gets when it comes in, and how many a room keeps. */
const N_FEED_FIRST = 100;
export const N_FEED_KEEP = 300;
/** Back within this time is not news ("Mia joined"). */
const N_QUIET_RETURN_MS = 10 * 60_000;
const N_FEED_MAX = 500;

const T: PeopleTables = { rooms: schema.pgRooms, members: schema.pgMembers };
const { pgRooms, pgMembers, pgFeed } = schema;
type Room = typeof pgRooms.$inferSelect;
type Member = typeof pgMembers.$inferSelect;
type InRoomRequest = Exclude<PgParsedRequest, { action: "create" | "rooms" }>;
type NewEntry = FeedEntry extends infer E ? (E extends FeedEntry ? Omit<E, "n"> : never) : never;

const logOf = (m: Member): PersonSolve[] => (m.log as PersonSolve[] | null) ?? [];
const isHere = (m: Member, nNow: number): boolean => m.active && m.lastSeen >= nNow - N_INACTIVE_MS;

/** One request's view of the room; what changed is written at the end. */
class Visit {
  readonly mMembers: Map<string, Member>;
  readonly aFeed: NewEntry[] = [];
  readonly aDirty = new Set<string>();
  game: Game | null;
  nGames: number;
  bChanged = false;

  constructor(
    readonly room: Room,
    aMembers: readonly Member[],
    readonly sPid: string,
    readonly nNow: number,
  ) {
    this.mMembers = new Map(aMembers.map((m) => [m.pid, m]));
    this.game = room.game as Game | null;
    this.nGames = room.gameN;
  }

  get me(): Member {
    const me = this.mMembers.get(this.sPid);
    if (!me) throw new RoomError("auth", 403);
    return me;
  }

  readonly people: People = {
    isHere: (sPid) => {
      const m = this.mMembers.get(sPid);
      return m !== undefined && isHere(m, this.nNow);
    },
    isRunning: (sPid) => {
      const nStart = this.mMembers.get(sPid)?.startedAt ?? null;
      return nStart !== null && nStart > this.nNow - N_RUNNING_MAX_MS;
    },
  };

  change(sPid: string, patch: Partial<Member>): void {
    const m = this.mMembers.get(sPid);
    if (!m) return;
    this.mMembers.set(sPid, { ...m, ...patch });
    this.aDirty.add(sPid);
    this.bChanged = true;
  }

  add(entry: NewEntry): void {
    this.aFeed.push(entry);
    this.bChanged = true;
  }

  note({ pid, name, text, sWinId }: Note): void {
    this.add(sWinId === undefined ? { k: "sys", pid, name, text } : { k: "win", pid, name, text, id: sWinId });
  }

  setGame(game: Game | null): void {
    this.game = game;
    this.bChanged = true;
  }
}

function newGame(visit: Visit, options: { type: GameType; event: EventId; n: number; fair: Fair; aAsked: string[] }, base: Base | null): Game {
  const { type, event, n, fair, aAsked } = options;
  const me = visit.me;
  visit.nGames++;
  return {
    nId: visit.nGames,
    type,
    by: me.pid,
    event,
    n,
    fair,
    st: "join",
    aAsked,
    aNo: [],
    players: [newPlayer({ type, n }, me.pid, me.name, base)],
    nRound: 0,
    cur: newRound(),
    sNext: null,
    nUntil: type === "race" ? visit.nNow + N_JOIN_MS : null,
    bLast: false,
    bStopped: false,
  };
}

const isFree = (game: Game | null): boolean => game === null || game.st === "end";
/** Without a number of one's own a fair game is not possible. */
const isBaseMissing = (fair: Fair, base: Base | null): boolean => fair !== "real" && base === null;

function addPbs(visit: Visit, sId: string, sEvent: string, pbs: readonly PbClaim[], bHad: boolean): void {
  const { pid, name } = visit.me;
  if (pbs.length > 0) visit.add({ k: "pb", pid, name, id: sId, event: sEvent, pbs: [...pbs] });
  else if (bHad) visit.add({ k: "gone", pid, name, id: sId });
}

function onSolve(visit: Visit, request: Extract<InRoomRequest, { action: "solve" }>): void {
  const { game, me } = visit;
  const { id, ms, pen, event, scramble, dare } = request;
  const aLog = logOf(me);
  // Sent again after a lost answer.
  if (aLog.some((s) => s.id === id) || game?.cur.res[me.pid]?.id === id) return;
  const pbs = pen === "dnf" ? [] : request.pbs;
  if (request.game && game?.nId === request.game.nId && game.nRound === request.game.nRound && game.event === event && game.cur.scramble !== null && mustSolve(game, me.pid)) {
    game.cur.res[me.pid] = { id, ms, pen };
    const sNext = request.game.next;
    if (sNext && sNext !== game.cur.scramble) game.sNext ??= sNext;
    visit.setGame(game);
  }
  const bOwnEvent = me.event === event;
  visit.change(me.pid, { startedAt: null, ...(bOwnEvent ? { log: [...aLog, { id, ms, pen, bPb: pbs.length > 0 }].slice(-N_LOG_MAX), scramble, best: bestWith(me.best, pbs) } : {}) });
  addPbs(visit, id, event, pbs, false);
  const other = dare && visit.mMembers.get(dare.pid);
  const theirs = other && logOf(other).find((s) => s.id === dare.id);
  if (other && theirs) visit.note({ pid: me.pid, name: me.name, text: `tried the scramble of ${other.name}: ${formatResult(ms, pen, 2)}, ${other.name} did ${formatResult(theirs.ms, theirs.pen, 2)}` });
}

const bestWith = (nBest: number | null, pbs: readonly PbClaim[]): number | null => pbs.find((p) => p.kind === "single")?.ms ?? nBest;

function onPenalty(visit: Visit, request: Extract<InRoomRequest, { action: "penalty" }>): void {
  const { game, me } = visit;
  const { id, pen } = request;
  const aLog = logOf(me);
  const told = aLog.find((s) => s.id === id);
  const pbs = pen === "dnf" ? [] : request.pbs;
  const mine = game?.cur.res[me.pid];
  if (game && mine?.id === id && mine.pen !== pen && (game.st === "solve" || game.st === "result")) {
    mine.pen = pen;
    // Time to see what it changed.
    if (game.st === "result") game.nUntil = Math.max(game.nUntil ?? 0, visit.nNow + N_AFTER_PENALTY_MS);
    visit.setGame(game);
  }
  if (!told || told.pen === pen) return;
  visit.change(me.pid, { log: aLog.map((s) => (s === told ? { ...s, pen, bPb: pbs.length > 0 } : s)), best: bestWith(me.best, pbs) });
  addPbs(visit, id, me.event ?? "", pbs, told.bPb);
}

/** Deleted on the device: gone for the others, too. The scramble shown is the newest solve's, so it goes with it. */
function onUnsolve(visit: Visit, id: string): void {
  const { me } = visit;
  const aLog = logOf(me);
  const told = aLog.find((s) => s.id === id);
  if (!told) return;
  visit.change(me.pid, { log: aLog.filter((s) => s !== told), ...(aLog.at(-1) === told ? { scramble: null } : {}) });
  addPbs(visit, id, "", [], told.bPb);
}

function onEvent(visit: Visit, event: EventId | null, nBest: number | null): void {
  const { me } = visit;
  if (me.event === event) {
    if (me.best !== nBest) visit.change(me.pid, { best: nBest });
    return;
  }
  visit.change(me.pid, { event, best: nBest, log: [], scramble: null, startedAt: null });
  if (visit.room.kind === "playground") visit.note({ pid: me.pid, name: me.name, text: event ? `switched to ${getEvent(event).name}` : "took a break from solving" });
}

function onAnswer(visit: Visit, game: Game, bYes: boolean, base: Base | null): void {
  const { me } = visit;
  if (game.st !== "join" || game.players.some((p) => p.pid === me.pid)) return;
  if (!bYes) {
    if (game.aNo.includes(me.pid)) return;
    game.aNo.push(me.pid);
  } else {
    if (isBaseMissing(game.fair, base) || game.players.length >= N_MAX_PLAYERS || (game.type === "race" && !game.aAsked.includes(me.pid))) return;
    game.aNo = game.aNo.filter((s) => s !== me.pid);
    game.players.push(newPlayer(game, me.pid, me.name, base));
  }
  visit.setGame(game);
}

function onStop(visit: Visit, game: Game): void {
  if (!canStop(game, visit.sPid)) return;
  if (game.nRound === 1 && !game.cur.bDone) {
    visit.note({ pid: visit.sPid, name: visit.me.name, text: "stopped the race before the first point" });
    visit.setGame(null);
    return;
  }
  // An unfinished round does not count.
  if (!game.cur.bDone) game.cur = newRound();
  game.bStopped = true;
  const aNotes: Note[] = [];
  finish(game, visit.nNow, aNotes);
  aNotes.forEach((n) => visit.note(n));
}

function onQuit(visit: Visit, game: Game): void {
  const { me } = visit;
  if (game.st === "end" || !game.players.some((p) => p.pid === me.pid)) return;
  if (game.st !== "join") dropPlayer(game, me.pid);
  else if (game.type === "race" && game.by === me.pid) {
    visit.note({ pid: me.pid, name: me.name, text: "called the race off" });
    visit.setGame(null);
    return;
  } else {
    game.players = game.players.filter((p) => p.pid !== me.pid);
    game.aNo.push(me.pid);
  }
  visit.setGame(game);
}

/** Everything about races and the royale; `request.nId` keeps late requests away from a newer game. */
function onGame(visit: Visit, request: InRoomRequest): void {
  const { me } = visit;
  if (request.action === "race") {
    const aAsked = [...new Set(request.asked)].filter((s) => s !== me.pid && visit.people.isHere(s));
    if (visit.room.kind !== "playground" || !isFree(visit.game) || aAsked.length === 0 || isBaseMissing(request.fair, request.base)) return;
    visit.setGame(newGame(visit, { type: "race", event: request.event, n: request.n, fair: request.fair, aAsked }, request.base));
    return;
  }
  const { game } = visit;
  if (!game || !("nId" in request) || request.nId !== game.nId) return;
  switch (request.action) {
    case "answer":
      onAnswer(visit, game, request.bYes, request.base);
      break;
    case "start": {
      if (game.st !== "join" || game.by !== me.pid || game.players.length < N_MIN_PLAYERS[game.type]) break;
      const aNotes: Note[] = [];
      begin(game, aNotes);
      aNotes.forEach((n) => visit.note(n));
      visit.setGame(game);
      break;
    }
    case "scramble":
      // Only the first scramble of a round counts.
      if (game.st === "solve" && request.nRound === game.nRound && game.cur.scramble === null) game.cur.scramble = request.scramble;
      else if (game.st === "result" && request.nRound === game.nRound + 1 && game.sNext === null && request.scramble !== game.cur.scramble) game.sNext = request.scramble;
      else break;
      visit.setGame(game);
      break;
    case "stop":
      onStop(visit, game);
      break;
    case "more":
      if (game.st !== "end" || !game.bStopped || !isIn(game, me.pid) || game.players.filter((p) => !p.nOut && !p.bLeft && visit.people.isHere(p.pid)).length < 2) break;
      resume(game);
      visit.add({ k: "gone", pid: me.pid, name: me.name, id: winId(game) });
      visit.setGame(game);
      break;
    case "again": {
      if (game.st !== "end" || isBaseMissing(game.fair, request.base)) break;
      const aAsked = game.players.map((p) => p.pid).filter((s) => s !== me.pid && visit.people.isHere(s));
      if (game.type === "race" && aAsked.length === 0) break;
      visit.setGame(newGame(visit, { type: game.type, event: game.event, n: game.n, fair: game.fair, aAsked }, request.base));
      break;
    }
    case "quit":
      onQuit(visit, game);
      break;
  }
}

function moveOn(visit: Visit): void {
  if (!visit.game) return;
  const aNotes: Note[] = [];
  const settled = settle(visit.game, visit.people, visit.nNow, aNotes);
  aNotes.forEach((n) => visit.note(n));
  if (settled.bChanged) visit.setGame(settled.game);
}

async function save(tx: Tx, visit: Visit): Promise<void> {
  const { room, nNow } = visit;
  for (const sPid of visit.aDirty) {
    const m = visit.mMembers.get(sPid);
    if (!m) continue;
    const { event, best, log, scramble, startedAt, active, lastSeen, since } = m;
    await tx.update(pgMembers).set({ event, best, log, scramble, startedAt, active, lastSeen, since }).where(and(eq(pgMembers.room, room.code), eq(pgMembers.pid, sPid)));
  }
  const nLast = room.feedN + visit.aFeed.length;
  if (visit.aFeed.length > 0) {
    await tx.insert(pgFeed).values(visit.aFeed.map((data, i) => ({ room: room.code, n: room.feedN + i + 1, data })));
    await tx.delete(pgFeed).where(and(eq(pgFeed.room, room.code), lt(pgFeed.n, nLast - N_FEED_KEEP)));
  }
  await tx
    .update(pgRooms)
    .set({ version: sql`${pgRooms.version} + 1`, updatedAt: nNow, feedN: nLast, gameN: visit.nGames, game: visit.game })
    .where(eq(pgRooms.code, room.code));
}

/** The game as one player may see it: the others' times of the open round only once the own one is in. */
function gameFor(game: Game | null, sPid: string): PgState["game"] {
  if (!game) return null;
  const bSecret = mustSolve(game, sPid);
  return { ...game, sNext: null, cur: { ...game.cur, res: bSecret ? {} : game.cur.res }, aDone: Object.keys(game.cur.res) };
}

const memberFor = (m: Member, nNow: number): PgMember => ({
  pid: m.pid,
  name: m.name,
  bActive: m.active,
  event: m.event,
  best: m.best,
  log: logOf(m),
  sScramble: m.scramble,
  nStartedAt: m.startedAt !== null && m.startedAt > nNow - N_RUNNING_MAX_MS ? m.startedAt : null,
});

async function roomState(tx: Tx, sCode: string, sPid: string, nSince: number, nNow: number): Promise<PgState> {
  const [room] = await tx.select().from(pgRooms).where(eq(pgRooms.code, sCode));
  if (!room) throw new RoomError("room", 404);
  const aMembers = await tx.select().from(pgMembers).where(eq(pgMembers.room, sCode)).orderBy(asc(pgMembers.joinedAt), asc(pgMembers.pid));
  const aRows = await tx
    .select()
    .from(pgFeed)
    .where(and(eq(pgFeed.room, sCode), gt(pgFeed.n, nSince)))
    .orderBy(desc(pgFeed.n))
    .limit(nSince === 0 ? N_FEED_FIRST : N_FEED_MAX);
  return {
    code: room.code,
    kind: room.kind as RoomKind,
    nVersion: room.version,
    nNow,
    members: aMembers.filter((m) => m.active || m.pid === sPid).map((m) => memberFor(m, nNow)),
    game: gameFor(room.game as Game | null, sPid),
    rounds: aRows.reverse().map((r) => ({ ...(r.data as NewEntry), n: r.n }) as FeedEntry),
  };
}

/** The Playgrounds this device has been in and that are still open: who is there, or when they close. */
async function myRooms(db: Db, request: Extract<PgParsedRequest, { action: "rooms" }>, nNow: number): Promise<PgRooms> {
  if (request.codes.length === 0) return { rooms: [], nNow };
  const aMembers = await db
    .select({ member: pgMembers })
    .from(pgMembers)
    .innerJoin(pgRooms, eq(pgRooms.code, pgMembers.room))
    .where(and(inArray(pgMembers.room, request.codes), eq(pgRooms.kind, request.kind)))
    .orderBy(asc(pgMembers.joinedAt));
  const sHash = hashToken(request.token);
  const rooms = [...new Set(request.codes)].flatMap((code): MyRoom[] => {
    const aHere = aMembers.map((r) => r.member).filter((m) => m.room === code);
    // The codes are guesses for whoever has not been in the room.
    if (!aHere.some((m) => m.pid === request.pid && m.tokenHash === sHash)) return [];
    const nLastSeen = Math.max(...aHere.map((m) => m.lastSeen));
    if (nLastSeen < nNow - N_PLAYGROUND_KEEP_MS) return [];
    const names = aHere.filter((m) => isHere(m, nNow) && m.pid !== request.pid).map((m) => m.name);
    return [{ code, names, nClosesAt: names.length > 0 ? null : nLastSeen + N_PLAYGROUND_KEEP_MS }];
  });
  return { rooms, nNow };
}

/** Rooms that go when a new one is made: a Playground a day after the last person, a royale like the other rooms tools. */
const isOver = (nNow: number) =>
  sql`(${pgRooms.kind} <> 'playground' and ${isIdle(T, nNow)}) or not exists (select 1 from ${pgMembers} where ${pgMembers.room} = ${pgRooms.code} and ${pgMembers.lastSeen} >= ${nNow - N_PLAYGROUND_KEEP_MS})`;

async function create(tx: Tx, request: Extract<PgParsedRequest, { action: "create" }>, nNow: number, random: () => number): Promise<PgState> {
  const { kind, royale } = request;
  if (kind === "royale" && (!royale || isBaseMissing(royale.fair, royale.base))) throw new RoomError("invalid", 400);
  const sCode = await createRoom(
    tx,
    T,
    request,
    nNow,
    random,
    async (code) => {
      const [inserted] = await tx.insert(pgRooms).ignore().values({ code, createdAt: nNow, updatedAt: nNow, version: 1, kind, feedN: 0, gameN: 0, game: null });
      return inserted.affectedRows > 0;
    },
    isOver(nNow),
  );
  const visit = await enter(tx, sCode, request.pid, nNow);
  visit.change(request.pid, { event: royale?.event ?? request.event });
  if (kind === "royale" && royale) visit.setGame(newGame(visit, { type: "royale", event: royale.event, n: royale.n, fair: royale.fair, aAsked: [] }, royale.base));
  else visit.note({ pid: request.pid, name: request.name, text: "opened the Playground" });
  await save(tx, visit);
  return roomState(tx, sCode, request.pid, 0, nNow);
}

async function enter(tx: Tx, sCode: string, sPid: string, nNow: number): Promise<Visit> {
  const [room] = await tx.select().from(pgRooms).where(eq(pgRooms.code, sCode)).for("update");
  if (!room) throw new RoomError("room", 404);
  return new Visit(room, await tx.select().from(pgMembers).where(eq(pgMembers.room, sCode)), sPid, nNow);
}

async function join(tx: Tx, request: Extract<InRoomRequest, { action: "join" }>, nNow: number): Promise<Visit> {
  const before = await enter(tx, request.code, request.pid, nNow);
  // Over, but not deleted yet.
  const nLastSeen = Math.max(...[...before.mMembers.values()].map((m) => m.lastSeen));
  if (nLastSeen < nNow - N_PLAYGROUND_KEEP_MS) throw new RoomError("room", 404);
  const old = before.mMembers.get(request.pid);
  await joinRoom(tx, T, request, 1, nNow);
  const visit = await enter(tx, request.code, request.pid, nNow);
  visit.bChanged = true;
  if (!old) visit.change(request.pid, { event: visit.room.kind === "royale" ? (visit.game?.event ?? null) : (request.event ?? null) });
  else visit.change(request.pid, { since: 1 });
  if (visit.room.kind === "playground" && (!old || (!old.active && (old.since === 0 || old.lastSeen < nNow - N_QUIET_RETURN_MS)))) visit.note({ pid: request.pid, name: request.name, text: "joined" });
  return visit;
}

/** Applies one action inside the room. */
async function act(tx: Tx, visit: Visit, request: Exclude<InRoomRequest, { action: "join" }>): Promise<void> {
  const { me, nNow, room } = visit;
  switch (request.action) {
    case "poll":
      break;
    case "leave": {
      const target = visit.mMembers.get(request.target ?? me.pid);
      if (!(await leaveRoom(tx, T, request)) || !target) break;
      visit.change(target.pid, { active: false, since: 0, startedAt: null, ...(target.pid === me.pid ? { lastSeen: nNow } : {}) });
      if (room.kind === "playground") visit.note(target.pid === me.pid ? { pid: me.pid, name: me.name, text: "left" } : { pid: me.pid, name: me.name, text: `removed ${target.name}` });
      break;
    }
    case "event":
      if (room.kind === "playground") onEvent(visit, request.event, request.best);
      break;
    case "live":
      if ((me.startedAt !== null) !== request.bOn) visit.change(me.pid, { startedAt: request.bOn ? nNow : null });
      break;
    case "solve":
      onSolve(visit, request);
      break;
    case "penalty":
      onPenalty(visit, request);
      break;
    case "unsolve":
      onUnsolve(visit, request.id);
      break;
    case "say":
      if (room.kind === "playground") visit.add({ k: "msg", pid: me.pid, name: me.name, id: request.id, text: request.text });
      break;
    case "react":
      visit.add({ k: "re", pid: me.pid, name: me.name, id: request.id, word: request.word });
      break;
    default:
      onGame(visit, request);
  }
}

/** Handles one request; a poll whose version is current gets only { bUnchanged: true }. */
export async function handlePlay(db: Db, request: PgParsedRequest, nNow: number, random: () => number = Math.random): Promise<PgResponse | PgRooms> {
  if (request.action === "rooms") return myRooms(db, request, nNow);
  if (request.action === "create") return { bUnchanged: false, state: await db.transaction((tx) => create(tx, request, nNow, random)) };
  return db.transaction(async (tx): Promise<PgResponse> => {
    let visit: Visit;
    if (request.action === "join") visit = await join(tx, request, nNow);
    else {
      visit = await enter(tx, request.code, request.pid, nNow);
      const me = await authed(tx, T, request, false);
      const bLeaving = request.action === "leave" && request.target === undefined;
      // Back after a locked phone: in again, unless the person left or was removed.
      if (!me.active && me.since !== 0 && !bLeaving) visit.change(me.pid, { active: true, lastSeen: nNow });
      else if (me.active && me.lastSeen < nNow - N_SEEN_WRITE_MS) {
        await tx.update(pgMembers).set({ lastSeen: nNow }).where(and(eq(pgMembers.room, request.code), eq(pgMembers.pid, request.pid)));
        visit.mMembers.set(me.pid, { ...visit.me, lastSeen: nNow });
      }
      if (visit.me.active) {
        moveOn(visit);
        await act(tx, visit, request);
      } else if (request.action !== "poll" && request.action !== "leave") throw new RoomError("auth", 403);
    }
    for (const m of visit.mMembers.values()) if (m.active && !isHere(m, nNow)) visit.change(m.pid, { active: false, startedAt: null });
    moveOn(visit);
    const bEmpty = ![...visit.mMembers.values()].some((m) => m.active);
    if (bEmpty && request.action === "leave" && visit.room.kind === "royale") {
      await tx.delete(pgRooms).where(eq(pgRooms.code, visit.room.code));
      return { bUnchanged: true, nVersion: visit.room.version };
    }
    if (visit.bChanged) await save(tx, visit);
    else if ("nVersion" in request && request.nVersion === visit.room.version) return { bUnchanged: true, nVersion: visit.room.version };
    return { bUnchanged: false, state: await roomState(tx, request.code, request.pid, "nSinceRound" in request ? request.nSinceRound : 0, nNow) };
  });
}
