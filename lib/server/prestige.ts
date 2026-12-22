import { desc, and, eq, gt } from "drizzle-orm";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";
import type { MpParsedRequest, MpResponse, MpRoomState } from "@/lib/prestige/protocol";
import { rosterKey, type MpEntry, type MpRound } from "@/lib/prestige/rules";
import { storyStarts, type MpStory } from "@/lib/prestige/story";
import { addResult, authed, completeRound, createRoom, finishRequest, joinRoom, leaveRoom, N_ROUNDS_MAX, pollRoom, RoomError, roomPeople, type RoomTables, type Tx } from "@/lib/server/rooms";

/** Manchester Prestige rooms (the shared room model of lib/server/rooms.ts plus the story switch). */

/** Requests per minute and device (polling every 2 s is 30). */
export const N_MP_RATE_MAX = 150;

const T: RoomTables = { rooms: schema.mpRooms, members: schema.mpMembers, results: schema.mpResults };
type Room = typeof schema.mpRooms.$inferSelect;

async function lockRoom(tx: Tx, sCode: string): Promise<Room> {
  const [room] = await tx.select().from(schema.mpRooms).where(eq(schema.mpRooms.code, sCode)).for("update");
  if (!room) throw new RoomError("room", 404);
  return room;
}

/** Closes the open round when every required player has a result. */
async function finalize(tx: Tx, sCode: string): Promise<void> {
  const [room] = await tx.select().from(schema.mpRooms).where(eq(schema.mpRooms.code, sCode));
  if (!room) return;
  const aEntries = await completeRound(tx, T, sCode, room.round);
  if (!aEntries) return;
  await tx.insert(schema.mpRounds).values({ room: sCode, n: room.round, roster: rosterKey(aEntries.map((e) => e.pid)), entries: aEntries });
  await tx.update(schema.mpRooms).set({ round: room.round + 1 }).where(eq(schema.mpRooms.code, sCode));
}

async function roomState(tx: Tx, sCode: string, sPid: string, nSinceRound: number): Promise<MpRoomState> {
  const [room] = await tx.select().from(schema.mpRooms).where(eq(schema.mpRooms.code, sCode));
  if (!room) throw new RoomError("room", 404);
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
    ...(await roomPeople(tx, T, sCode, room.round, sPid)),
    rounds: aRounds.reverse().map((r): MpRound => ({ n: r.n, roster: r.roster, entries: r.entries as MpEntry[] })),
  };
}

/**
 * Handles one request. Every action that changes something bumps the room version; a poll whose
 * version is current gets only { bUnchanged: true }.
 */
export async function handlePrestige(db: Db, request: MpParsedRequest, nNow: number, random: () => number = Math.random): Promise<MpResponse> {
  if (request.action === "create") {
    const state = await db.transaction(async (tx) => {
      const sCode = await createRoom(tx, T, request, nNow, random, async (sNew) => {
        const aInserted = await tx.insert(schema.mpRooms).values({ code: sNew, round: 1, version: 1, story: null, createdAt: nNow, updatedAt: nNow }).onConflictDoNothing().returning({ code: schema.mpRooms.code });
        return aInserted.length > 0;
      });
      return roomState(tx, sCode, request.pid, 0);
    });
    return { bUnchanged: false, state };
  }
  const sCode = request.code;
  return db.transaction(async (tx): Promise<MpResponse> => {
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
      case "submit": {
        const member = await authed(tx, T, request, true);
        step.nSince = request.nSinceRound;
        // A result for another round (already closed, or a stale client) is ignored; the state tells.
        if (request.nRound !== room.round || member.since > room.round) break;
        step.bChanged = await addResult(tx, T, sCode, room.round, request.pid, request.ms);
        break;
      }
      case "leave":
        step.nSince = request.nSinceRound;
        step.bChanged = await leaveRoom(tx, T, request);
        break;
      case "story": {
        await authed(tx, T, request, true);
        step.nSince = request.nSinceRound;
        const previous = room.story as MpStory | null;
        const level = request.level ?? previous?.level ?? "easy";
        // Root and PB start over with every story; ending one keeps them (nStart and the list stay).
        const aStarts = storyStarts(previous);
        const story: MpStory = request.bOn
          ? { bOn: true, nStart: room.round, nSeed: Math.floor(random() * 2 ** 31), level, aStarts: [...aStarts.filter((n) => n !== room.round), room.round].slice(-N_ROUNDS_MAX) }
          : { bOn: false, nStart: previous?.nStart ?? 0, nSeed: 0, level, aStarts };
        await tx.update(schema.mpRooms).set({ story }).where(eq(schema.mpRooms.code, sCode));
        step.bChanged = true;
        break;
      }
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
