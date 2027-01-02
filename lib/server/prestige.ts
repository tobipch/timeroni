import { asc, desc, and, eq, gt, gte } from "drizzle-orm";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";
import type { MpParsedRequest, MpResponse, MpRoomState } from "@/lib/prestige/protocol";
import type { EventId } from "@/lib/scramble/events";
import { rosterKey, type MpEntry, type MpRound } from "@/lib/prestige/rules";
import { A_SECRET_STORIES, isUnlockLevel, storyStarts, storyState, type MpStory, type StoryState } from "@/lib/prestige/story";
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

/** A journey is decided after 16 rounds at most (extreme); a story that runs longer cannot be won any more. */
const N_JOURNEY_ROUNDS_MAX = 20;
/** Rounds before the journey that set the first thresholds (stageParams). */
const N_ROUNDS_BEFORE = 5;

const toRound = (r: typeof schema.mpRounds.$inferSelect): MpRound => ({ n: r.n, roster: r.roster, entries: r.entries as MpEntry[], event: r.event });

/** The room's journey as every device computes it. */
async function journeyState(tx: Tx, sCode: string, story: MpStory): Promise<StoryState | null> {
  const aRounds = await tx
    .select()
    .from(schema.mpRounds)
    .where(and(eq(schema.mpRounds.room, sCode), gte(schema.mpRounds.n, story.nStart - N_ROUNDS_BEFORE)))
    .orderBy(asc(schema.mpRounds.n))
    .limit(N_ROUNDS_MAX);
  return storyState(aRounds.map(toRound), story, 1);
}

/** Closes the open round when every required player has a result. */
async function finalize(tx: Tx, sCode: string): Promise<void> {
  const [room] = await tx.select().from(schema.mpRooms).where(eq(schema.mpRooms.code, sCode));
  if (!room) return;
  const aEntries = await completeRound(tx, T, sCode, room.round);
  if (!aEntries) return;
  await tx.insert(schema.mpRounds).values({ room: sCode, n: room.round, roster: rosterKey(aEntries.map((e) => e.pid)), entries: aEntries, event: room.event });
  // The round that wins a hard or extreme journey brings the room a ticket for one secret journey.
  let story = room.story as MpStory | null;
  if (story?.bOn && !story.bTicket && isUnlockLevel(story.level) && room.round - story.nStart < N_JOURNEY_ROUNDS_MAX) {
    const state = await journeyState(tx, sCode, story);
    if (state?.bWon && state.nLastRound === room.round) story = { ...story, bTicket: true };
  }
  await tx.update(schema.mpRooms).set({ round: room.round + 1, story }).where(eq(schema.mpRooms.code, sCode));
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
    event: room.event as EventId,
    story: (room.story as MpStory | null) ?? null,
    ...(await roomPeople(tx, T, sCode, room.round, sPid)),
    rounds: aRounds.reverse().map(toRound),
  };
}

/**
 * Handles one request. Every action that changes something bumps the room version; a poll whose
 * version is current gets only { bUnchanged: true }. bAdmin: signed in with a WCA ID of ADMIN_WCA_IDS (the secret
 * journeys are always open and may be chosen).
 */
export async function handlePrestige(db: Db, request: MpParsedRequest, nNow: number, random: () => number = Math.random, bAdmin = false): Promise<MpResponse> {
  if (request.action === "create") {
    const state = await db.transaction(async (tx) => {
      const sCode = await createRoom(tx, T, request, nNow, random, async (sNew) => {
        const [inserted] = await tx.insert(schema.mpRooms).ignore().values({ code: sNew, round: 1, version: 1, story: null, event: request.event, createdAt: nNow, updatedAt: nNow });
        return inserted.affectedRows > 0;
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
        const bTicket = previous?.bTicket === true;
        const bSecret = request.bOn && level === "secret";
        // No ticket (any more: somebody else just opened it): the room stays as it is, the state tells.
        if (bSecret && !bTicket && !bAdmin) break;
        // Opening the ticket uses it up, win or lose; an admin's journey leaves it in the room.
        const keep = bTicket && (!bSecret || bAdmin) ? { bTicket } : {};
        const story: MpStory = request.bOn
          ? { bOn: true, nStart: room.round, nSeed: Math.floor(random() * 2 ** 31), level, aStarts: [...aStarts.filter((n) => n !== room.round), room.round].slice(-N_ROUNDS_MAX), ...keep }
          : { bOn: false, nStart: previous?.nStart ?? 0, nSeed: 0, level, aStarts, ...keep };
        if (request.bOn) story.event = room.event;
        if (bSecret) story.secret = (bAdmin ? request.secret : undefined) ?? A_SECRET_STORIES[Math.floor(random() * A_SECRET_STORIES.length)] ?? "walliselle";
        await tx.update(schema.mpRooms).set({ story }).where(eq(schema.mpRooms.code, sCode));
        step.bChanged = true;
        break;
      }
      case "event": {
        await authed(tx, T, request, true);
        step.nSince = request.nSinceRound;
        if (request.event === room.event) break;
        const nNext = room.round + 1;
        const previous = room.story as MpStory | null;
        // Sums of two events cannot be compared: Root and PB start over as with a new story, a running one ends, the ticket stays.
        const story: MpStory = { bOn: false, nStart: nNext, nSeed: 0, level: previous?.level ?? "easy", aStarts: [...storyStarts(previous), nNext].slice(-N_ROUNDS_MAX), ...(previous?.bTicket ? { bTicket: true } : {}) };
        await tx.delete(schema.mpResults).where(eq(schema.mpResults.room, sCode));
        await tx.update(schema.mpRooms).set({ event: request.event, round: nNext, story }).where(eq(schema.mpRooms.code, sCode));
        step.bChanged = true;
        break;
      }
      case "spirit": {
        await authed(tx, T, request, true);
        step.nSince = request.nSinceRound;
        const story = room.story as MpStory | null;
        // The first answer counts; a later one (or one without a question) changes nothing.
        if (!story?.bOn || !(await journeyState(tx, sCode, story))?.bAsk) break;
        await tx
          .update(schema.mpRooms)
          .set({ story: { ...story, spirit: { nRound: room.round - 1, bUp: request.bUp } } satisfies MpStory })
          .where(eq(schema.mpRooms.code, sCode));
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
