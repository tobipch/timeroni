import { and, desc, eq, gt } from "drizzle-orm";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";
import type { CbNextScramble, CbNotice, CbParsedRequest, CbResponse, CbRoomState } from "@/lib/battle/protocol";
import type { CbEntry, CbMode, CbRound } from "@/lib/battle/rules";
import { addCupResult, championOf, cupView, drawPlayers, N_CUP_MAX_PLAYERS, N_CUP_MIN_PLAYERS, newCup, setCupScramble, settleCup, type Cup } from "@/lib/battle/tournament";
import { meanOfValues } from "@/lib/stats/average";
import { N_CB_DNF } from "@/lib/battle/rules";
import type { EventId } from "@/lib/scramble/events";
import { addResult, authed, completeRound, createRoom, finishRequest, joinRoom, leaveRoom, N_ROUNDS_MAX, pollRoom, RoomError, roomPeople, type RoomTables, type Tx } from "@/lib/server/rooms";

/**
 * Cube Battle rooms (the shared room model of lib/server/rooms.ts). The room holds the event and the open
 * round's scramble: the first device that sends one sets it, so every player solves the same scramble. A
 * round closes once every required player has a result; an event switch starts the next round at once and
 * drops the open results. In the mode "cup" the open round waits and the tournament in the room's cup column
 * runs (lib/battle/tournament.ts); the row lock on the room keeps its changes in order.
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

/** The room's cup column. nLastId keeps the ids growing, so a late request never hits a newer tournament. */
interface CupStore {
  nLastId: number;
  mAverages: Record<string, { event: string; ms: number }>;
  cup: Cup | null;
}
const cupStore = (room: Room): CupStore => (room.cup as CupStore | null) ?? { nLastId: 0, mAverages: {}, cup: null };
const saveCup = async (tx: Tx, sCode: string, store: CupStore): Promise<void> => {
  await tx.update(schema.cbRooms).set({ cup: store }).where(eq(schema.cbRooms.code, sCode));
};
const activeMembers = (tx: Tx, sCode: string) =>
  tx
    .select({ pid: schema.cbMembers.pid, name: schema.cbMembers.name })
    .from(schema.cbMembers)
    .where(and(eq(schema.cbMembers.room, sCode), eq(schema.cbMembers.active, true)));

/** Averages in the room's event: the one a player sent, else the mean of its times in this room. */
async function averagesOf(tx: Tx, room: Room): Promise<Record<string, number>> {
  const mAverages: Record<string, number> = {};
  const mTimes = new Map<string, number[]>();
  const aRounds = await tx
    .select({ entries: schema.cbRounds.entries })
    .from(schema.cbRounds)
    .where(and(eq(schema.cbRounds.room, room.code), eq(schema.cbRounds.event, room.event)))
    .orderBy(desc(schema.cbRounds.n))
    .limit(12);
  for (const { entries } of aRounds) for (const e of entries as CbEntry[]) if (e.ms !== N_CB_DNF) mTimes.set(e.pid, [...(mTimes.get(e.pid) ?? []), e.ms]);
  for (const [sPid, aTimes] of mTimes) mAverages[sPid] = Math.round(meanOfValues(aTimes) ?? 0);
  for (const [sPid, average] of Object.entries(cupStore(room).mAverages)) if (average.event === room.event) mAverages[sPid] = average.ms;
  return mAverages;
}

/** Players who left lose their open match. */
async function settleRoomCup(tx: Tx, room: Room): Promise<void> {
  const store = cupStore(room);
  if (!store.cup || championOf(store.cup) !== null) return;
  const setHere = new Set((await activeMembers(tx, room.code)).map((m) => m.pid));
  await saveCup(tx, room.code, { ...store, cup: settleCup(store.cup, (sPid) => setHere.has(sPid)) });
}

/**
 * Closes the open round when it has a scramble and every required player has a result. The next one opens with the
 * scramble that came along with the last result, if any (nobody waits for a search and another request).
 */
async function finalize(tx: Tx, sCode: string, next?: CbNextScramble): Promise<void> {
  const [room] = await tx.select().from(schema.cbRooms).where(eq(schema.cbRooms.code, sCode));
  if (!room) return;
  await settleRoomCup(tx, room);
  // During a tournament the open round waits.
  if (room.scramble === null || room.mode === "cup") return;
  const aEntries = await completeRound(tx, T, sCode, room.round);
  if (!aEntries) return;
  await tx.insert(schema.cbRounds).values({ room: sCode, n: room.round, event: room.event, scramble: room.scramble, entries: aEntries, mode: room.mode });
  await tx.update(schema.cbRooms).set({ round: room.round + 1, scramble: next?.event === room.event && next.scramble !== room.scramble ? next.scramble : null }).where(eq(schema.cbRooms.code, sCode));
}

