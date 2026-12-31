import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { pgRequestSchema, type PgRequest, type PgRooms, type PgState } from "@/lib/play/protocol";
import * as schema from "@/lib/server/db/schema";
import { handlePlay, N_FEED_KEEP, N_PLAYGROUND_KEEP_MS } from "@/lib/server/play";
import { N_JOIN_MS, N_RESULT_MS } from "@/lib/server/playGame";
import { N_INACTIVE_MS, N_ROOM_IDLE_MS, RoomError } from "@/lib/server/rooms";
import { N_HOUR_MS, N_ROOM_JOIN_IP_MAX, takeRoomLimits } from "@/lib/server/roomLimits";
import type { Db } from "@/lib/server/sync";
import { testDb } from "./testDb";

let db: Db;
beforeAll(async () => {
  db = (await testDb()).db;
});

const person = (s: string) => ({ pid: `pid-${s}`.padEnd(16, "x"), token: `token-${s}`.padEnd(40, "y") });
const [A, B, C, D] = [person("a"), person("b"), person("c"), person("d")];
type P = typeof A;
let nId = 0;
const newId = () => `solve-${String(nId++).padStart(6, "0")}`;

async function raw(request: PgRequest, nNow: number) {
  return handlePlay(db, pgRequestSchema.parse(request), nNow);
}
async function send(request: PgRequest, nNow = 1000): Promise<PgState> {
  const answer = await raw(request, nNow);
  if (!("state" in answer)) throw new Error("no state");
  return answer.state;
}
const rejects = (promise: Promise<unknown>, sCode: string) => expect(promise).rejects.toSatisfy((e: unknown) => e instanceof RoomError && e.code === sCode);
const texts = (s: PgState) => s.rounds.map((r) => ("text" in r ? `${r.name} ${r.text}`.trim() : r.k));

const base = (ms: number) => ({ ms, src: "month" as const });
const solve = (p: P, code: string, ms: number, patch: Partial<Extract<PgRequest, { action: "solve" }>> = {}): PgRequest => ({ action: "solve", ...p, code, id: newId(), event: "333", scramble: "R U", ms, pen: "none", pbs: [], ...patch });

/** A Playground with Anna, Ben and Cleo, all on 3x3. */
async function playground(nNow = 1000): Promise<string> {
  const { code } = await send({ action: "create", ...A, name: "Anna", kind: "playground", event: "333" }, nNow);
  await send({ action: "join", ...B, code, name: "Ben", event: "333" }, nNow);
  await send({ action: "join", ...C, code, name: "Cleo", event: "444" }, nNow);
  return code;
}

