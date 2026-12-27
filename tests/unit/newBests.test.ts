import { describe, expect, it } from "vitest";
import type { Solve } from "@/lib/db/schema";
import { DNF } from "@/lib/stats/average";
import { countSince } from "@/lib/stats/daily";
import { isLikelyMisstart } from "@/lib/stats/misstart";
import { newBests } from "@/lib/stats/newBests";
import { nextForAo5Best } from "@/lib/stats/prediction";
import { computeStats } from "@/lib/stats/summary";

const stats = (aMs: number[]) => computeStats(aMs.map((n) => (n === DNF ? { timeMs: 0, penalty: "dnf" as const } : { timeMs: n, penalty: "none" as const })));
const bests = (aMs: number[]) => newBests(stats(aMs), ["ao5", "ao12"]).map((b) => [b.key, b.nValue]);

describe("newBests", () => {
  it("names the single and averages the newest solve improved", () => {
    expect(bests([10, 11, 12, 13, 14, 9])).toEqual([["single", 9], ["ao5", 12]].slice(0, 1));
    expect(bests([20, 20, 20, 20, 20, 10, 10, 10])).toEqual([["ao5", 40 / 3]]);
    expect(bests([20, 20, 20, 20, 20, 10, 10, 9])).toEqual([["single", 9], ["ao5", 40 / 3]]);
  });
  it("stays silent for first values, ties, DNFs and an empty session", () => {
    expect(bests([])).toEqual([]);
    expect(bests([10])).toEqual([]);
    expect(bests([10, 10, 10, 10, 10])).toEqual([]);
    expect(bests([10, 10, 10, 10, 10, 10])).toEqual([]);
    expect(bests([10, 9, DNF])).toEqual([]);
  });
  it("the first success after DNFs is a best single", () => {
    expect(bests([DNF, DNF, 60])).toEqual([["single", 60]]);
  });
});

describe("nextForAo5Best", () => {
  const aBase = [...Array.from({ length: 10 }, () => 12_000), 9_000];
  it("gives the slowest time that beats the best ao5", () => {
    // Best ao5 10.500; the last four 10.0 10.1 10.2 10.3: any time beats it, since the slowest does not count.
    expect(nextForAo5Best([...aBase, 10_000, 10_100, 10_200, 10_300], 10_500, 9_000, 3)).toEqual({ kind: "any" });
    // The best 10.150: (10.1 + 10.2 + x) / 3 < 10.150 -> x <= 10.149.
    const target = nextForAo5Best([...aBase, 10_000, 10_100, 10_200, 10_300], 10_150, 9_000, 3);
    expect(target).toEqual({ kind: "needed", nMaxMs: 10_149 });
    const withNext = (nMs: number) => stats([10_000, 10_100, 10_200, 10_300, nMs]).averages.ao5.nCurrent as number;
    expect(withNext(10_149)).toBeLessThan(10_150);
    expect(withNext(10_150)).toBe(10_150);
  });
  it("with 2 decimals every time that reads the same is fast enough", () => {
    expect(nextForAo5Best([...aBase, 10_000, 10_100, 10_200, 10_300], 10_150, 9_000, 2)).toEqual({ kind: "needed", nMaxMs: 10_140 });
  });
  it("null when out of reach, faster than the best single, without a best or in a short session", () => {
    const aRun = [...aBase, 10_000, 10_100, 10_200, 10_300];
    expect(nextForAo5Best(aRun, 10_000, 9_000, 3)).toBeNull();
    expect(nextForAo5Best(aRun, 10_110, 10_100, 3)).toBeNull();
    expect(nextForAo5Best(aRun, null, 9_000, 3)).toBeNull();
    expect(nextForAo5Best(aRun, DNF, 9_000, 3)).toBeNull();
    expect(nextForAo5Best(aRun, 10_500, null, 3)).toBeNull();
    expect(nextForAo5Best(aRun.slice(-11), 10_500, 9_000, 3)).toBeNull();
    // Two DNFs in the last four: the ao5 is a DNF.
    expect(nextForAo5Best([...aBase, DNF, 10_000, DNF, 10_000], 10_500, 9_000, 3)).toBeNull();
  });
});

describe("isLikelyMisstart", () => {
  const solve = (timeMs: number, patch: Partial<Solve> = {}): Solve => ({ id: String(timeMs), sessionId: "s", timeMs, penalty: "none", scramble: "", event: "333", createdAt: 0, updatedAt: 0, deleted: false, ...patch });
  const aUsual = [12_000, 11_000, 13_000, 12_500, 10_000, 14_000].map((n) => solve(n));
  it("flags times far below the usual ones", () => {
    expect(isLikelyMisstart([solve(1_200), ...aUsual])).toBe(true);
    expect(isLikelyMisstart([solve(8_000), ...aUsual])).toBe(false);
  });
  it("nothing is too fast in 2x2, Skewb and Pyraminx with a usual time under 5 s", () => {
    const a2x2 = [3_000, 2_900, 3_300, 1_300, 3_100].map((n) => solve(n, { event: "222" }));
    expect(isLikelyMisstart([solve(900, { event: "222" }), ...a2x2])).toBe(false);
    expect(isLikelyMisstart([solve(600, { event: "222" }), ...a2x2])).toBe(false);
    const slow = (event: Solve["event"]) => [9_000, 9_100, 9_200, 9_300, 9_400].map((n) => solve(n, { event }));
    expect(isLikelyMisstart([solve(1_500, { event: "skewb" }), ...slow("skewb")])).toBe(true);
    // Other fast events keep the hint.
    expect(isLikelyMisstart([solve(700, { event: "clock" }), ...a2x2.map((s) => ({ ...s, event: "clock" as const }))])).toBe(true);
  });
  it("needs five earlier solves of the event with a time; never for DNFs and entered results", () => {
    expect(isLikelyMisstart([])).toBe(false);
    expect(isLikelyMisstart([solve(1_200), ...aUsual.slice(0, 4)])).toBe(false);
    expect(isLikelyMisstart([solve(1_200), ...aUsual.slice(0, 4), solve(0, { penalty: "dnf" }), solve(9_000, { event: "222" })])).toBe(false);
    expect(isLikelyMisstart([solve(1_200, { penalty: "dnf" }), ...aUsual])).toBe(false);
    expect(isLikelyMisstart([solve(1_200, { event: "333fm" }), ...aUsual])).toBe(false);
    // More than 12 earlier ones: the recent ones count.
    expect(isLikelyMisstart([solve(1_200), ...aUsual, ...aUsual, ...aUsual])).toBe(true);
  });
});

it("countSince counts the newest solves of the day", () => {
  const aSolves = [{ createdAt: 30 }, { createdAt: 20 }, { createdAt: 10 }];
  expect([5, 10, 15, 31].map((n) => countSince(aSolves, n))).toEqual([3, 3, 2, 0]);
});
