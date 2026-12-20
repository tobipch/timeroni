import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { describe, expect, it } from "vitest";
import { cbRequestSchema, type CbRequest, type CbResponse, type CbRoomState } from "@/lib/battle/protocol";
import { N_CB_DNF } from "@/lib/battle/rules";
import { handleBattle } from "@/lib/server/battle";
import * as schema from "@/lib/server/db/schema";
import { N_INACTIVE_MS, N_ROOM_IDLE_MS, N_SEEN_WRITE_MS, RoomError } from "@/lib/server/rooms";
import type { Db } from "@/lib/server/sync";

async function serverDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return db as unknown as Db;
}

const player = (s: string) => ({ pid: `pid-${s}`.padEnd(16, "x"), token: `token-${s}`.padEnd(40, "y") });
const A = player("a");
const B = player("b");
const C = player("c");

async function send(db: Db, request: CbRequest, nNow = 1000, random?: () => number): Promise<CbResponse> {
  return handleBattle(db, cbRequestSchema.parse(request), nNow, random);
}
function state(response: CbResponse): CbRoomState {
  if (response.bUnchanged) throw new Error("unchanged");
  return response.state;
}
async function rejects(promise: Promise<unknown>, sCode: string) {
  await expect(promise).rejects.toSatisfy((e: unknown) => e instanceof RoomError && e.code === sCode);
}

/** A room of Anna and Ben with the open round's scramble set. */
async function room(db: Db) {
  const sCode = state(await send(db, { action: "create", ...A, name: "Anna" })).code;
  state(await send(db, { action: "join", ...B, code: sCode, name: "Ben" }));
  state(await send(db, { action: "scramble", ...A, code: sCode, nRound: 1, event: "333", scramble: "R U R'" }));
  return sCode;
}

