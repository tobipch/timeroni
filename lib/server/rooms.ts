import { createHash } from "node:crypto";
import { and, asc, eq, lt, lte, ne, sql, type SQL } from "drizzle-orm";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";
import { S_CODE_ALPHABET, type MpErrorCode } from "@/lib/prestige/protocol";

/**
 * The server side shared by the rooms tools (Manchester Prestige, Cube Battle, Playground; own API + MariaDB, clients
 * poll). The server is authoritative: it closes a round once every required player (active, joined at or
 * before the round) has a result, drops players who stopped polling, and bumps the room version on every
 * change. Both tools have the same members / results tables; the rooms and rounds differ.
 */

/** A player who has not polled for this long leaves the room (Root and PB start over). */
export const N_INACTIVE_MS = 90_000;
/** last_seen is written at most this often (polls are frequent). */
export const N_SEEN_WRITE_MS = 10_000;
/**
 * Empty rooms are deleted (user request, no wasted storage): at once when the last active player leaves,
 * and, when any room is created, every room in which no active player has polled for this long (all closed
 * the app without leaving). A short break with locked phones stays well inside it.
 */
export const N_ROOM_IDLE_MS = 30 * 60_000;
/** At most this many rounds per answer (the newest). */
export const N_ROUNDS_MAX = 500;

export class RoomError extends Error {
  constructor(
    readonly code: MpErrorCode,
    readonly nStatus: number,
  ) {
    super(code);
  }
}

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** Who is in a room (every rooms tool). */
export interface PeopleTables {
  rooms: typeof schema.mpRooms | typeof schema.cbRooms | typeof schema.pgRooms;
  members: typeof schema.mpMembers | typeof schema.cbMembers | typeof schema.pgMembers;
}
export interface RoomTables extends PeopleTables {
  rooms: typeof schema.mpRooms | typeof schema.cbRooms;
  members: typeof schema.mpMembers | typeof schema.cbMembers;
  results: typeof schema.mpResults | typeof schema.cbResults;
}
type Member = typeof schema.mpMembers.$inferSelect;
export interface RoomEntry {
  pid: string;
  name: string;
  ms: number;
}
interface Caller {
  pid: string;
  token: string;
  code: string;
}

export const hashToken = (sToken: string): string => createHash("sha256").update(sToken).digest("base64url");

const newCode = (random: () => number): string => Array.from({ length: 4 }, () => S_CODE_ALPHABET[Math.floor(random() * S_CODE_ALPHABET.length)]).join("");

const memberWhere = (t: PeopleTables, sCode: string, sPid: string) => and(eq(t.members.room, sCode), eq(t.members.pid, sPid));

async function memberOf(tx: Tx, t: PeopleTables, sCode: string, sPid: string): Promise<Member | null> {
  const [member] = await tx.select().from(t.members).where(memberWhere(t, sCode, sPid));
  return member ?? null;
}

/** The caller's membership; the token must match the one it joined with. */
export async function authed(tx: Tx, t: PeopleTables, caller: Caller, bActive: boolean): Promise<Member> {
  const member = await memberOf(tx, t, caller.code, caller.pid);
  if (!member || member.tokenHash !== hashToken(caller.token) || (bActive && !member.active)) throw new RoomError("auth", 403);
  return member;
}

/** Rooms without an active player for N_ROOM_IDLE_MS. */
export const isIdle = (t: PeopleTables, nNow: number): SQL =>
  sql`not exists (select 1 from ${t.members} where ${t.members.room} = ${t.rooms.code} and ${t.members.active} and ${t.members.lastSeen} >= ${nNow - N_ROOM_IDLE_MS})`;

/**
 * A new room: first empty rooms go (see N_ROOM_IDLE_MS; the Playground keeps its rooms longer), then `insert` tries random codes until one is free
 * (it returns false on a taken code) and the creator joins.
 */
export async function createRoom(tx: Tx, t: PeopleTables, caller: Omit<Caller, "code"> & { name: string }, nNow: number, random: () => number, insert: (sCode: string) => Promise<boolean>, isEmpty: SQL = isIdle(t, nNow)): Promise<string> {
  await tx.delete(t.rooms).where(isEmpty);
  for (let i = 0; i < 20; i++) {
    const sCode = newCode(random);
    if (!(await insert(sCode))) continue;
    await tx.insert(t.members).values({ room: sCode, pid: caller.pid, name: caller.name, tokenHash: hashToken(caller.token), since: 1, active: true, lastSeen: nNow, joinedAt: nNow });
    return sCode;
  }
  throw new RoomError("server", 500);
}

/** Joins (or rejoins) a room. A player coming back joins the open round again; an active one keeps its place. */
export async function joinRoom(tx: Tx, t: PeopleTables, caller: Caller & { name: string }, nRound: number, nNow: number): Promise<void> {
  const member = await memberOf(tx, t, caller.code, caller.pid);
  if (member && member.tokenHash !== hashToken(caller.token)) throw new RoomError("auth", 403);
  if (member) {
    await tx
      .update(t.members)
      .set({ name: caller.name, active: true, since: member.active ? member.since : nRound, lastSeen: nNow })
      .where(memberWhere(t, caller.code, caller.pid));
  } else {
    await tx.insert(t.members).values({ room: caller.code, pid: caller.pid, name: caller.name, tokenHash: hashToken(caller.token), since: nRound, active: true, lastSeen: nNow, joinedAt: nNow });
  }
}