describe("Playground", () => {
  it("everyone solves what they like; the others see event, times, scramble and a running timer", async () => {
    const code = await playground();
    await send({ action: "live", ...B, code, bOn: true }, 2000);
    let s = await send({ action: "poll", ...A, code }, 2500);
    expect(s.members.map((m) => [m.name, m.event])).toEqual([["Anna", "333"], ["Ben", "333"], ["Cleo", "444"]]);
    expect(s.members[1]?.nStartedAt).toBe(2000);
    s = await send(solve(B, code, 9870), 3000);
    expect(s.members[1]).toMatchObject({ nStartedAt: null, sScramble: "R U", log: [{ ms: 9870, pen: "none" }] });
    // Nothing new: only the version.
    expect(await raw({ action: "poll", ...B, code, nVersion: s.nVersion, nSinceRound: 99 }, 3100)).toEqual({ bUnchanged: true, nVersion: s.nVersion });
    s = await send({ action: "event", ...B, code, event: "222", best: 3000 }, 4000);
    expect(s.members[1]).toMatchObject({ event: "222", best: 3000, log: [] });
    expect(texts(s)).toEqual(["Anna opened the Playground", "Ben joined", "Cleo joined", "Ben switched to 2x2"]);
  });

  it("a PB, messages and reactions reach everybody; a later penalty takes the PB back", async () => {
    const code = await playground();
    const id = newId();
    const pbs = [{ kind: "single" as const, ms: 8000, before: 8500 }];
    const request = solve(A, code, 8000, { id, pbs });
    await send(request);
    // The same request again (lost answer) changes nothing.
    await send(request);
    await send({ action: "react", ...B, code, id, word: "Wow" });
    await send({ action: "say", ...B, code, id: newId(), text: "  so   fast\n" });
    let s = await send({ action: "poll", ...C, code });
    expect(s.rounds.slice(3)).toMatchObject([{ k: "pb", name: "Anna", id, pbs }, { k: "re", name: "Ben", id, word: "Wow" }, { k: "msg", name: "Ben", text: "so fast" }]);
    expect(s.members[0]?.log).toHaveLength(1);
    s = await send({ action: "penalty", ...A, code, id, pen: "dnf", pbs: [] });
    expect(s.rounds.at(-1)).toMatchObject({ k: "gone", id });
    expect(s.members[0]?.log[0]).toMatchObject({ pen: "dnf", bPb: false });
  });

  it("somebody else's scramble: both times are told", async () => {
    const code = await playground();
    const id = newId();
    await send(solve(B, code, 11_200, { id }));
    const s = await send(solve(A, code, 12_345, { dare: { pid: B.pid, id } }));
    expect(texts(s).at(-1)).toBe("Anna tried the scramble of Ben: 12.34, Ben did 11.20");
  });

  it("stays open for a day after the last person, with its messages, and then closes", async () => {
    const N0 = 50_000_000;
    const code = await playground(N0);
    await send({ action: "say", ...A, code, id: newId(), text: "see you" }, N0);
    for (const p of [A, B, C]) await raw({ action: "leave", ...p, code }, N0 + 1000);
    // A late poll does not bring anybody back.
    expect((await send({ action: "poll", ...A, code }, N0 + 1100)).members[0]?.bActive).toBe(false);
    const rooms = (await raw({ action: "rooms", ...A, kind: "playground", codes: [code, "ZZZZ"] }, N0 + 2000)) as PgRooms;
    expect(rooms.rooms).toEqual([{ code, names: [], nClosesAt: N0 + 1000 + N_PLAYGROUND_KEEP_MS }]);
    // Somebody who was never in there learns nothing.
    expect(((await raw({ action: "rooms", ...D, kind: "playground", codes: [code] }, N0 + 2000)) as PgRooms).rooms).toEqual([]);
    // Other new rooms do not delete it before its time.
    await send({ action: "create", ...D, name: "Dan", kind: "playground", event: null }, N0 + N_PLAYGROUND_KEEP_MS);
    const s = await send({ action: "join", ...A, code, name: "Anna" }, N0 + N_PLAYGROUND_KEEP_MS);
    expect(texts(s)).toContain("Anna see you");
    await raw({ action: "leave", ...A, code }, N0 + N_PLAYGROUND_KEEP_MS);
    const nOver = N0 + 2 * N_PLAYGROUND_KEEP_MS + 1;
    await rejects(send({ action: "join", ...B, code, name: "Ben" }, nOver), "room");
    await send({ action: "create", ...D, name: "Dan", kind: "playground", event: null }, nOver);
    expect(await db.select().from(schema.pgRooms).where(eq(schema.pgRooms.code, code))).toEqual([]);
    expect(await db.select().from(schema.pgFeed).where(eq(schema.pgFeed.room, code))).toEqual([]);
  });

  it("a locked phone is back with its next poll; who was removed is not", async () => {
    const code = await playground(0);
    const nLater = N_INACTIVE_MS + 5000;
    let s = await send({ action: "poll", ...A, code }, nLater);
    expect(s.members.map((m) => m.name)).toEqual(["Anna"]);
    s = await send({ action: "poll", ...B, code }, nLater);
    expect(s.members.map((m) => m.name)).toEqual(["Anna", "Ben"]);
    s = await send({ action: "leave", ...A, code, target: B.pid }, nLater);
    expect(texts(s).at(-1)).toBe("Anna removed Ben");
    expect((await send({ action: "poll", ...B, code }, nLater)).members.find((m) => m.name === "Ben")?.bActive).toBe(false);
    await rejects(send({ action: "say", ...B, code, id: newId(), text: "hey" }, nLater), "auth");
    // With the code everyone can come back.
    expect((await send({ action: "join", ...B, code, name: "Ben" }, nLater)).members.every((m) => m.bActive)).toBe(true);
    await rejects(send({ action: "poll", pid: A.pid, token: B.token, code }, nLater), "auth");
    await rejects(send({ action: "poll", ...D, code }, nLater), "auth");
  });

  it("a penalty or delete of any known solve is told, and takes its PB back", async () => {
    const code = await playground();
    const pbs = [{ kind: "single" as const, ms: 9000, before: 9500 }];
    const first = solve(A, code, 9000, { pbs });
    const second = solve(A, code, 10_000);
    if (first.action !== "solve" || second.action !== "solve") throw new Error("solves");
    await send(first);
    await send(second);
    let s = await send({ action: "penalty", ...A, code, id: first.id, pen: "plus2", pbs: [] });
    expect(s.members[0]?.log).toMatchObject([{ id: first.id, pen: "plus2", bPb: false }, { id: second.id, pen: "none" }]);
    expect(s.rounds.at(-1)).toMatchObject({ k: "gone", id: first.id });
    s = await send({ action: "unsolve", ...A, code, id: second.id });
    expect(s.members[0]).toMatchObject({ sScramble: null, log: [{ id: first.id }] });
    // Somebody else's solve is not touched.
    s = await send({ action: "unsolve", ...B, code, id: first.id });
    expect(s.members[0]?.log).toHaveLength(1);
  });

  it("keeps the newest feed entries only", async () => {
    const code = await playground();
    await db.update(schema.pgRooms).set({ feedN: 1000 }).where(eq(schema.pgRooms.code, code));
    await send({ action: "say", ...A, code, id: newId(), text: "new" });
    const aRows = await db.select().from(schema.pgFeed).where(eq(schema.pgFeed.room, code));
    expect(aRows.map((r) => r.n)).toEqual([1001]);
    expect(N_FEED_KEEP).toBeLessThan(1000);
  });

  it("codes cannot be tried out without end", async () => {
    for (let i = 0; i < N_ROOM_JOIN_IP_MAX; i++) if (!(await takeRoomLimits(db, "pg", "ip-guess", `pid${i}`, 200, "join", i * 9000))) throw new Error(`refused at ${i}`);
    expect(await takeRoomLimits(db, "pg", "ip-guess", "x", 200, "join", 55 * 60_000)).toBe(false);
    expect(await takeRoomLimits(db, "pg", "ip-guess", "x", 200, "poll", 55 * 60_000)).toBe(true);
    expect(await takeRoomLimits(db, "pg", "ip-guess", "x", 200, "join", N_HOUR_MS)).toBe(true);
  }, 30_000);
});

