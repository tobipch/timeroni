import { describe, expect, it } from "vitest";
import type { Solve } from "@/lib/db/schema";
import { canStop, deviation, missing, newPlayer, newRound, ordered, pastRounds, standing, type Game, type GameType, type Result } from "@/lib/play/game";
import { baseFor, eventHistory, pbClaims, withSolve } from "@/lib/play/history";
import { foldFeed } from "@/lib/play/feed";
import { formatDeviation, goalText, listNames, pbText } from "@/lib/play/texts";
import type { FeedEntry } from "@/lib/play/protocol";

const DNF = Number.POSITIVE_INFINITY;
const res = (ms: number, pen: Result["pen"] = "none"): Result => ({ id: "solve-id", ms, pen });

function game(type: GameType, n: number, mResults: Record<string, Result>, patch: Partial<Game> = {}): Game {
  const aPids = Object.keys(mResults);
  return {
    nId: 1, type, by: "a", event: "333", n, fair: "real", st: "result", aAsked: [], aNo: [],
    players: aPids.map((s) => newPlayer({ type, n }, s, s.toUpperCase(), { ms: 10_000, src: "month" })),
    nRound: 1, cur: { ...newRound("R U"), res: mResults, bDone: true }, aRounds: [], sNext: null, nUntil: null, bLast: false, bStopped: false, ...patch,
  };
}
const hearts = (g: Game) => standing(g).players.map((p) => p.nHearts);
const points = (g: Game) => standing(g).players.map((p) => p.nPoints);

