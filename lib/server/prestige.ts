import { createHash } from "node:crypto";
import { and, asc, desc, eq, gt, lt, lte, ne, sql } from "drizzle-orm";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";
import { S_CODE_ALPHABET, type MpErrorCode, type MpParsedRequest, type MpResponse, type MpRoomState } from "@/lib/prestige/protocol";
import { rosterKey, type MpEntry, type MpRound } from "@/lib/prestige/rules";
import type { MpStory } from "@/lib/prestige/story";

/**
 * Manchester Prestige rooms (variant A: own API + Postgres, clients poll). The server is authoritative:
 * it closes a round once every required player (active, joined at or before the round) has a result,
 * drops players who stopped polling, and bumps the room version on every change.
 */

/** Requests per minute and device (polling every 2 s is 30). */
export const N_MP_RATE_MAX = 150;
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

export class MpError extends Error {
  constructor(
    readonly code: MpErrorCode,
    readonly nStatus: number,
  ) {
    super(code);
  }
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Room = typeof schema.mpRooms.$inferSelect;
type Member = typeof schema.mpMembers.$inferSelect;

export const hashToken = (sToken: string): string => createHash("sha256").update(sToken).digest("base64url");

function newCode(random: () => number): string {
  return Array.from({ length: 4 }, () => S_CODE_ALPHABET[Math.floor(random() * S_CODE_ALPHABET.length)]).join("");
}

async function lockRoom(tx: Tx, sCode: string): Promise<Room> {
  const [room] = await tx.select().from(schema.mpRooms).where(eq(schema.mpRooms.code, sCode)).for("update");
  if (!room) throw new MpError("room", 404);
  return room;
}

async function memberOf(tx: Tx, sCode: string, sPid: string): Promise<Member | null> {
  const [member] = await tx
    .select()
    .from(schema.mpMembers)
    .where(and(eq(schema.mpMembers.room, sCode), eq(schema.mpMembers.pid, sPid)));
  return member ?? null;
}

/** The caller's membership; the token must match the one it joined with. */
async function authed(tx: Tx, sCode: string, sPid: string, sToken: string, bActive: boolean): Promise<Member> {
  const member = await memberOf(tx, sCode, sPid);
  if (!member || member.tokenHash !== hashToken(sToken) || (bActive && !member.active)) throw new MpError("auth", 403);
  return member;
}

async function bump(tx: Tx, sCode: string, nNow: number): Promise<void> {
  await tx
    .update(schema.mpRooms)
    .set({ version: sql`${schema.mpRooms.version} + 1`, updatedAt: nNow })
    .where(eq(schema.mpRooms.code, sCode));
}

/** Closes the open round when every required player has a result. */
async function finalize(tx: Tx, sCode: string): Promise<void> {
  const [room] = await tx.select().from(schema.mpRooms).where(eq(schema.mpRooms.code, sCode));
  if (!room) return;
  const aRequired = await tx
    .select()
    .from(schema.mpMembers)
    .where(and(eq(schema.mpMembers.room, sCode), eq(schema.mpMembers.active, true), lte(schema.mpMembers.since, room.round)))
    .orderBy(asc(schema.mpMembers.joinedAt), asc(schema.mpMembers.pid));
  if (aRequired.length === 0) return;
  const aResults = await tx
    .select()
    .from(schema.mpResults)
    .where(and(eq(schema.mpResults.room, sCode), eq(schema.mpResults.round, room.round)));
  const mResults = new Map(aResults.map((r) => [r.pid, r.ms]));
  const aEntries: MpEntry[] = [];
  for (const member of aRequired) {
    const nMs = mResults.get(member.pid);
    if (nMs === undefined) return;
    aEntries.push({ pid: member.pid, name: member.name, ms: nMs });
  }
  await tx.insert(schema.mpRounds).values({ room: sCode, n: room.round, roster: rosterKey(aEntries.map((e) => e.pid)), entries: aEntries });
  await tx.delete(schema.mpResults).where(and(eq(schema.mpResults.room, sCode), lte(schema.mpResults.round, room.round)));
  await tx
    .update(schema.mpRooms)
    .set({ round: room.round + 1 })
    .where(eq(schema.mpRooms.code, sCode));
}

/** Players (other than the caller) who stopped polling leave; true if anyone did. */
async function sweep(tx: Tx, sCode: string, sPid: string, nNow: number): Promise<boolean> {
  const aGone = await tx
    .update(schema.mpMembers)
    .set({ active: false })
    .where(and(eq(schema.mpMembers.room, sCode), eq(schema.mpMembers.active, true), ne(schema.mpMembers.pid, sPid), lt(schema.mpMembers.lastSeen, nNow - N_INACTIVE_MS)))
    .returning({ pid: schema.mpMembers.pid });
  return aGone.length > 0;
}

async function roomState(tx: Tx, sCode: string, sPid: string, nSinceRound: number): Promise<MpRoomState> {
  const [room] = await tx.select().from(schema.mpRooms).where(eq(schema.mpRooms.code, sCode));
  if (!room) throw new MpError("room", 404);
  const aMembers = await tx.select().from(schema.mpMembers).where(eq(schema.mpMembers.room, sCode)).orderBy(asc(schema.mpMembers.joinedAt), asc(schema.mpMembers.pid));
  const aResults = await tx
    .select()
    .from(schema.mpResults)
    .where(and(eq(schema.mpResults.room, sCode), eq(schema.mpResults.round, room.round)));
  const aRounds = await tx
    .select()
    .from(schema.mpRounds)
    .where(and(eq(schema.mpRounds.room, sCode), gt(schema.mpRounds.n, nSinceRound)))
    .orderBy(desc(schema.mpRounds.n))
    .limit(N_ROUNDS_MAX);
  return {
    code: room.code,
    nVersion: room.version,
    nRound: room.round,
    story: (room.story as MpStory | null) ?? null,
    members: aMembers.map((m) => ({ pid: m.pid, name: m.name, bActive: m.active, nSince: m.since })),
    aSubmitted: aResults.map((r) => r.pid),
    nMyMs: aResults.find((r) => r.pid === sPid)?.ms ?? null,
    rounds: aRounds.reverse().map((r): MpRound => ({ n: r.n, roster: r.roster, entries: r.entries as MpEntry[] })),
  };
}

async function hasActive(tx: Tx, sCode: string): Promise<boolean> {
  const aActive = await tx
    .select({ pid: schema.mpMembers.pid })
    .from(schema.mpMembers)
    .where(and(eq(schema.mpMembers.room, sCode), eq(schema.mpMembers.active, true)))
    .limit(1);
  return aActive.length > 0;
}

async function create(db: Db, request: Extract<MpParsedRequest, { action: "create" }>, nNow: number, random: () => number): Promise<MpRoomState> {
  return db.transaction(async (tx) => {
    const nCutoff = nNow - N_ROOM_IDLE_MS;
    await tx
      .delete(schema.mpRooms)
      .where(sql`not exists (select 1 from ${schema.mpMembers} where ${schema.mpMembers.room} = ${schema.mpRooms.code} and ${schema.mpMembers.active} and ${schema.mpMembers.lastSeen} >= ${nCutoff})`);
    for (let i = 0; i < 20; i++) {
      const sCode = newCode(random);
      const aInserted = await tx
        .insert(schema.mpRooms)
        .values({ code: sCode, round: 1, version: 1, story: null, createdAt: nNow, updatedAt: nNow })
        .onConflictDoNothing()
        .returning({ code: schema.mpRooms.code });
      if (aInserted.length === 0) continue;
      await tx.insert(schema.mpMembers).values({ room: sCode, pid: request.pid, name: request.name, tokenHash: hashToken(request.token), since: 1, active: true, lastSeen: nNow, joinedAt: nNow });
      return roomState(tx, sCode, request.pid, 0);
    }
    throw new MpError("server", 500);
  });
}

/**
 * Handles one request. Every action that changes something bumps the room version; a poll whose
 * version is current gets only { bUnchanged: true }.
 */
export async function handlePrestige(db: Db, request: MpParsedRequest, nNow: number, random: () => number = Math.random): Promise<MpResponse> {
  if (request.action === "create") return { bUnchanged: false, state: await create(db, request, nNow, random) };
  const sCode = request.code;
  return db.transaction(async (tx): Promise<MpResponse> => {
    const room = await lockRoom(tx, sCode);
    let bChanged = false;
    let nSince = 0;
    let nKnownVersion = -1;
    switch (request.action) {
      case "join": {
        const member = await memberOf(tx, sCode, request.pid);
        if (member && member.tokenHash !== hashToken(request.token)) throw new MpError("auth", 403);
        if (member) {
          // A player coming back (or reloading) joins the open round again; an active one keeps its place.
          await tx
            .update(schema.mpMembers)
            .set({ name: request.name, active: true, since: member.active ? member.since : room.round, lastSeen: nNow })
            .where(and(eq(schema.mpMembers.room, sCode), eq(schema.mpMembers.pid, request.pid)));
        } else {
          await tx.insert(schema.mpMembers).values({ room: sCode, pid: request.pid, name: request.name, tokenHash: hashToken(request.token), since: room.round, active: true, lastSeen: nNow, joinedAt: nNow });
        }
        bChanged = true;
        break;
      }
      case "poll": {
        const member = await authed(tx, sCode, request.pid, request.token, false);
        if (member.active && member.lastSeen < nNow - N_SEEN_WRITE_MS) {
          await tx
            .update(schema.mpMembers)
            .set({ lastSeen: nNow })
            .where(and(eq(schema.mpMembers.room, sCode), eq(schema.mpMembers.pid, request.pid)));
        }
        nSince = request.nSinceRound;
        nKnownVersion = request.nVersion;
        break;
      }
      case "submit": {
        const member = await authed(tx, sCode, request.pid, request.token, true);
        nSince = request.nSinceRound;
        // A result for another round (already closed, or a stale client) is ignored; the state tells.
        if (request.nRound !== room.round || member.since > room.round) break;
        const aInserted = await tx.insert(schema.mpResults).values({ room: sCode, round: room.round, pid: request.pid, ms: request.ms }).onConflictDoNothing().returning({ pid: schema.mpResults.pid });
        bChanged = aInserted.length > 0;
        break;
      }
      case "leave": {
        await authed(tx, sCode, request.pid, request.token, request.target !== undefined && request.target !== request.pid);
        nSince = request.nSinceRound;
        const aLeft = await tx
          .update(schema.mpMembers)
          .set({ active: false })
          .where(and(eq(schema.mpMembers.room, sCode), eq(schema.mpMembers.pid, request.target ?? request.pid), eq(schema.mpMembers.active, true)))
          .returning({ pid: schema.mpMembers.pid });
        bChanged = aLeft.length > 0;
        break;
      }
      case "story": {
        await authed(tx, sCode, request.pid, request.token, true);
        nSince = request.nSinceRound;
        const previous = room.story as MpStory | null;
        const level = request.level ?? previous?.level ?? "easy";
        const story: MpStory = request.bOn ? { bOn: true, nStart: room.round, nSeed: Math.floor(random() * 2 ** 31), level } : { bOn: false, nStart: 0, nSeed: 0, level };
        await tx.update(schema.mpRooms).set({ story }).where(eq(schema.mpRooms.code, sCode));
        bChanged = true;
        break;
      }
    }
    if (await sweep(tx, sCode, request.pid, nNow)) bChanged = true;
    if (request.action === "leave" && !(await hasActive(tx, sCode))) {
      // The last player left: the room and its rounds go (cascade); the leaving device returns to the lobby.
      await tx.delete(schema.mpRooms).where(eq(schema.mpRooms.code, sCode));
      return { bUnchanged: true, nVersion: room.version };
    }
    if (bChanged) {
      await finalize(tx, sCode);
      await bump(tx, sCode, nNow);
    } else if (nKnownVersion === room.version) {
      return { bUnchanged: true, nVersion: room.version };
    }
    return { bUnchanged: false, state: await roomState(tx, sCode, request.pid, nSince) };
  });
}