const modeOf = (sMode: string): CbMode => (sMode === "team" || sMode === "cup" ? sMode : "battle");

async function cupState(tx: Tx, room: Room, sPid: string): Promise<Pick<CbRoomState, "cup" | "mAverages">> {
  const { cup } = cupStore(room);
  if (room.mode !== "cup") return { cup: null, mAverages: {} };
  // The averages are only for the draw.
  return { cup: cup ? { ...cupView(cup, sPid), event: cup.event as EventId } : null, mAverages: cup ? {} : await averagesOf(tx, room) };
}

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
    ...(await cupState(tx, room, sPid)),
    ...(await roomPeople(tx, T, sCode, room.round, sPid)),
    rounds: aRounds.reverse().map((r): CbRound => ({ n: r.n, event: r.event, scramble: r.scramble, entries: r.entries as CbEntry[], mode: modeOf(r.mode) })),
  };
}

/** Handles one request; a poll whose version is current gets only { bUnchanged: true }. */
export async function handleBattle(db: Db, request: CbParsedRequest, nNow: number, random: () => number = Math.random): Promise<CbResponse> {
  if (request.action === "create") {
    const state = await db.transaction(async (tx) => {
      const sCode = await createRoom(tx, T, request, nNow, random, async (sNew) => {
        const [inserted] = await tx
          .insert(schema.cbRooms)
          .ignore()
          .values({ code: sNew, round: 1, version: 1, event: request.event, mode: request.mode, scramble: null, notice: null, createdAt: nNow, updatedAt: nNow });
        return inserted.affectedRows > 0;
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
      case "cupAverage": {
        await authed(tx, T, request, true);
        step.nSince = request.nSinceRound;
        const store = cupStore(room);
        const known = store.mAverages[request.pid];
        if (known?.event === request.event && known.ms === request.ms) break;
        await saveCup(tx, sCode, { ...store, mAverages: { ...store.mAverages, [request.pid]: { event: request.event, ms: request.ms } } });
        step.bChanged = true;
        break;
      }
      case "cupStart": {
        await authed(tx, T, request, true);
        step.nSince = request.nSinceRound;
        const store = cupStore(room);
        // Two players tapped Start: the first one counts.
        if (room.mode !== "cup" || store.cup) break;
        const mAverages = await averagesOf(tx, room);
        const aPlayers = (await activeMembers(tx, sCode)).map((m) => ({ ...m, nAverageMs: mAverages[m.pid] ?? null }));
        if (aPlayers.length < N_CUP_MIN_PLAYERS || aPlayers.length > N_CUP_MAX_PLAYERS) break;
        const nLastId = store.nLastId + 1;
        await saveCup(tx, sCode, { ...store, nLastId, cup: newCup(nLastId, room.event, request.nTo, drawPlayers(aPlayers, request.draw, random)) });
        step.bChanged = true;
        break;
      }
      case "cupScramble":
      case "cupSubmit": {
        await authed(tx, T, request, true);
        step.nSince = request.nSinceRound;
        const store = cupStore(room);
        if (store.cup?.nId !== request.nId) break;
        const at = { nRound: request.nCupRound, nIndex: request.nIndex, nSolve: request.nSolve };
        const cup = request.action === "cupScramble" ? setCupScramble(store.cup, request.pid, at, request.scramble) : addCupResult(store.cup, request.pid, at, request.ms, request.next?.event === store.cup.event ? request.next.scramble : null);
        if (cup === store.cup) break;
        await saveCup(tx, sCode, { ...store, cup });
        // finalize() settles it: the point can decide the match.
        step.bChanged = true;
        break;
      }
      case "cupEnd": {
        await authed(tx, T, request, true);
        step.nSince = request.nSinceRound;
        const store = cupStore(room);
        if (store.cup?.nId !== request.nId) break;
        await saveCup(tx, sCode, { ...store, cup: null });
        step.bChanged = true;
        break;
      }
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
      () => finalize(tx, sCode, request.action === "submit" ? request.next : undefined),
      () => roomState(tx, sCode, request.pid, step.nSince),
    );
  });
}
