import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { describe, expect, it } from "vitest";
import { mpRequestSchema, type MpRequest, type MpResponse, type MpRoomState } from "@/lib/prestige/protocol";
import { N_MP_DNF } from "@/lib/prestige/rules";
import * as schema from "@/lib/server/db/schema";
import { handlePrestige } from "@/lib/server/prestige";
import { hashToken, N_INACTIVE_MS, N_ROOM_IDLE_MS, N_SEEN_WRITE_MS, RoomError } from "@/lib/server/rooms";
import { takeRateLimit, type Db } from "@/lib/server/sync";

async function serverDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return db as unknown as Db;
}

const player = (s: string) => ({ pid: `pid-${s}`.padEnd(16, "x"), token: `token-${s}`.padEnd(40, "y") });
const A = player("a");
const B = player("b");
const C = player("c");

/** Sends a request through the Zod schema like the route does. */
async function send(db: Db, request: MpRequest, nNow = 1000, random?: () => number): Promise<MpResponse> {
  return handlePrestige(db, mpRequestSchema.parse(request), nNow, random);
}
function state(response: MpResponse): MpRoomState {
  if (response.bUnchanged) throw new Error("unchanged");
  return response.state;
}
async function rejects(promise: Promise<unknown>, sCode: string) {
  await expect(promise).rejects.toSatisfy((e: unknown) => e instanceof RoomError && e.code === sCode);
}

async function room(db: Db) {
  const created = state(await send(db, { action: "create", ...A, name: "Anna" }));
  const sCode = created.code;
  state(await send(db, { action: "join", ...B, code: sCode, name: "Ben" }));
  return sCode;
}