describe("Cube Battle server", () => {
  it("creates a room with an event; the first scramble of a round counts for everyone", async () => {
    const db = await serverDb();
    const created = state(await send(db, { action: "create", ...A, name: "Anna", event: "222" }));
    expect(created).toMatchObject({ nRound: 1, event: "222", sScramble: null, notice: null });
    const sCode = created.code;
    state(await send(db, { action: "join", ...B, code: sCode, name: "Ben" }));
    // Before a scramble nothing can be sent.
    expect(state(await send(db, { action: "submit", ...B, code: sCode, nRound: 1, ms: 5000 })).aSubmitted).toEqual([]);
    // A scramble for another event or round is ignored; the first matching one stays.
    expect(state(await send(db, { action: "scramble", ...B, code: sCode, nRound: 1, event: "333", scramble: "R" })).sScramble).toBeNull();
    expect(state(await send(db, { action: "scramble", ...B, code: sCode, nRound: 2, event: "222", scramble: "R" })).sScramble).toBeNull();
    expect(state(await send(db, { action: "scramble", ...B, code: sCode, nRound: 1, event: "222", scramble: "F2 U'" })).sScramble).toBe("F2 U'");
    const after = state(await send(db, { action: "scramble", ...A, code: sCode, nRound: 1, event: "222", scramble: "R2" }));
    expect(after.sScramble).toBe("F2 U'");
    await rejects(send(db, { action: "join", ...C, code: "ZZZZ", name: "C" }), "room");
  });

  it("closes a round once everyone sent a result and stores event and scramble", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    const one = state(await send(db, { action: "submit", ...B, code: sCode, nRound: 1, ms: 9000 }));
    expect(one).toMatchObject({ nRound: 1, aSubmitted: [B.pid], nMyMs: 9000 });
    // The first answer counts.
    expect(state(await send(db, { action: "submit", ...B, code: sCode, nRound: 1, ms: 1 })).nMyMs).toBe(9000);
    const done = state(await send(db, { action: "submit", ...A, code: sCode, nRound: 1, ms: N_CB_DNF }));
    expect(done).toMatchObject({ nRound: 2, sScramble: null, aSubmitted: [], nMyMs: null });
    expect(done.rounds).toEqual([{ n: 1, event: "333", scramble: "R U R'", entries: [{ pid: A.pid, name: "Anna", ms: N_CB_DNF }, { pid: B.pid, name: "Ben", ms: 9000 }], mode: "battle" }]);
    // A late result for the closed round is ignored.
    expect(state(await send(db, { action: "submit", ...A, code: sCode, nRound: 1, ms: 5000 })).aSubmitted).toEqual([]);
  });

  it("together mode: set at creation or switched by anyone, kept with every round", async () => {
    const db = await serverDb();
    const created = state(await send(db, { action: "create", ...A, name: "Anna", mode: "team" }));
    expect(created.mode).toBe("team");
    const sCode = await room(db);
    expect(state(await send(db, { action: "poll", ...A, code: sCode })).mode).toBe("battle");
    state(await send(db, { action: "submit", ...A, code: sCode, nRound: 1, ms: 8000 }));
    // The switch keeps the open round's results; the round closes in the new mode.
    const switched = state(await send(db, { action: "mode", ...B, code: sCode, mode: "team" }));
    expect(switched).toMatchObject({ mode: "team", nRound: 1, aSubmitted: [A.pid] });
    expect(state(await send(db, { action: "mode", ...A, code: sCode, mode: "team" })).nVersion).toBe(switched.nVersion);
    const done = state(await send(db, { action: "submit", ...B, code: sCode, nRound: 1, ms: 9000 }));
    expect(done.rounds.map((r) => [r.n, r.mode])).toEqual([[1, "team"]]);
    state(await send(db, { action: "mode", ...A, code: sCode, mode: "battle" }));
    state(await send(db, { action: "scramble", ...A, code: sCode, nRound: 2, event: "333", scramble: "F" }));
    state(await send(db, { action: "submit", ...A, code: sCode, nRound: 2, ms: 1000 }));
    const second = state(await send(db, { action: "submit", ...B, code: sCode, nRound: 2, ms: 2000 }));
    expect(second.rounds.map((r) => [r.n, r.mode])).toEqual([
      [1, "team"],
      [2, "battle"],
    ]);
    await rejects(send(db, { action: "mode", ...C, code: sCode, mode: "team" }), "auth");
  });

  it("switches the event for everyone: a new round, no scramble, open results dropped, a notice", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    state(await send(db, { action: "submit", ...A, code: sCode, nRound: 1, ms: 8000 }));
    const switched = state(await send(db, { action: "event", ...B, code: sCode, event: "pyram" }));
    expect(switched).toMatchObject({ nRound: 2, event: "pyram", sScramble: null, aSubmitted: [], notice: { pid: B.pid, name: "Ben", event: "pyram", nRound: 2 } });
    expect(switched.rounds).toEqual([]);
    // The same event again changes nothing.
    expect(state(await send(db, { action: "event", ...A, code: sCode, event: "pyram" })).nVersion).toBe(switched.nVersion);
    // A result for the dropped round is ignored.
    state(await send(db, { action: "scramble", ...A, code: sCode, nRound: 2, event: "pyram", scramble: "U L' r" }));
    expect(state(await send(db, { action: "submit", ...B, code: sCode, nRound: 1, ms: 5000 })).aSubmitted).toEqual([]);
    state(await send(db, { action: "submit", ...A, code: sCode, nRound: 2, ms: 4000 }));
    const done = state(await send(db, { action: "submit", ...B, code: sCode, nRound: 2, ms: 3000 }));
    expect(done.rounds.map((r) => [r.n, r.event, r.scramble])).toEqual([[2, "pyram", "U L' r"]]);
  });

  it("answers polls with only the version when nothing changed, and only newer rounds", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    state(await send(db, { action: "submit", ...A, code: sCode, nRound: 1, ms: 8000 }));
    const done = state(await send(db, { action: "submit", ...B, code: sCode, nRound: 1, ms: 9000 }));
    expect(await send(db, { action: "poll", ...A, code: sCode, nVersion: done.nVersion })).toEqual({ bUnchanged: true, nVersion: done.nVersion });
    expect(state(await send(db, { action: "poll", ...A, code: sCode, nSinceRound: 1 })).rounds).toEqual([]);
  });

  it("checks the token; others cannot act as a player", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    const fake = { pid: A.pid, token: "z".repeat(40) };
    await rejects(send(db, { action: "poll", ...fake, code: sCode }), "auth");
    await rejects(send(db, { action: "join", ...fake, code: sCode, name: "X" }), "auth");
    await rejects(send(db, { action: "event", ...C, code: sCode, event: "444" }), "auth");
    await rejects(send(db, { action: "poll", ...A, code: "ZZZZ" }), "room");
  });

  it("a kick or leave closes the round for the others; a player can come back", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    state(await send(db, { action: "join", ...C, code: sCode, name: "Cleo" }));
    state(await send(db, { action: "submit", ...A, code: sCode, nRound: 1, ms: 8000 }));
    state(await send(db, { action: "submit", ...B, code: sCode, nRound: 1, ms: 9000 }));
    const kicked = state(await send(db, { action: "leave", ...A, code: sCode, target: C.pid }));
    expect(kicked.nRound).toBe(2);
    expect(kicked.members.find((m) => m.pid === C.pid)?.bActive).toBe(false);
    // A removed player cannot act until it joins again.
    await rejects(send(db, { action: "event", ...C, code: sCode, event: "444" }), "auth");
    const back = state(await send(db, { action: "join", ...C, code: sCode, name: "Cleo" }));
    expect(back.members.find((m) => m.pid === C.pid)).toMatchObject({ bActive: true, nSince: 2 });
    // Joining again while active keeps the place.
    expect(state(await send(db, { action: "join", ...A, code: sCode, name: "Anna" })).members[0]).toMatchObject({ nSince: 1 });
    // Leaving twice changes nothing the second time.
    const left = state(await send(db, { action: "leave", ...B, code: sCode }));
    expect(state(await send(db, { action: "leave", ...B, code: sCode })).nVersion).toBe(left.nVersion);
  });

  it("players who stop polling leave; heartbeats are written now and then", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    const nLater = 1000 + N_SEEN_WRITE_MS + 1;
    state(await send(db, { action: "poll", ...B, code: sCode }, nLater));
    const after = state(await send(db, { action: "poll", ...A, code: sCode }, nLater + N_INACTIVE_MS - 5000));
    expect(after.members.every((m) => m.bActive)).toBe(true);
    const gone = state(await send(db, { action: "poll", ...A, code: sCode }, nLater + N_INACTIVE_MS + 1));
    expect(gone.members.find((m) => m.pid === B.pid)?.bActive).toBe(false);
  });

  it("deletes a room when the last player leaves", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    await send(db, { action: "submit", ...A, code: sCode, nRound: 1, ms: 10000 });
    await send(db, { action: "submit", ...B, code: sCode, nRound: 1, ms: 12000 });
    state(await send(db, { action: "leave", ...B, code: sCode }));
    expect(await send(db, { action: "leave", ...A, code: sCode })).toMatchObject({ bUnchanged: true });
    await rejects(send(db, { action: "poll", ...A, code: sCode }), "room");
    expect(await db.select().from(schema.cbMembers)).toHaveLength(0);
    expect(await db.select().from(schema.cbRounds)).toHaveLength(0);
  }, 30_000);

  it("deletes idle rooms and retries taken codes", async () => {
    const db = await serverDb();
    const first = state(await send(db, { action: "create", ...A, name: "A" }, 1000, () => 0));
    expect(first.code).toBe("AAAA");
    let n = 0;
    expect(state(await send(db, { action: "create", ...B, name: "B" }, 1000, () => (n++ < 4 ? 0 : 0.99))).code).toBe("ZZZZ");
    await send(db, { action: "create", ...C, name: "C" }, 1000 + N_ROOM_IDLE_MS + 1, () => 0.5);
    await rejects(send(db, { action: "poll", ...A, code: "AAAA" }), "room");
    // Every code taken: the server gives up.
    const full = await serverDb();
    await send(full, { action: "create", ...A, name: "A" }, 1000, () => 0);
    await rejects(send(full, { action: "create", ...B, name: "B" }, 1000, () => 0), "server");
    // Two in-process databases with every migration: slower than the default 5 s on CI runners.
  }, 30_000);
});
