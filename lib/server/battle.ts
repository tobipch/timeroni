import { and, asc, desc, eq, gt, lt, lte, ne, sql } from "drizzle-orm";
import * as schema from "@/lib/server/db/schema";
import { hashToken, MpError, N_INACTIVE_MS, N_ROOM_IDLE_MS, N_ROUNDS_MAX, N_SEEN_WRITE_MS } from "@/lib/server/prestige";
import type { Db } from "@/lib/server/sync";
import type { CbNotice, CbParsedRequest, CbResponse, CbRoomState } from "@/lib/battle/protocol";
import type { CbEntry, CbRound } from "@/lib/battle/rules";
import { S_CODE_ALPHABET } from "@/lib/prestige/protocol";
import type { EventId } from "@/lib/scramble/events";

/**
 * Cube Battle rooms (own API + Postgres, clients poll; the same model as Manchester Prestige). The room
 * holds the event and the open round's scramble: the first device that sends one sets it, so every player
 * solves the same scramble. A round closes once every required player (active, joined at or before the
 * round) has a result; an event switch starts the next round at once and drops the open results.
 */

/** Requests per minute and device (polling every 2 s is 30). */
export const N_CB_RATE_MAX = 150;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Room = typeof schema.cbRooms.$inferSelect;
type Member = typeof schema.cbMembers.$inferSelect;

const newCode = (random: () => number): string => Array.from({ length: 4 }, () => S_CODE_ALPHABET[Math.floor(random() * S_CODE_ALPHABET.length)]).join("");

async function lockRoom(tx: Tx, sCode: string): Promise<Room> {
  const [room] = await tx.select().from(schema.cbRooms).where(eq(schema.cbRooms.code, sCode)).for("update");
  if (!room) throw new MpError("room", 404);
  return room;
}

const memberWhere = (sCode: string, sPid: string) => and(eq(schema.cbMembers.room, sCode), eq(schema.cbMembers.pid, sPid));

async function memberOf(tx: Tx, sCode: string, sPid: string): Promise<Member | null> {
  const [member] = await tx.select().from(schema.cbMembers).where(memberWhere(sCode, sPid));
  return member ?? null;
}

async function authed(tx: Tx, sCode: string, sPid: string, sToken: string, bActive: boolean): Promise<Member> {
  const member = await memberOf(tx, sCode, sPid);
  if (!member || member.tokenHash !== hashToken(sToken) || (bActive && !member.active)) throw new MpError("auth", 403);
  return member;
}

/** Closes the open round when it has a scramble and every required player has a result. */
async function finalize(tx: Tx, sCode: string): Promise<void> {
  const [room] = await tx.select().from(schema.cbRooms).where(eq(schema.cbRooms.code, sCode));
  if (!room || room.scramble === null) return;
  const aRequired = await tx
    .select()
    .from(schema.cbMembers)
    .where(and(eq(schema.cbMembers.room, sCode), eq(schema.cbMembers.active, true), lte(schema.cbMembers.since, room.round)))
    .orderBy(asc(schema.cbMembers.joinedAt), asc(schema.cbMembers.pid));
  if (aRequired.length === 0) return;
  const aResults = await tx
    .select()
    .from(schema.cbResults)
    .where(and(eq(schema.cbResults.room, sCode), eq(schema.cbResults.round, room.round)));
  const mResults = new Map(aResults.map((r) => [r.pid, r.ms]));
  const aEntries: CbEntry[] = [];
  for (const member of aRequired) {
    const nMs = mResults.get(member.pid);
    if (nMs === undefined) return;
    aEntries.push({ pid: member.pid, name: member.name, ms: nMs });
  }
  await tx.insert(schema.cbRounds).values({ room: sCode, n: room.round, event: room.event, scramble: room.scramble, entries: aEntries });
  await tx.delete(schema.cbResults).where(and(eq(schema.cbResults.room, sCode), lte(schema.cbResults.round, room.round)));
  await tx
    .update(schema.cbRooms)
    .set({ round: room.round + 1, scramble: null })
    .where(eq(schema.cbRooms.code, sCode));
}