/** A poll: the caller is seen (written at most every N_SEEN_WRITE_MS). */
export async function pollRoom(tx: Tx, t: RoomTables, caller: Caller, nNow: number): Promise<void> {
  const member = await authed(tx, t, caller, false);
  if (member.active && member.lastSeen < nNow - N_SEEN_WRITE_MS) await tx.update(t.members).set({ lastSeen: nNow }).where(memberWhere(t, caller.code, caller.pid));
}

/** The caller leaves, or (target) removes another player; true if someone left. */
export async function leaveRoom(tx: Tx, t: PeopleTables, caller: Caller & { target?: string | undefined }): Promise<boolean> {
  await authed(tx, t, caller, caller.target !== undefined && caller.target !== caller.pid);
  const [left] = await tx
    .update(t.members)
    .set({ active: false })
    .where(and(memberWhere(t, caller.code, caller.target ?? caller.pid), eq(t.members.active, true)));
  return left.affectedRows > 0;
}

/** A result for the open round (once per player); true if it was new. */
export async function addResult(tx: Tx, t: RoomTables, sCode: string, nRound: number, sPid: string, nMs: number): Promise<boolean> {
  const [inserted] = await tx.insert(t.results).ignore().values({ room: sCode, round: nRound, pid: sPid, ms: nMs });
  return inserted.affectedRows > 0;
}

/** The entries of the open round once every required player has a result (null before), results cleared. */
export async function completeRound(tx: Tx, t: RoomTables, sCode: string, nRound: number): Promise<RoomEntry[] | null> {
  const aRequired = await tx
    .select()
    .from(t.members)
    .where(and(eq(t.members.room, sCode), eq(t.members.active, true), lte(t.members.since, nRound)))
    .orderBy(asc(t.members.joinedAt), asc(t.members.pid));
  if (aRequired.length === 0) return null;
  const aResults = await tx
    .select()
    .from(t.results)
    .where(and(eq(t.results.room, sCode), eq(t.results.round, nRound)));
  const mResults = new Map(aResults.map((r) => [r.pid, r.ms]));
  const aEntries: RoomEntry[] = [];
  for (const member of aRequired) {
    const nMs = mResults.get(member.pid);
    if (nMs === undefined) return null;
    aEntries.push({ pid: member.pid, name: member.name, ms: nMs });
  }
  await tx.delete(t.results).where(and(eq(t.results.room, sCode), lte(t.results.round, nRound)));
  return aEntries;
}

/** The people part of a room state: members, who submitted for the open round, the caller's own result. */
export async function roomPeople(tx: Tx, t: RoomTables, sCode: string, nRound: number, sPid: string) {
  const aMembers = await tx.select().from(t.members).where(eq(t.members.room, sCode)).orderBy(asc(t.members.joinedAt), asc(t.members.pid));
  const aResults = await tx
    .select()
    .from(t.results)
    .where(and(eq(t.results.room, sCode), eq(t.results.round, nRound)));
  return {
    members: aMembers.map((m) => ({ pid: m.pid, name: m.name, bActive: m.active, nSince: m.since })),
    aSubmitted: aResults.map((r) => r.pid),
    nMyMs: aResults.find((r) => r.pid === sPid)?.ms ?? null,
  };
}

type Answer<S> = { bUnchanged: true; nVersion: number } | { bUnchanged: false; state: S };

/**
 * The end of every in-room request: players who stopped polling leave; the last one leaving deletes the room
 * (cascade; the device returns to the lobby); a change closes a complete round and bumps the version; a poll
 * whose version is current gets only { bUnchanged: true }.
 */
export async function finishRequest<S>(
  tx: Tx,
  t: RoomTables,
  request: { action: string; code: string; pid: string },
  nVersion: number,
  step: { bChanged: boolean; nSince: number; nKnownVersion: number },
  nNow: number,
  finalize: () => Promise<void>,
  state: () => Promise<S>,
): Promise<Answer<S>> {
  const sCode = request.code;
  const [gone] = await tx
    .update(t.members)
    .set({ active: false })
    .where(and(eq(t.members.room, sCode), eq(t.members.active, true), ne(t.members.pid, request.pid), lt(t.members.lastSeen, nNow - N_INACTIVE_MS)));
  const bChanged = step.bChanged || gone.affectedRows > 0;
  if (request.action === "leave") {
    const aActive = await tx
      .select({ pid: t.members.pid })
      .from(t.members)
      .where(and(eq(t.members.room, sCode), eq(t.members.active, true)))
      .limit(1);
    if (aActive.length === 0) {
      await tx.delete(t.rooms).where(eq(t.rooms.code, sCode));
      return { bUnchanged: true, nVersion };
    }
  }
  if (bChanged) {
    await finalize();
    await tx
      .update(t.rooms)
      .set({ version: sql`${t.rooms.version} + 1`, updatedAt: nNow })
      .where(eq(t.rooms.code, sCode));
  } else if (step.nKnownVersion === nVersion) {
    return { bUnchanged: true, nVersion };
  }
  return { bUnchanged: false, state: await state() };
}
