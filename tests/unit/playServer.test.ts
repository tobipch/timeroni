import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { pgRequestSchema, type PgRequest, type PgState } from "@/lib/play/protocol";
import * as schema from "@/lib/server/db/schema";
import { handlePlay, N_FEED_KEEP } from "@/lib/server/play";
import { N_JOIN_MS, N_LAST_RESULT_MS, N_RESULT_MS } from "@/lib/server/playGame";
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

type Points = 0 | 1 | 3 | 5;
const options = (n: Points, fair: "month" | "real" = "month") => ({ event: "333" as const, fair, base: fair === "real" ? null : base(10_000), n });

/** Anna's room for a race; Ben and Cleo are in the room, but not yet in the race. */
async function room(nNow = 1000, n: Points = 3): Promise<string> {
  const { code } = await send({ action: "create", ...A, name: "Anna", kind: "race", game: options(n) }, nNow);
  await send({ action: "join", ...B, code, name: "Ben" }, nNow);
  await send({ action: "join", ...C, code, name: "Cleo" }, nNow);
  return code;
}

describe("A room for a race", () => {
  it("shows who is there, a running timer, and only what is new", async () => {
    const code = await room();
    await send({ action: "live", ...B, code, bOn: true }, 2000);
    let s = await send({ action: "poll", ...A, code }, 2500);
    expect(s.members.map((m) => [m.name, m.event])).toEqual([["Anna", "333"], ["Ben", "333"], ["Cleo", "333"]]);
    expect(s.game).toMatchObject({ type: "race", st: "join", n: 3, nUntil: null, players: [{ name: "Anna" }] });
    expect(s.members[1]?.nStartedAt).toBe(2000);
    s = await send(solve(B, code, 9870), 3000);
    expect(s.members[1]).toMatchObject({ nStartedAt: null, sScramble: "R U", log: [{ ms: 9870, pen: "none" }] });
    expect(await raw({ action: "poll", ...B, code, nVersion: s.nVersion, nSinceRound: 99 }, 3100)).toEqual({ bUnchanged: true, nVersion: s.nVersion });
    expect(texts(s)).toEqual(["Ben joined", "Cleo joined"]);
  });

  it("a PB and reactions reach everybody; a later penalty takes the PB back", async () => {
    const code = await room();
    const id = newId();
    const pbs = [{ kind: "single" as const, ms: 8000, before: 8500 }];
    const request = solve(A, code, 8000, { id, pbs });
    await send(request);
    // The same request again (lost answer) changes nothing.
    await send(request);
    await send({ action: "react", ...B, code, id, word: "Wow" });
    // From before messages were taken out: nobody gets it any more.
    await db.insert(schema.pgFeed).values({ room: code, n: 500, data: { k: "msg", pid: B.pid, name: "Ben", id: newId(), text: "hi" } });
    let s = await send({ action: "poll", ...C, code });
    expect(s.rounds.slice(2)).toMatchObject([{ k: "pb", name: "Anna", id, pbs }, { k: "re", name: "Ben", id, word: "Wow" }]);
    expect(s.rounds).toHaveLength(4);
    expect(s.members[0]?.log).toHaveLength(1);
    s = await send({ action: "penalty", ...A, code, id, pen: "dnf", pbs: [] });
    expect(s.rounds.at(-1)).toMatchObject({ k: "gone", id });
    expect(s.members[0]?.log[0]).toMatchObject({ pen: "dnf", bPb: false });
  });

  it("goes with the last person", async () => {
    const code = await room();
    for (const p of [A, B]) await raw({ action: "leave", ...p, code }, 2000);
    expect((await send({ action: "poll", ...A, code }, 2100)).members.find((m) => m.pid === A.pid)?.bActive).toBe(false);
    await raw({ action: "leave", ...C, code }, 2200);
    await rejects(send({ action: "join", ...B, code, name: "Ben" }, 2300), "room");
    expect(await db.select().from(schema.pgFeed).where(eq(schema.pgFeed.room, code))).toEqual([]);
  });

  it("a locked phone is back with its next poll; who was removed is not", async () => {
    const code = await room(0);
    const nLater = N_INACTIVE_MS + 5000;
    let s = await send({ action: "poll", ...A, code }, nLater);
    expect(s.members.map((m) => m.name)).toEqual(["Anna"]);
    s = await send({ action: "poll", ...B, code }, nLater);
    expect(s.members.map((m) => m.name)).toEqual(["Anna", "Ben"]);
    s = await send({ action: "leave", ...A, code, target: B.pid }, nLater);
    expect(texts(s).at(-1)).toBe("Anna removed Ben");
    expect((await send({ action: "poll", ...B, code }, nLater)).members.find((m) => m.name === "Ben")?.bActive).toBe(false);
    await rejects(send({ action: "react", ...B, code, id: newId(), word: "Wow" }, nLater), "auth");
    // With the code everyone can come back.
    expect((await send({ action: "join", ...B, code, name: "Ben" }, nLater)).members.every((m) => m.bActive)).toBe(true);
    await rejects(send({ action: "poll", pid: A.pid, token: B.token, code }, nLater), "auth");
    await rejects(send({ action: "poll", ...D, code }, nLater), "auth");
  });

  it("a penalty of any known solve is told, and takes its PB back", async () => {
    const code = await room();
    const [id, second] = [newId(), newId()];
    await send(solve(A, code, 9000, { id, pbs: [{ kind: "single", ms: 9000, before: 9500 }] }));
    await send(solve(A, code, 10_000, { id: second }));
    const s = await send({ action: "penalty", ...A, code, id, pen: "plus2", pbs: [] });
    expect(s.members[0]?.log).toMatchObject([{ id, pen: "plus2", bPb: false }, { id: second, pen: "none" }]);
    expect(s.rounds.at(-1)).toMatchObject({ k: "gone", id });
  });

  it("keeps the newest feed entries only", async () => {
    const code = await room();
    await db.update(schema.pgRooms).set({ feedN: 1000 }).where(eq(schema.pgRooms.code, code));
    await send({ action: "react", ...A, code, id: newId(), word: "Wow" });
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

describe("Races", () => {
  const inRound = (g: PgState["game"], next?: string) => ({ game: { nId: g?.nId ?? 0, nRound: g?.nRound ?? 0, next } });

  /** Anna against Ben (20 s), accepted and started, with a scramble. */
  async function duel(n: Points) {
    const code = await room(1000, n);
    const nId = 1;
    // Alone it does not start.
    expect((await send({ action: "start", ...A, code, nId })).game?.st).toBe("join");
    await send({ action: "answer", ...B, code, nId, bYes: true, base: base(20_000) });
    let s = await send({ action: "start", ...A, code, nId }, 2500);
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
    expect(s.game).toMatchObject({ st: "result", nUntil: 4000 + N_LAST_RESULT_MS });
    expect(Object.keys(s.game?.cur.res ?? {})).toHaveLength(2);
    // A solve of a race is a normal solve too.
    expect(s.members[0]?.log).toHaveLength(1);
    s = await send({ action: "poll", ...A, code }, 4000 + N_LAST_RESULT_MS);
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
    // The finished round stays in the results, with the penalty.
    expect(s.game?.aRounds).toEqual([{ nRound: 1, res: { [A.pid]: { ms: 9800, pen: "none" }, [B.pid]: { ms: 19_000, pen: "plus2" } }, aHit: [A.pid] }]);
  });

  it("the last solve: a penalty in time turns the race, later it does not; who leaves keeps the result", async () => {
    const { code, nId, s: s0 } = await duel(1);
    const id = newId();
    await send(solve(A, code, 9000, { id, scramble: "F U", ...inRound(s0.game, "D2 F") }), 3000);
    await send(solve(B, code, 19_900, { scramble: "F U", ...inRound(s0.game) }), 4000);
    // Anna has won, but it was a +2: Ben is ahead, with the time to look at his own solve.
    let s = await send({ action: "penalty", ...A, code, id, pen: "plus2", pbs: [] }, 13_000);
    expect(s.game).toMatchObject({ st: "result", nUntil: 16_000 });
    s = await send({ action: "poll", ...B, code }, 16_000);
    expect(texts(s).at(-1)).toBe("Ben won the race in 3x3, 2 people");
    s = await send({ action: "penalty", ...A, code, id, pen: "none", pbs: [] }, 16_100);
    expect(s.game?.cur.res[A.pid]?.pen).toBe("plus2");

    // Both DNF: no point, the race goes on.
    const d = await duel(1);
    const [a, b] = [newId(), newId()];
    await send(solve(A, d.code, 9000, { id: a, scramble: "F U", ...inRound(d.s.game, "D2 F") }), 3000);
    await send(solve(B, d.code, 19_900, { id: b, scramble: "F U", ...inRound(d.s.game) }), 4000);
    await send({ action: "penalty", ...A, code: d.code, id: a, pen: "dnf", pbs: [] }, 5000);
    await send({ action: "penalty", ...B, code: d.code, id: b, pen: "dnf", pbs: [] }, 6000);
    expect((await send({ action: "poll", ...A, code: d.code }, 14_000)).game).toMatchObject({ st: "solve", nRound: 2 });

    // The winner leaves before the time is up.
    const e = await duel(1);
    await send(solve(A, e.code, 9000, { scramble: "F U", ...inRound(e.s.game) }), 3000);
    await send(solve(B, e.code, 19_900, { scramble: "F U", ...inRound(e.s.game) }), 4000);
    await send({ action: "quit", ...A, code: e.code, nId }, 5000);
    await send({ action: "leave", ...A, code: e.code }, 5000);
    s = await send({ action: "poll", ...B, code: e.code }, 5100);
    expect(s.game?.st).toBe("end");
    expect(texts(s)).toContain("Anna won the race in 3x3, 2 people");
  });

  it("without a limit, stopped right after a round: its penalties can still change", async () => {
    const { code, nId, s: s0 } = await duel(0);
    const id = newId();
    await send(solve(A, code, 9000, { id, scramble: "F U", ...inRound(s0.game) }), 3000);
    await send(solve(B, code, 19_900, { scramble: "F U", ...inRound(s0.game) }), 4000);
    let s = await send({ action: "stop", ...B, code, nId }, 5000);
    expect(s.game).toMatchObject({ st: "result", bStopped: true, nUntil: 5000 + N_LAST_RESULT_MS });
    // A second tap does not make it longer.
    expect((await send({ action: "stop", ...A, code, nId }, 7000)).game?.nUntil).toBe(5000 + N_LAST_RESULT_MS);
    await send({ action: "penalty", ...A, code, id, pen: "dnf", pbs: [] }, 8000);
    s = await send({ action: "poll", ...A, code }, 5000 + N_LAST_RESULT_MS);
    expect(s.game?.st).toBe("end");
    expect(texts(s).at(-1)).toBe("Ben won the race in 3x3, 2 people");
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
    expect(s.game?.aRounds.map((r) => r.nRound)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(texts(s).at(-1)).toBe("Anna won the race in 3x3, 2 people");
    s = await send({ action: "more", ...A, code, nId }, nNow);
    expect(s.game).toMatchObject({ st: "solve", bStopped: false, players: [{ nPoints: 7 }, { nPoints: 0 }] });
    expect(s.rounds.at(-1)?.k).toBe("gone");
    s = await send({ action: "stop", ...A, code, nId }, nNow);
    expect(s.game?.st).toBe("end");
  });

  it("stopped before the first point; the next one is asked with a countdown: declined, called off, not answered", async () => {
    const { code, nId } = await duel(0);
    expect((await send({ action: "stop", ...A, code, nId }, 3000)).game).toBeNull();

    /** A finished race of two, and Anna asks for another one. */
    async function again() {
      const { code, nId, s: s0 } = await duel(1);
      await send(solve(A, code, 9800, { scramble: "F U", ...inRound(s0.game) }), 3000);
      await send(solve(B, code, 21_000, { scramble: "F U", ...inRound(s0.game) }), 3000);
      await send({ action: "poll", ...A, code }, 3000 + N_LAST_RESULT_MS);
      // In a fair race not without an own number.
      expect((await send({ action: "again", ...A, code, nId, base: null }, 9500)).game?.st).toBe("end");
      const s = await send({ action: "again", ...A, code, nId, base: base(10_000) }, 10_000);
      expect(s.game).toMatchObject({ nId: nId + 1, st: "join", aAsked: [B.pid], nUntil: 10_000 + N_JOIN_MS });
      return { code, nId: nId + 1 };
    }
    const first = await again();
    let s = await send({ action: "answer", ...B, ...first, bYes: false, base: null }, 10_000);
    expect(s.game).toBeNull();
    expect(texts(s).at(-1)).toBe("Anna asked for a race, but it did not start");
    const second = await again();
    s = await send({ action: "quit", ...A, ...second }, 10_000);
    expect(s.game).toBeNull();
    expect(texts(s).at(-1)).toBe("Anna called the race off");
    const third = await again();
    // Cleo was not in the race before.
    expect((await send({ action: "answer", ...C, ...third, bYes: true, base: base(9000) }, 10_000)).game?.players).toHaveLength(1);
    expect((await send({ action: "poll", ...B, code: third.code }, 10_000 + N_JOIN_MS)).game).toBeNull();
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
    // Not in the race: a normal solve.
    await same(solve(C, code, 5000, { scramble: "F U", ...inRound(s0.game) }));
    // The result phase takes one scramble for the next round.
    await send(solve(A, code, 9800, { scramble: "F U", ...inRound(s0.game) }), 3000);
    await send(solve(B, code, 19_000, { scramble: "F U", ...inRound(s0.game) }), 3000);
    for (const scramble of ["F U", "R3", "L3"]) await send({ action: "scramble", ...A, code, nId, nRound: 2, scramble }, 3100);
    expect((await send({ action: "poll", ...A, code }, 3000 + N_RESULT_MS)).game?.cur.scramble).toBe("R3");
  });

  it("three people: who quits while it is asked or while it runs, the others go on", async () => {
    const code = await room(1000, 0);
    const nId = 1;
    await send({ action: "answer", ...B, code, nId, bYes: true, base: base(20_000) });
    let s = await send({ action: "quit", ...B, code, nId });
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
    await send({ action: "stop", ...C, code, nId }, 2200);
    s = await send({ action: "poll", ...C, code }, 2200 + N_LAST_RESULT_MS);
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

  it("a penalty taken back can also make a PB", async () => {
    const code = await room();
    const id = newId();
    await send(solve(A, code, 8000, { id, pen: "plus2" }));
    const s = await send({ action: "penalty", ...A, code, id, pen: "none", pbs: [{ kind: "single", ms: 8000, before: 9000 }] });
    expect(s.members[0]).toMatchObject({ best: 8000, log: [{ pen: "none", bPb: true }] });
    expect(s.rounds.at(-1)).toMatchObject({ k: "pb", id });
    // Not the newest solve, or nothing new.
    expect((await send({ action: "penalty", ...A, code, id, pen: "none", pbs: [] })).nVersion).toBe(s.nVersion);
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
    const royale = { event: "333" as const, fair: "real" as const, base: null, n: 1 as const };
    let s = await send({ action: "create", ...A, name: "Anna", kind: "royale", game: royale });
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
    s = await send({ action: "poll", ...A, code }, 9000 + N_LAST_RESULT_MS);
    expect(s.game?.st).toBe("end");
    expect(texts(s).at(-1)).toBe("Cleo won the Battle royale in 3x3, 3 people");
    // The same room for the next game.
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
    const royale = { event: "333" as const, fair: "month" as const, base: base(9000), n: 3 as const };
    const { code } = await send({ action: "create", ...A, name: "Anna", kind: "royale", game: royale }, 0);
    await send({ action: "create", ...B, name: "Ben", kind: "race", game: options(0, "real") }, N_ROOM_IDLE_MS + 1);
    await rejects(send({ action: "poll", ...A, code }, N_ROOM_IDLE_MS + 1), "room");
    await rejects(send({ action: "create", ...A, name: "Anna", kind: "royale", game: { ...royale, base: null } }), "invalid");
    await rejects(send({ action: "create", ...A, name: "Anna", kind: "royale", game: { ...royale, n: 5 } }), "invalid");
    await rejects(send({ action: "create", ...A, name: "Anna", kind: "race", game: { ...royale, n: 2 } }), "invalid");
    expect(pgRequestSchema.safeParse({ action: "create", ...A, name: "A", kind: "race", game: { ...royale, event: "333fm" } }).success).toBe(false);
    expect(pgRequestSchema.safeParse({ action: "say", ...A, code, id: newId(), text: "hi" }).success).toBe(false);
  });
});