/** Players (other than the caller) who stopped polling leave; true if anyone did. */
async function sweep(tx: Tx, sCode: string, sPid: string, nNow: number): Promise<boolean> {
  const aGone = await tx
    .update(schema.cbMembers)
    .set({ active: false })
    .where(and(eq(schema.cbMembers.room, sCode), eq(schema.cbMembers.active, true), ne(schema.cbMembers.pid, sPid), lt(schema.cbMembers.lastSeen, nNow - N_INACTIVE_MS)))
    .returning({ pid: schema.cbMembers.pid });
  return aGone.length > 0;
}

async function roomState(tx: Tx, sCode: string, sPid: string, nSinceRound: number): Promise<CbRoomState> {
  const [room] = await tx.select().from(schema.cbRooms).where(eq(schema.cbRooms.code, sCode));
  if (!room) throw new MpError("room", 404);
  const aMembers = await tx.select().from(schema.cbMembers).where(eq(schema.cbMembers.room, sCode)).orderBy(asc(schema.cbMembers.joinedAt), asc(schema.cbMembers.pid));
  const aResults = await tx
    .select()
    .from(schema.cbResults)
    .where(and(eq(schema.cbResults.room, sCode), eq(schema.cbResults.round, room.round)));
  const aRounds = await tx
    .select()
    .from(schema.cbRounds)
    .where(and(eq(schema.cbRounds.room, sCode), gt(schema.cbRounds.n, nSinceRound)))
    .orderBy(desc(schema.cbRounds.n))
    .limit(N_ROUNDS_MAX);
  return {
    code: room.code,
    nVersion: room.version,
    nRound: room.round,
    event: room.event as EventId,
    sScramble: room.scramble,
    notice: (room.notice as CbNotice | null) ?? null,
    members: aMembers.map((m) => ({ pid: m.pid, name: m.name, bActive: m.active, nSince: m.since })),
    aSubmitted: aResults.map((r) => r.pid),
    nMyMs: aResults.find((r) => r.pid === sPid)?.ms ?? null,
    rounds: aRounds.reverse().map((r): CbRound => ({ n: r.n, event: r.event, scramble: r.scramble, entries: r.entries as CbEntry[] })),
  };
}

async function hasActive(tx: Tx, sCode: string): Promise<boolean> {
  const aActive = await tx
    .select({ pid: schema.cbMembers.pid })
    .from(schema.cbMembers)
    .where(and(eq(schema.cbMembers.room, sCode), eq(schema.cbMembers.active, true)))
    .limit(1);
  return aActive.length > 0;
}

async function create(db: Db, request: Extract<CbParsedRequest, { action: "create" }>, nNow: number, random: () => number): Promise<CbRoomState> {
  return db.transaction(async (tx) => {
    // Empty rooms go (see N_ROOM_IDLE_MS): nobody active has polled for a while.
    const nCutoff = nNow - N_ROOM_IDLE_MS;
    await tx
      .delete(schema.cbRooms)
      .where(sql`not exists (select 1 from ${schema.cbMembers} where ${schema.cbMembers.room} = ${schema.cbRooms.code} and ${schema.cbMembers.active} and ${schema.cbMembers.lastSeen} >= ${nCutoff})`);
    for (let i = 0; i < 20; i++) {
      const sCode = newCode(random);
      const aInserted = await tx
        .insert(schema.cbRooms)
        .values({ code: sCode, round: 1, version: 1, event: request.event, scramble: null, notice: null, createdAt: nNow, updatedAt: nNow })
        .onConflictDoNothing()
        .returning({ code: schema.cbRooms.code });
      if (aInserted.length === 0) continue;
      await tx.insert(schema.cbMembers).values({ room: sCode, pid: request.pid, name: request.name, tokenHash: hashToken(request.token), since: 1, active: true, lastSeen: nNow, joinedAt: nNow });
      return roomState(tx, sCode, request.pid, 0);
    }
    throw new MpError("server", 500);
  });
}