describe("Races in the Playground", () => {
  const race = (code: string, n: 0 | 1 | 3 | 5, asked: string[]): PgRequest => ({ action: "race", ...A, code, event: "333", fair: "month", base: base(10_000), n, asked });
  const inRound = (g: PgState["game"], next?: string) => ({ game: { nId: g?.nId ?? 0, nRound: g?.nRound ?? 0, next } });

  /** Anna against Ben (20 s), accepted and started, with a scramble. */
  async function duel(n: 0 | 1 | 3 | 5) {
    const code = await playground();
    const { game } = await send(race(code, n, [B.pid]));
    const nId = game?.nId ?? 0;
    await send({ action: "answer", ...B, code, nId, bYes: true, base: base(20_000) });
    let s = await send({ action: "poll", ...A, code }, 1000 + 1500);
    expect(s.game).toMatchObject({ st: "solve", nRound: 1 });
    s = await send({ action: "scramble", ...A, code, nId, nRound: 1, scramble: "F U" }, 2600);
    return { code, nId, s };
  }

  it("a challenge: accepted, fair against the own mean, the other's time is secret until the own is in", async () => {
    const { code, s: s0 } = await duel(1);
    let s = await send(solve(B, code, 19_000, { scramble: "F U", ...inRound(s0.game) }), 3000);
    expect(s.game?.aDone).toEqual([B.pid]);
    expect((await send({ action: "poll", ...A, code }, 3000)).game?.cur.res).toEqual({});
    s = await send(solve(A, code, 9800, { scramble: "F U", ...inRound(s0.game) }), 4000);
    expect(s.game).toMatchObject({ st: "result", nUntil: 4000 + N_RESULT_MS });
    expect(Object.keys(s.game?.cur.res ?? {})).toHaveLength(2);
    // A solve of a race is a normal solve too.
    expect(s.members[0]?.log).toHaveLength(1);
    s = await send({ action: "poll", ...A, code }, 4000 + N_RESULT_MS);
    // Ben: 5 % under his mean, Anna 2 %.
    expect(s.game?.st).toBe("end");
    expect(texts(s).at(-1)).toBe("Ben won the race in 3x3, 2 people");
    s = await send({ action: "again", ...B, code, nId: s.game?.nId ?? 0, base: base(20_000) }, 11_000);
    expect(s.game).toMatchObject({ st: "join", by: B.pid, aAsked: [A.pid] });
  });

  it("a penalty in the result changes who gets the point", async () => {
    const { code, s: s0 } = await duel(3);
    const id = newId();
    await send(solve(B, code, 19_000, { id, scramble: "F U", ...inRound(s0.game) }), 3000);
    await send(solve(A, code, 9800, { scramble: "F U", ...inRound(s0.game, "D2 F") }), 4000);
    let s = await send({ action: "penalty", ...B, code, id, pen: "plus2", pbs: [] }, 9000);
    expect(s.game?.nUntil).toBe(12_000);
    s = await send({ action: "poll", ...A, code }, 12_000);
    // The next round opens with the scramble that came along.
    expect(s.game).toMatchObject({ st: "solve", nRound: 2, cur: { scramble: "D2 F" }, players: [{ nPoints: 1 }, { nPoints: 0 }] });
  });

  it("without a limit: past five points, stop, keep going, stop", async () => {
    const { code, nId, s: s0 } = await duel(0);
    let s = s0;
    let nNow = 3000;
    for (let i = 0; i < 7; i++) {
      await send(solve(A, code, 9000, { scramble: "x", ...inRound(s.game, `R${i % 2 ? "2" : ""} U`) }), nNow);
      await send(solve(B, code, 21_000, { scramble: "x", ...inRound(s.game) }), nNow + 100);
      nNow += N_RESULT_MS + 200;
      s = await send({ action: "poll", ...A, code }, nNow);
      expect(s.game?.st).toBe("solve");
    }
    expect(s.game?.players.map((p) => p.nPoints)).toEqual([7, 0]);
    // The open round does not count.
    await send(solve(B, code, 100, { scramble: "x", ...inRound(s.game) }), nNow);
    s = await send({ action: "stop", ...B, code, nId }, nNow);
    expect(s.game).toMatchObject({ st: "end", bStopped: true });
    expect(texts(s).at(-1)).toBe("Anna won the race in 3x3, 2 people");
    s = await send({ action: "more", ...A, code, nId }, nNow);
    expect(s.game).toMatchObject({ st: "solve", bStopped: false, players: [{ nPoints: 7 }, { nPoints: 0 }] });
    expect(s.rounds.at(-1)?.k).toBe("gone");
    s = await send({ action: "stop", ...A, code, nId }, nNow);
    expect(s.game?.st).toBe("end");
  });

  it("stopped before the first point, declined, called off, not answered", async () => {
    const { code, nId } = await duel(0);
    let s = await send({ action: "stop", ...A, code, nId }, 3000);
    expect(s.game).toBeNull();
    s = await send(race(code, 3, [B.pid]), 3000);
    s = await send({ action: "answer", ...B, code, nId: s.game?.nId ?? 0, bYes: false, base: null }, 3000);
    expect(s.game).toBeNull();
    expect(texts(s).at(-1)).toBe("Anna asked for a race, but it did not start");
    s = await send(race(code, 3, [B.pid, C.pid]), 3000);
    // Only one race at a time.
    const nOpen = s.game?.nId ?? 0;
    expect((await send({ action: "race", ...B, code, event: "333", fair: "real", base: null, n: 1, asked: [C.pid] }, 3000)).game?.nId).toBe(nOpen);
    expect((await send({ action: "quit", ...A, code, nId: nOpen }, 3000)).game).toBeNull();
    await send(race(code, 3, [B.pid]), 3000);
    expect((await send({ action: "poll", ...B, code }, 3000 + N_JOIN_MS)).game).toBeNull();
    // Nobody to ask, or no own number in a fair race.
    expect((await send(race(code, 3, [D.pid]), 40_000)).game).toBeNull();
    expect((await send({ action: "race", ...A, code, event: "333", fair: "month", base: null, n: 1, asked: [B.pid] }, 40_000)).game).toBeNull();
  });

  it("ignores what does not fit: a second answer, a late scramble, a stranger to the race, an old game", async () => {
    const { code, nId, s: s0 } = await duel(3);
    const same = async (request: PgRequest) => expect((await send(request, 3000)).game).toEqual({ ...s0.game });
    await same({ action: "answer", ...B, code, nId, bYes: false, base: null });
    await same({ action: "answer", ...C, code, nId, bYes: true, base: base(9000) });
    await same({ action: "start", ...A, code, nId });
    await same({ action: "scramble", ...B, code, nId, nRound: 1, scramble: "L" });
    await same({ action: "stop", ...A, code, nId });
    await same({ action: "more", ...A, code, nId });
    await same({ action: "again", ...A, code, nId, base: base(9000) });
    await same({ action: "quit", ...C, code, nId });
    await same({ action: "quit", ...A, code, nId: nId + 1 });
    await same({ action: "race", ...C, code, event: "333", fair: "real", base: null, n: 1, asked: [A.pid] });
    // Not in the race: a normal solve.
    await same(solve(C, code, 5000, { scramble: "F U", ...inRound(s0.game) }));
    // The result phase takes one scramble for the next round.
    await send(solve(A, code, 9800, { scramble: "F U", ...inRound(s0.game) }), 3000);
    await send(solve(B, code, 19_000, { scramble: "F U", ...inRound(s0.game) }), 3000);
    for (const scramble of ["F U", "R3", "L3"]) await send({ action: "scramble", ...A, code, nId, nRound: 2, scramble }, 3100);
    expect((await send({ action: "poll", ...A, code }, 3000 + N_RESULT_MS)).game?.cur.scramble).toBe("R3");
  });

  it("three people: who quits while it is asked or while it runs, the others go on", async () => {
    const code = await playground();
    let s = await send(race(code, 0, [B.pid, C.pid]));
    const nId = s.game?.nId ?? 0;
    await send({ action: "answer", ...B, code, nId, bYes: true, base: base(20_000) });
    s = await send({ action: "quit", ...B, code, nId });
    expect(s.game).toMatchObject({ aNo: [B.pid], players: [{ name: "Anna" }] });
    // Changed the mind again.
    await send({ action: "answer", ...B, code, nId, bYes: true, base: base(20_000) });
    await send({ action: "answer", ...C, code, nId, bYes: true, base: base(30_000) });
    s = await send({ action: "start", ...A, code, nId });
    await send({ action: "scramble", ...A, code, nId, nRound: 1, scramble: "F" });
    // With three only who asked may stop.
    expect((await send({ action: "stop", ...B, code, nId })).game?.st).toBe("solve");
    await send(solve(B, code, 19_000, { scramble: "F", ...inRound(s.game) }), 2000);
    await send(solve(C, code, 29_900, { scramble: "F", ...inRound(s.game) }), 2000);
    s = await send({ action: "quit", ...A, code, nId }, 2100);
    expect(s.game).toMatchObject({ st: "result", players: [{ bLeft: true, nOut: 1 }, { bLeft: false }, { bLeft: false }] });
    // Two are left: now either of them.
    s = await send({ action: "stop", ...C, code, nId }, 2200);
    expect(s.game).toMatchObject({ st: "end", bStopped: true });
    expect(texts(s).at(-1)).toBe("Ben won the race in 3x3, 3 people");
    // Whoever left cannot go on with it.
    expect((await send({ action: "more", ...A, code, nId }, 2300)).game?.st).toBe("end");
    s = await send({ action: "more", ...B, code, nId }, 2300);
    expect(s.game).toMatchObject({ st: "solve", nRound: 2, players: [{ nPoints: 0 }, { nPoints: 1 }, { nPoints: 0 }] });
    // Everybody else goes in the middle of a round.
    await send({ action: "leave", ...C, code }, 2400);
    s = await send({ action: "poll", ...B, code }, 2500);
    expect(s.game?.st).toBe("end");
    // A finished race is put away after a while.
    let nNow = 2500;
    while (nNow < 2500 + 11 * 60_000) s = await send({ action: "poll", ...B, code }, (nNow += 60_000));
    expect(s.game).toBeNull();
  });

  it("the best follows the device, a penalty can also make a PB", async () => {
    const code = await playground();
    let s = await send({ action: "event", ...A, code, event: "333", best: 9000 });
    expect(s.members[0]?.best).toBe(9000);
    const id = newId();
    await send(solve(A, code, 8000, { id, pen: "plus2" }));
    s = await send({ action: "penalty", ...A, code, id, pen: "none", pbs: [{ kind: "single", ms: 8000, before: 9000 }] });
    expect(s.members[0]).toMatchObject({ best: 8000, log: [{ pen: "none", bPb: true }] });
    expect(s.rounds.at(-1)).toMatchObject({ k: "pb", id });
    // Not the newest solve, or nothing new.
    expect((await send({ action: "penalty", ...A, code, id, pen: "none", pbs: [] })).nVersion).toBe(s.nVersion);
    s = await send({ action: "event", ...A, code, event: null, best: null });
    expect(texts(s).at(-1)).toBe("Anna took a break from solving");
  });

  it("the last one missing gets a DNF after a while, but never while the timer runs; who leaves is out", async () => {
    const { code, s: s0 } = await duel(3);
    await send(solve(B, code, 19_000, { scramble: "F U", ...inRound(s0.game) }), 3000);
    await send({ action: "live", ...A, code, bOn: true }, 60_000);
    const beat = (nNow: number) => send({ action: "poll", ...B, code }, nNow);
    await beat(60_000);
    // 60 s or four times the own number.
    let s = await beat(3000 + 80_000 + 1);
    expect(s.game?.st).toBe("solve");
    await send({ action: "live", ...A, code, bOn: false }, 84_000);
    s = await beat(84_100);
    expect(s.game).toMatchObject({ st: "result", cur: { res: { [A.pid]: { pen: "dnf" } } } });
    s = await send({ action: "leave", ...A, code }, 85_000);
    expect((await beat(100_000)).game).toMatchObject({ st: "end" });
    expect(texts(await send({ action: "poll", ...B, code }, 100_000)).at(-1)).toBe("Ben won the race in 3x3, 2 people");
  });
});