describe("games of the Playground and the Battle royale", () => {
  it("royale: the slowest loses a heart, a DNF is the slowest, all level loses nothing", () => {
    expect(hearts(game("royale", 3, { a: res(9000), b: res(9500), c: res(9100) }))).toEqual([3, 2, 3]);
    expect(standing(game("royale", 3, { a: res(9000), b: res(1, "dnf"), c: res(99_000) })).aHit).toEqual(["b"]);
    expect(hearts(game("royale", 3, { a: res(9000), b: res(7000, "plus2"), c: res(8000) }))).toEqual([2, 2, 3]);
    expect(hearts(game("royale", 3, { a: res(1, "dnf"), b: res(1, "dnf"), c: res(1, "dnf") }))).toEqual([3, 3, 3]);
  });

  it("royale: out without hearts, the last one wins", () => {
    const g = game("royale", 1, { a: res(9000), b: res(9500), c: res(9100) });
    expect(standing(g)).toMatchObject({ bOver: false, aHit: ["b"] });
    expect(ordered(g, standing(g)).map((p) => p.pid)).toEqual(["a", "c", "b"]);
    const last = game("royale", 1, { a: res(9000), b: res(8000) }, { nRound: 2 });
    expect(standing(last)).toMatchObject({ bOver: true, winner: "b" });
    // Before the round is done nothing counts.
    expect(standing({ ...last, cur: { ...last.cur, bDone: false } }).bOver).toBe(false);
  });

  it("a time counts against the own number, so a slower cuber can win", () => {
    const g = game("race", 1, { a: res(9500), b: res(28_000) }, { fair: "month" });
    (g.players[1] as Game["players"][number]).base = { ms: 30_000, src: "month" };
    expect(standing(g).winner).toBe("b");
    expect(deviation(g.players[1] as Game["players"][number], res(28_500))).toBeCloseTo(-0.05);
    expect(deviation(g.players[0] as Game["players"][number], res(1, "dnf"))).toBeNull();
    expect(standing({ ...g, fair: "real" }).winner).toBe("a");
  });

  it("race: the points decide, level at the last point goes on, all DNF gives no point", () => {
    const g = game("race", 3, { a: res(9000), b: res(9500) });
    expect(points(g)).toEqual([1, 0]);
    expect(standing(g).bOver).toBe(false);
    const level = game("race", 1, { a: res(9000), b: res(9000) });
    expect(points(level)).toEqual([1, 1]);
    expect(standing(level).bOver).toBe(false);
    expect(points(game("race", 1, { a: res(1, "dnf"), b: res(1, "dnf") }))).toEqual([0, 0]);
  });

  it("race without a limit: goes on past five points until it is stopped, level points are a draw", () => {
    const g = game("race", 0, { a: res(9000), b: res(9500) });
    (g.players[0] as Game["players"][number]).nPoints = 8;
    expect(standing(g)).toMatchObject({ bOver: false, winner: null });
    expect(canStop(g, "b")).toBe(true);
    expect(standing({ ...g, bStopped: true })).toMatchObject({ bOver: true, winner: "a" });
    (g.players[1] as Game["players"][number]).nPoints = 9;
    expect(standing({ ...g, bStopped: true })).toMatchObject({ bOver: true, winner: null });
    const three = game("race", 0, { a: res(1), b: res(2), c: res(3) });
    expect([canStop(three, "a"), canStop(three, "b"), canStop({ ...three, n: 5 }, "a")]).toEqual([true, false, false]);
  });

  it("keeps every round that counts; the open one only once it is done", () => {
    const aRounds = [{ nRound: 1, res: { a: { ms: 9000, pen: "none" as const } }, aHit: ["a"] }];
    const g = game("race", 3, { a: res(9500), b: res(9000, "plus2") }, { nRound: 2, aRounds });
    expect(pastRounds(g)).toEqual([...aRounds, { nRound: 2, res: { a: { ms: 9500, pen: "none" }, b: { ms: 9000, pen: "plus2" } }, aHit: ["a"] }]);
    expect(pastRounds({ ...g, cur: { ...g.cur, bDone: false } })).toEqual(aRounds);
  });

  it("the list: points first while a race runs, the round's order in the result, places at the end", () => {
    const g = game("race", 5, { a: res(9000), b: res(8000), c: res(1, "dnf") });
    (g.players[2] as Game["players"][number]).nPoints = 3;
    const order = (x: Game) => ordered(x, standing(x)).map((p) => p.pid).join("");
    expect(order(g)).toBe("bac");
    expect(order({ ...g, st: "solve", cur: newRound() })).toBe("cab");
    expect(order({ ...g, st: "end", bStopped: true })).toBe("cba");
    const out = game("royale", 2, { a: res(9000), b: res(8000), c: res(7000), d: res(6000) }, { nRound: 4, st: "solve", cur: newRound() });
    (out.players[0] as Game["players"][number]).nOut = 2;
    (out.players[1] as Game["players"][number]).nOut = 3;
    expect(order(out)).toBe("cdab");
    (out.players[2] as Game["players"][number]).bLeft = true;
    expect(order({ ...out, st: "end" })).toBe("dcba");
    // Only one is left: that is the end, too.
    expect(order({ ...out, st: "result" })).toBe("dcba");
    expect(order(game("royale", 2, { a: res(1, "dnf"), b: res(1, "dnf") }))).toBe("ab");
  });

  it("who left does not have to solve any more and does not win", () => {
    const g = game("race", 3, { a: res(9000), b: res(9500), c: res(9900) });
    (g.players[0] as Game["players"][number]).bLeft = true;
    // The finished round still counts.
    expect(standing(g)).toMatchObject({ aHit: ["a"], bOver: false });
    (g.players[2] as Game["players"][number]).bLeft = true;
    expect(standing(g)).toMatchObject({ bOver: true, winner: "b" });
    const open = { ...game("race", 3, { a: res(1), b: res(1) }), cur: newRound("R") };
    (open.players[0] as Game["players"][number]).nOut = 1;
    expect(missing(open).map((p) => p.pid)).toEqual(["b"]);
  });
});

const NOW = 1_800_000_000_000;
const N_DAY = 86_400_000;
let nId = 0;
const solve = (nMs: number, nDaysAgo = 1): Solve => ({ id: `s${nId++}`, sessionId: "x", timeMs: nMs, penalty: "none", scramble: "R", event: "333", createdAt: NOW - nDaysAgo * N_DAY + nId, updatedAt: NOW, deleted: false });