describe("Manchester Prestige server", () => {
  it("creates a room and lets others join with the code", async () => {
    const db = await serverDb();
    const created = state(await send(db, { action: "create", ...A, name: "Anna" }));
    expect(created.code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(created.nRound).toBe(1);
    expect(created.members).toEqual([{ pid: A.pid, name: "Anna", bActive: true, nSince: 1 }]);
    const joined = state(await send(db, { action: "join", ...B, code: created.code, name: "Ben" }));
    expect(joined.members.map((m) => m.name)).toEqual(["Anna", "Ben"]);
    expect(joined.nVersion).toBeGreaterThan(created.nVersion);
    await rejects(send(db, { action: "join", ...C, code: "ZZZZ", name: "C" }), "room");
  });

  it("retries taken codes", async () => {
    const db = await serverDb();
    const first = state(await send(db, { action: "create", ...A, name: "A" }, 1000, () => 0));
    expect(first.code).toBe("AAAA");
    let n = 0;
    const second = state(await send(db, { action: "create", ...B, name: "B" }, 1000, () => (n++ < 4 ? 0 : 0.99)));
    expect(second.code).toBe("ZZZZ");
    await rejects(send(db, { action: "create", ...C, name: "C" }, 1000, () => 0), "server");
  });

  it("closes a round once everyone sent a result, in join order", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    const afterA = state(await send(db, { action: "submit", ...A, code: sCode, nRound: 1, ms: 9490 }));
    expect(afterA.aSubmitted).toEqual([A.pid]);
    expect(afterA.nMyMs).toBe(9490);
    expect(afterA.rounds).toEqual([]);
    // The first answer counts.
    const again = state(await send(db, { action: "submit", ...A, code: sCode, nRound: 1, ms: 5000 }));
    expect(again.nMyMs).toBe(9490);
    const done = state(await send(db, { action: "submit", ...B, code: sCode, nRound: 1, ms: N_MP_DNF }));
    expect(done.nRound).toBe(2);
    expect(done.aSubmitted).toEqual([]);
    expect(done.nMyMs).toBeNull();
    expect(done.rounds).toEqual([
      {
        n: 1,
        roster: [A.pid, B.pid].sort().join(","),
        entries: [
          { pid: A.pid, name: "Anna", ms: 9490 },
          { pid: B.pid, name: "Ben", ms: N_MP_DNF },
        ],
      },
    ]);
    // A result for a closed round is ignored.
    const stale = state(await send(db, { action: "submit", ...A, code: sCode, nRound: 1, ms: 8000, nSinceRound: 1 }));
    expect(stale.aSubmitted).toEqual([]);
    expect(stale.rounds).toEqual([]);
  });

  it("answers polls with only the version when nothing changed, and only newer rounds", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    await send(db, { action: "submit", ...A, code: sCode, nRound: 1, ms: 10000 });
    const full = state(await send(db, { action: "submit", ...B, code: sCode, nRound: 1, ms: 11000 }));
    expect(await send(db, { action: "poll", ...A, code: sCode, nVersion: full.nVersion, nSinceRound: 1 })).toEqual({ bUnchanged: true, nVersion: full.nVersion });
    const fresh = state(await send(db, { action: "poll", ...A, code: sCode, nVersion: 0, nSinceRound: 1 }));
    expect(fresh.rounds).toEqual([]);
    expect(state(await send(db, { action: "poll", ...A, code: sCode })).rounds).toHaveLength(1);
  });

  it("checks the token; other devices cannot act as a player", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    const thief = { pid: A.pid, token: "z".repeat(40) };
    await rejects(send(db, { action: "poll", ...thief, code: sCode }), "auth");
    await rejects(send(db, { action: "join", ...thief, code: sCode, name: "X" }), "auth");
    await rejects(send(db, { action: "submit", ...C, code: sCode, nRound: 1, ms: 1000 }), "auth");
    await rejects(send(db, { action: "poll", ...C, code: "ZZZZ" }), "room");
    const row = (await db.select().from(schema.mpMembers)).find((m) => m.pid === A.pid);
    expect(row?.tokenHash).toBe(hashToken(A.token));
    expect(row?.tokenHash).not.toContain(A.token);
  });

  it("a leave or a kick closes the round for the others and starts a new line-up", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    state(await send(db, { action: "join", ...C, code: sCode, name: "Cleo" }));
    await send(db, { action: "submit", ...A, code: sCode, nRound: 1, ms: 10000 });
    await send(db, { action: "submit", ...B, code: sCode, nRound: 1, ms: 10000 });
    const kicked = state(await send(db, { action: "leave", ...A, code: sCode, target: C.pid }));
    expect(kicked.nRound).toBe(2);
    expect(kicked.rounds[0]?.entries.map((e) => e.name)).toEqual(["Anna", "Ben"]);
    expect(kicked.members.find((m) => m.pid === C.pid)?.bActive).toBe(false);
    // A removed player cannot act, but can poll and join again (from the open round on).
    await rejects(send(db, { action: "submit", ...C, code: sCode, nRound: 2, ms: 1000 }), "auth");
    await rejects(send(db, { action: "leave", ...C, code: sCode, target: A.pid }), "auth");
    expect(state(await send(db, { action: "poll", ...C, code: sCode })).nRound).toBe(2);
    const back = state(await send(db, { action: "join", ...C, code: sCode, name: "Cleo 2" }));
    expect(back.members.find((m) => m.pid === C.pid)).toEqual({ pid: C.pid, name: "Cleo 2", bActive: true, nSince: 2 });
    // Leaving twice changes nothing.
    const left = state(await send(db, { action: "leave", ...B, code: sCode }));
    const nVersion = left.nVersion;
    expect(state(await send(db, { action: "leave", ...B, code: sCode })).nVersion).toBe(nVersion);
    // A reload of an active player keeps its place.
    const reload = state(await send(db, { action: "join", ...A, code: sCode, name: "Anna" }));
    expect(reload.members.find((m) => m.pid === A.pid)?.nSince).toBe(1);
  });

  it("players who stop polling leave; heartbeats are written now and then", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    await send(db, { action: "submit", ...A, code: sCode, nRound: 1, ms: 10000 });
    // A keeps polling, B goes quiet.
    const nLater = 1000 + N_SEEN_WRITE_MS + 1;
    await send(db, { action: "poll", ...A, code: sCode }, nLater);
    const aSeen = await db.select().from(schema.mpMembers);
    expect(aSeen.find((m) => m.pid === A.pid)?.lastSeen).toBe(nLater);
    const after = state(await send(db, { action: "poll", ...A, code: sCode }, nLater + N_INACTIVE_MS - 5000));
    expect(after.members.find((m) => m.pid === B.pid)?.bActive).toBe(false);
    expect(after.nRound).toBe(2);
    expect(after.rounds[0]?.entries.map((e) => e.name)).toEqual(["Anna"]);
  });

  it("starts, changes and ends the story", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    const on = state(await send(db, { action: "story", ...A, code: sCode, bOn: true, level: "hard" }, 1000, () => 0.5));
    expect(on.story).toEqual({ bOn: true, nStart: 1, nSeed: 2 ** 30, level: "hard", aStarts: [1] });
    const again = state(await send(db, { action: "story", ...B, code: sCode, bOn: true }, 1000, () => 0.25));
    expect(again.story).toEqual({ bOn: true, nStart: 1, nSeed: 2 ** 29, level: "hard", aStarts: [1] });
    const off = state(await send(db, { action: "story", ...A, code: sCode, bOn: false }));
    // The start stays: ending a story does not bring an older Root back.
    expect(off.story).toEqual({ bOn: false, nStart: 1, nSeed: 0, level: "hard", aStarts: [1] });
    const sCode2 = state(await send(db, { action: "create", ...C, name: "C" })).code;
    expect(state(await send(db, { action: "story", ...C, code: sCode2, bOn: true })).story?.level).toBe("easy");
  });

  it("deletes a room when the last player leaves", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    await send(db, { action: "submit", ...A, code: sCode, nRound: 1, ms: 10000 });
    await send(db, { action: "submit", ...B, code: sCode, nRound: 1, ms: 12000 });
    state(await send(db, { action: "leave", ...A, code: sCode }));
    expect(await send(db, { action: "leave", ...B, code: sCode })).toMatchObject({ bUnchanged: true });
    await rejects(send(db, { action: "poll", ...B, code: sCode }), "room");
    expect(await db.select().from(schema.mpMembers)).toHaveLength(0);
    expect(await db.select().from(schema.mpRounds)).toHaveLength(0);
  });

  it("deletes rooms in which nobody active polled for a while when a room is created", async () => {
    const db = await serverDb();
    const sCode = await room(db);
    const sQuiet = state(await send(db, { action: "create", ...C, name: "C" })).code;
    // Anna keeps polling (heartbeat written), C closed the app without leaving.
    const nLater = 1000 + N_ROOM_IDLE_MS;
    await send(db, { action: "poll", ...A, code: sCode }, nLater);
    await send(db, { action: "create", ...C, name: "C" }, nLater + 1);
    await rejects(send(db, { action: "poll", ...C, code: sQuiet }), "room");
    expect(state(await send(db, { action: "poll", ...A, code: sCode }, nLater + 2)).code).toBe(sCode);
  });

  it("rate limits per device with its own maximum", async () => {
    const db = await serverDb();
    expect(await takeRateLimit(db, "mp:x", 0, 2)).toBe(true);
    expect(await takeRateLimit(db, "mp:x", 1, 2)).toBe(true);
    expect(await takeRateLimit(db, "mp:x", 2, 2)).toBe(false);
  });
});