/** Handles one request; a poll whose version is current gets only { bUnchanged: true }. */
export async function handleBattle(db: Db, request: CbParsedRequest, nNow: number, random: () => number = Math.random): Promise<CbResponse> {
  if (request.action === "create") return { bUnchanged: false, state: await create(db, request, nNow, random) };
  const sCode = request.code;
  return db.transaction(async (tx): Promise<CbResponse> => {
    const room = await lockRoom(tx, sCode);
    let bChanged = false;
    let nSince = 0;
    let nKnownVersion = -1;
    switch (request.action) {
      case "join": {
        const member = await memberOf(tx, sCode, request.pid);
        if (member && member.tokenHash !== hashToken(request.token)) throw new MpError("auth", 403);
        if (member) {
          await tx
            .update(schema.cbMembers)
            .set({ name: request.name, active: true, since: member.active ? member.since : room.round, lastSeen: nNow })
            .where(memberWhere(sCode, request.pid));
        } else {
          await tx.insert(schema.cbMembers).values({ room: sCode, pid: request.pid, name: request.name, tokenHash: hashToken(request.token), since: room.round, active: true, lastSeen: nNow, joinedAt: nNow });
        }
        bChanged = true;
        break;
      }
      case "poll": {
        const member = await authed(tx, sCode, request.pid, request.token, false);
        if (member.active && member.lastSeen < nNow - N_SEEN_WRITE_MS) await tx.update(schema.cbMembers).set({ lastSeen: nNow }).where(memberWhere(sCode, request.pid));
        nSince = request.nSinceRound;
        nKnownVersion = request.nVersion;
        break;
      }
      case "scramble": {
        await authed(tx, sCode, request.pid, request.token, true);
        nSince = request.nSinceRound;
        // Only the first scramble for the open round and the room's event counts.
        if (room.scramble !== null || request.nRound !== room.round || request.event !== room.event) break;
        await tx.update(schema.cbRooms).set({ scramble: request.scramble }).where(eq(schema.cbRooms.code, sCode));
        bChanged = true;
        break;
      }
      case "submit": {
        const member = await authed(tx, sCode, request.pid, request.token, true);
        nSince = request.nSinceRound;
        // A result for another round (closed, or the event changed meanwhile) or before the scramble is ignored.
        if (request.nRound !== room.round || member.since > room.round || room.scramble === null) break;
        const aInserted = await tx.insert(schema.cbResults).values({ room: sCode, round: room.round, pid: request.pid, ms: request.ms }).onConflictDoNothing().returning({ pid: schema.cbResults.pid });
        bChanged = aInserted.length > 0;
        break;
      }
      case "event": {
        const member = await authed(tx, sCode, request.pid, request.token, true);
        nSince = request.nSinceRound;
        if (request.event === room.event) break;
        const nNext = room.round + 1;
        const notice: CbNotice = { pid: member.pid, name: member.name, event: request.event, nRound: nNext };
        await tx.delete(schema.cbResults).where(eq(schema.cbResults.room, sCode));
        await tx.update(schema.cbRooms).set({ event: request.event, round: nNext, scramble: null, notice }).where(eq(schema.cbRooms.code, sCode));
        bChanged = true;
        break;
      }
      case "leave": {
        await authed(tx, sCode, request.pid, request.token, request.target !== undefined && request.target !== request.pid);
        nSince = request.nSinceRound;
        const aLeft = await tx
          .update(schema.cbMembers)
          .set({ active: false })
          .where(and(memberWhere(sCode, request.target ?? request.pid), eq(schema.cbMembers.active, true)))
          .returning({ pid: schema.cbMembers.pid });
        bChanged = aLeft.length > 0;
        break;
      }
    }
    if (await sweep(tx, sCode, request.pid, nNow)) bChanged = true;
    if (request.action === "leave" && !(await hasActive(tx, sCode))) {
      // The last player left: the room and its rounds go (cascade); the leaving device returns to the lobby.
      await tx.delete(schema.cbRooms).where(eq(schema.cbRooms.code, sCode));
      return { bUnchanged: true, nVersion: room.version };
    }
    if (bChanged) {
      await finalize(tx, sCode);
      await tx
        .update(schema.cbRooms)
        .set({ version: sql`${schema.cbRooms.version} + 1`, updatedAt: nNow })
        .where(eq(schema.cbRooms.code, sCode));
    } else if (nKnownVersion === room.version) {
      return { bUnchanged: true, nVersion: room.version };
    }
    return { bUnchanged: false, state: await roomState(tx, sCode, request.pid, nSince) };
  });
}