describe("Battle royale", () => {
  it("own rooms: three people, the host starts, hearts, the last one wins; the room goes with them", async () => {
    const options = { event: "333" as const, fair: "real" as const, base: null, n: 1 as const };
    let s = await send({ action: "create", ...A, name: "Anna", kind: "royale", event: "333", royale: options });
    const { code } = s;
    const nId = s.game?.nId ?? 0;
    expect(s).toMatchObject({ kind: "royale", game: { type: "royale", st: "join", nUntil: null } });
    for (const [p, name] of [[B, "Ben"], [C, "Cleo"]] as const) {
      await send({ action: "start", ...A, code, nId });
      expect((await send({ action: "join", ...p, code, name })).game?.st).toBe("join");
      await send({ action: "answer", ...p, code, nId, bYes: true, base: null });
    }
    // Not anybody: the host.
    expect((await send({ action: "start", ...B, code, nId })).game?.st).toBe("join");
    s = await send({ action: "start", ...A, code, nId });
    expect(s.game).toMatchObject({ st: "solve", players: [{ nHearts: 1 }, { nHearts: 1 }, { nHearts: 1 }] });
    // Who comes later watches.
    expect((await send({ action: "join", ...D, code, name: "Dan" })).game?.players).toHaveLength(3);
    await send({ action: "scramble", ...B, code, nId, nRound: 1, scramble: "F" });
    const play = async (p: P, ms: number, nRound: number, nNow: number) => send(solve(p, code, ms, { scramble: "F", game: { nId, nRound, next: "B2 L" } }), nNow);
    await play(A, 9000, 1, 2000);
    await play(B, 9500, 1, 2000);
    s = await play(C, 9100, 1, 2000);
    s = await send({ action: "poll", ...A, code }, 2000 + N_RESULT_MS);
    expect(s.game).toMatchObject({ st: "solve", nRound: 2, cur: { scramble: "B2 L" } });
    expect(s.game?.players.map((p) => p.nOut)).toEqual([0, 1, 0]);
    // Ben is out: his time does not count, but he sees the others'.
    s = await play(B, 1000, 2, 9000);
    expect(s.game?.aDone).toEqual([]);
    s = await play(A, 9000, 2, 9000);
    expect(Object.keys((await send({ action: "poll", ...B, code }, 9000)).game?.cur.res ?? {})).toEqual([A.pid]);
    await play(C, 8000, 2, 9000);
    s = await send({ action: "poll", ...A, code }, 9000 + N_RESULT_MS);
    expect(s.game?.st).toBe("end");
    expect(texts(s).at(-1)).toBe("Cleo won the Battle royale in 3x3, 3 people");
    // No messages here, and the same room for the next game.
    expect(texts(await send({ action: "say", ...A, code, id: newId(), text: "gg" }, 16_000)).at(-1)).not.toContain("gg");
    s = await send({ action: "again", ...B, code, nId, base: null }, 16_000);
    expect(s.game).toMatchObject({ nId: nId + 1, st: "join", by: B.pid, players: [{ name: "Ben" }] });
    await send({ action: "answer", ...C, code, nId: nId + 1, bYes: true, base: null }, 16_000);
    // The host leaves: the next one takes over.
    await send({ action: "leave", ...B, code }, 16_000);
    expect((await send({ action: "poll", ...C, code }, 16_000)).game?.by).toBe(C.pid);
    for (const p of [A, C, D]) await raw({ action: "leave", ...p, code }, 17_000);
    await rejects(send({ action: "poll", ...A, code }, 17_000), "room");
  });

  it("an abandoned royale room is deleted like the other rooms, and options are checked", async () => {
    const options = { event: "333" as const, fair: "month" as const, base: base(9000), n: 3 as const };
    const { code } = await send({ action: "create", ...A, name: "Anna", kind: "royale", event: "333", royale: options }, 0);
    await send({ action: "create", ...B, name: "Ben", kind: "playground", event: null }, N_ROOM_IDLE_MS + 1);
    await rejects(send({ action: "poll", ...A, code }, N_ROOM_IDLE_MS + 1), "room");
    await rejects(send({ action: "create", ...A, name: "Anna", kind: "royale", event: "333", royale: { ...options, base: null } }), "invalid");
    await rejects(send({ action: "create", ...A, name: "Anna", kind: "royale", event: "333" }), "invalid");
    expect(pgRequestSchema.safeParse({ action: "create", ...A, name: "A", kind: "playground", event: "333fm" }).success).toBe(false);
    expect(pgRequestSchema.safeParse({ action: "say", ...A, code, id: newId(), text: " \n " }).success).toBe(false);
  });
});