describe("history of an event", () => {
  it("bests over all sessions, averages only within one", () => {
    const h = eventHistory([[solve(10_000), solve(11_000), solve(12_000)], [solve(9000), solve(13_000), solve(12_000), solve(12_000), solve(12_000)]], NOW);
    expect(h.bests).toEqual({ single: 9000, ao5: 12_000, ao12: null });
    expect(h.nSolves).toBe(8);
  });

  it("the usual time is the mean of the last month, else of the newest solves, else unknown", () => {
    const old = [1, 2, 3, 4, 5, 6].map(() => solve(20_000, 100));
    expect(eventHistory([[...old, ...[1, 2, 3, 4, 5].map(() => solve(10_000))]], NOW).usual).toEqual({ ms: 10_000, src: "month" });
    expect(eventHistory([[...old, solve(10_000)]], NOW).usual).toEqual({ ms: 18_571, src: "recent" });
    expect(eventHistory([[solve(1), solve(2)]], NOW).usual).toBeNull();
  });

  it("official average, or the best ao5 of the month without one", () => {
    const h = eventHistory([[10, 11, 12, 13, 14].map((n) => solve(n * 1000))], NOW);
    expect(baseFor("official", h, 1234)).toEqual({ ms: 12_340, src: "official" });
    expect(baseFor("official", h, undefined)).toEqual({ ms: 12_000, src: "ao5" });
    expect(baseFor("month", h, 1234)).toEqual({ ms: 12_000, src: "month" });
  });

  it("a PB must beat an earlier value; the first ao5 and the first solves are none", () => {
    const bests = { single: 9000, ao5: 10_000, ao12: null };
    expect(pbClaims(bests, 20, [10_000, 10_000, 9900, 9900], 8900).map((p) => p.kind)).toEqual(["single", "ao5"]);
    expect(pbClaims(bests, 3, [], 8900)).toEqual([]);
    expect(pbClaims(bests, 20, [], 9000)).toEqual([]);
    expect(pbClaims(bests, 20, [9000, 9000, 9000, 9000], DNF)[0]).toEqual({ kind: "ao5", ms: 9000, before: 10_000 });
    expect(pbClaims(bests, 20, [], DNF)).toEqual([]);
  });

  it("the next solve is compared with the new best", () => {
    const h = withSolve(eventHistory([[10, 11, 12, 13, 14].map((n) => solve(n * 1000))], NOW), [], 9000);
    expect(h.bests.single).toBe(9000);
    expect(h.nSolves).toBe(6);
    expect(withSolve(h, [], DNF).bests.single).toBe(9000);
  });
});

describe("texts", () => {
  it("names rules, PBs, people and closing times", () => {
    expect([goalText({ type: "royale", n: 1 }), goalText({ type: "royale", n: 3 }), goalText({ type: "race", n: 0 }), goalText({ type: "race", n: 1 }), goalText({ type: "race", n: 5 })]).toEqual(["The slowest is out", "The slowest loses a heart", "No limit", "One solve", "First to 5"]);
    expect(pbText("333", [{ kind: "single", ms: 1, before: 2 }, { kind: "ao5", ms: 1, before: 2 }, { kind: "ao12", ms: 1, before: 2 }])).toBe("3x3 single, ao5 and ao12");
    expect(listNames(["Mia", "Tim"])).toBe("Mia and Tim");
    expect([formatDeviation(-0.0349), formatDeviation(0.05)]).toEqual(["\u22123.49%", "+5.00%"]);
  });
});

describe("feed", () => {
  const who = { pid: "p1", name: "Mia" };
  it("counts one flame per person, also from older words,, replaces a changed PB in place and drops one that was taken back", () => {
    const pb = (n: number, ms: number): FeedEntry => ({ k: "pb", n, ...who, id: "s1", event: "333", pbs: [{ kind: "single", ms, before: 9000 }] });
    const log: FeedEntry[] = [pb(1, 8000), { k: "win", n: 2, ...who, id: "w1", text: "won" }, { k: "re", n: 3, pid: "p2", name: "Tim", id: "s1", word: "Nice" }, { k: "re", n: 4, pid: "p2", name: "Tim", id: "s1", word: "Flame" }, { k: "re", n: 5, pid: "p3", name: "Lea", id: "older", word: "Wow" }];
    const items = foldFeed([...log, pb(6, 8500)]);
    expect(items.map((i) => i.n)).toEqual([1, 2]);
    expect(items[0]).toMatchObject({ pbs: [{ ms: 8500 }], aFlames: [{ pid: "p2", name: "Tim" }] });
    expect(foldFeed([...log, { k: "gone", n: 7, ...who, id: "s1" }]).map((i) => i.k)).toEqual(["win"]);
    expect(foldFeed([...log, { k: "re", n: 7, pid: "p2", name: "Tim", id: "s1", word: null }])[0]?.aFlames).toEqual([]);
  });
});
