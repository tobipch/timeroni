import { and, desc, eq, gt } from "drizzle-orm";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";
import type { CbNotice, CbParsedRequest, CbResponse, CbRoomState } from "@/lib/battle/protocol";
import type { CbEntry, CbMode, CbRound } from "@/lib/battle/rules";
import type { EventId } from "@/lib/scramble/events";
import { addResult, authed, completeRound, createRoom, finishRequest, joinRoom, leaveRoom, N_ROUNDS_MAX, pollRoom, RoomError, roomPeople, type RoomTables, type Tx } from "@/lib/server/rooms";

/**
 * Cube Battle rooms (the shared room model of lib/server/rooms.ts). The room holds the event and the open
 * round's scramble: the first device that sends one sets it, so every player solves the same scramble. A
 * round closes once every required player has a result; an event switch starts the next round at once and
 * drops the open results.
 */

/** Requests per minute and device (polling every 2 s is 30). */
export const N_CB_RATE_MAX = 150;

const T: RoomTables = { rooms: schema.cbRooms, members: schema.cbMembers, results: schema.cbResults };
type Room = typeof schema.cbRooms.$inferSelect;

async function lockRoom(tx: Tx, sCode: string): Promise<Room> {
  const [room] = await tx.select().from(schema.cbRooms).where(eq(schema.cbRooms.code, sCode)).for("update");
  if (!room) throw new RoomError("room", 404);
  return room;
}

/** Closes the open round when it has a scramble and every required player has a result. */
async function finalize(tx: Tx, sCode: string): Promise<void> {
  const [room] = await tx.select().from(schema.cbRooms).where(eq(schema.cbRooms.code, sCode));
  if (!room || room.scramble === null) return;
  const aEntries = await completeRound(tx, T, sCode, room.round);
  if (!aEntries) return;
  await tx.insert(schema.cbRounds).values({ room: sCode, n: room.round, event: room.event, scramble: room.scramble, entries: aEntries, mode: room.mode });
  await tx.update(schema.cbRooms).set({ round: room.round + 1, scramble: null }).where(eq(schema.cbRooms.code, sCode));
}

const modeOf = (sMode: string): CbMode => (sMode === "team" ? "team" : "battle");

async function roomState(tx: Tx, sCode: string, sPid: string, nSinceRound: number): Promise<CbRoomState> {
  const [room] = await tx.select().from(schema.cbRooms).where(eq(schema.cbRooms.code, sCode));
  if (!room) throw new RoomError("room", 404);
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
    mode: modeOf(room.mode),
    sScramble: room.scramble,
    notice: (room.notice as CbNotice | null) ?? null,
    ...(await roomPeople(tx, T, sCode, room.round, sPid)),
    rounds: aRounds.reverse().map((r): CbRound => ({ n: r.n, event: r.event, scramble: r.scramble, entries: r.entries as CbEntry[], mode: modeOf(r.mode) })),
  };
}

/** Handles one request; a poll whose version is current gets only { bUnchanged: true }. */
export async function handleBattle(db: Db, request: CbParsedRequest, nNow: number, random: () => number = Math.random): Promise<CbResponse> {
  if (request.action === "create") {
    const state = await db.transaction(async (tx) => {
      const sCode = await createRoom(tx, T, request, nNow, random, async (sNew) => {
        const aInserted = await tx
          .insert(schema.cbRooms)
          .values({ code: sNew, round: 1, version: 1, event: request.event, mode: request.mode, scramble: null, notice: null, createdAt: nNow, updatedAt: nNow })
          .onConflictDoNothing()
          .returning({ code: schema.cbRooms.code });
        return aInserted.length > 0;
      });
      return roomState(tx, sCode, request.pid, 0);
    });
    return { bUnchanged: false, state };
  }
  const sCode = request.code;
  return db.transaction(async (tx): Promise<CbResponse> => {
    const room = await lockRoom(tx, sCode);
    const step = { bChanged: false, nSince: 0, nKnownVersion: -1 };
    switch (request.action) {
      case "join":
        await joinRoom(tx, T, request, room.round, nNow);
        step.bChanged = true;
        break;
      case "poll":
        await pollRoom(tx, T, request, nNow);
        step.nSince = request.nSinceRound;
        step.nKnownVersion = request.nVersion;
        break;
      case "scramble":
        await authed(tx, T, request, true);
        step.nSince = request.nSinceRound;
        // Only the first scramble for the open round and the room's event counts.
        if (room.scramble !== null || request.nRound !== room.round || request.event !== room.event) break;
        await tx.update(schema.cbRooms).set({ scramble: request.scramble }).where(eq(schema.cbRooms.code, sCode));
        step.bChanged = true;
        break;
      case "submit": {
        const member = await authed(tx, T, request, true);
        step.nSince = request.nSinceRound;
        // A result for another round (closed, or the event changed meanwhile) or before the scramble is ignored.
        if (request.nRound !== room.round || member.since > room.round || room.scramble === null) break;
        step.bChanged = await addResult(tx, T, sCode, room.round, request.pid, request.ms);
        break;
      }
      case "event": {
        const member = await authed(tx, T, request, true);
        step.nSince = request.nSinceRound;
        if (request.event === room.event) break;
        const nNext = room.round + 1;
        const notice: CbNotice = { pid: member.pid, name: member.name, event: request.event, nRound: nNext };
        await tx.delete(schema.cbResults).where(eq(schema.cbResults.room, sCode));
        await tx.update(schema.cbRooms).set({ event: request.event, round: nNext, scramble: null, notice }).where(eq(schema.cbRooms.code, sCode));
        step.bChanged = true;
        break;
      }
      case "mode":
        await authed(tx, T, request, true);
        step.nSince = request.nSinceRound;
        if (request.mode === room.mode) break;
        // The open round keeps its results; it closes in the new mode.
        await tx.update(schema.cbRooms).set({ mode: request.mode }).where(eq(schema.cbRooms.code, sCode));
        step.bChanged = true;
        break;
      case "leave":
        step.nSince = request.nSinceRound;
        step.bChanged = await leaveRoom(tx, T, request);
        break;
    }
    return finishRequest(
      tx,
      T,
      request,
      room.version,
      step,
      nNow,
      () => finalize(tx, sCode),
      () => roomState(tx, sCode, request.pid, step.nSince),
    );
  });
}
