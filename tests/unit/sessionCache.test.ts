import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Solve } from "@/lib/db/schema";
import { sessionData } from "@/lib/stats/sessionCache";
import { appendSolve, computeStats, truncateStats } from "@/lib/stats/summary";
import { lastAverage, lastMean } from "@/lib/stats/rolling";

type Penalty = "none" | "plus2" | "dnf";
const arbSolve = fc.record({
  timeMs: fc.integer({ min: 1, max: 120_000 }).map((n) => n * 10 + (n % 7)),
  penalty: fc.constantFrom<Penalty>("none", "none", "none", "none", "plus2", "dnf"),
});

let nId = 0;
function solve(timeMs: number, penalty: Penalty = "none"): Solve {
  nId++;
  return { id: `id-${nId}`, sessionId: "s", timeMs, penalty, scramble: "R", event: "333", createdAt: nId, updatedAt: nId, deleted: false } as Solve;
}

describe("appendSolve", () => {
  it("gives exactly computeStats of the longer list", () => {
    fc.assert(
      fc.property(fc.array(arbSolve, { maxLength: 1200 }), arbSolve, (aSolves, next) => {
        expect(appendSolve(computeStats(aSolves), next)).toEqual(computeStats([...aSolves, next]));
      }),
      { numRuns: 60 },
    );
  });

  it("is exact when ao1000 and its trimmed ends are involved", () => {
    const aSolves = Array.from({ length: 1003 }, (_, i) => ({ timeMs: 9000 + ((i * 7919) % 5000), penalty: (i % 40 === 0 ? "dnf" : "none") as Penalty }));
    let stats = computeStats(aSolves.slice(0, 990));
    for (const s of aSolves.slice(990)) stats = appendSolve(stats, s);
    expect(stats).toEqual(computeStats(aSolves));
  });

  it("truncateStats gives exactly computeStats of the oldest solves", () => {
    fc.assert(
      fc.property(fc.array(arbSolve, { maxLength: 300 }), fc.nat(6), (aSolves, nDrop) => {
        const nKeep = Math.max(0, aSolves.length - nDrop);
        expect(truncateStats(computeStats(aSolves), nKeep)).toEqual(computeStats(aSolves.slice(0, nKeep)));
      }),
      { numRuns: 60 },
    );
  });

  it("last window helpers handle short lists and tiny sizes", () => {
    expect(lastAverage([1, 2], 5)).toBeNull();
    expect(lastAverage([1, 2, 3], 2)).toBeNull();
    expect(lastMean([1, 2], 0)).toBeNull();
    expect(lastMean([1, 2], 3)).toBeNull();
  });
});

describe("sessionData", () => {
  it("returns the cached result for the same array", () => {
    const a = [solve(1000), solve(2000)];
    expect(sessionData(a)).toBe(sessionData(a));
  });

  it("extends after one new solve and recomputes after other changes", () => {
    const aOld = Array.from({ length: 30 }, (_, i) => solve(9000 + i * 13)).reverse();
    const first = sessionData(aOld);
    const aAdded = [solve(8000, "plus2"), ...aOld];
    const added = sessionData(aAdded);
    expect(added.aOldestFirst).toEqual([...aAdded].reverse());
    expect(added.stats).toEqual(computeStats([...aAdded].reverse()));
    expect(first.aOldestFirst).toHaveLength(30);

    // A penalty edit replaces an object: full recompute.
    const aEdited = aAdded.map((s, i) => (i === 3 ? { ...s, penalty: "dnf" as const } : s));
    expect(sessionData(aEdited).stats).toEqual(computeStats([...aEdited].reverse()));
    // Two at once, or a removed solve: full recompute too.
    const aTwo = [solve(7000), solve(7100), ...aEdited];
    expect(sessionData(aTwo).stats).toEqual(computeStats([...aTwo].reverse()));
    const aRemoved = aTwo.slice(1);
    expect(sessionData(aRemoved).stats).toEqual(computeStats([...aRemoved].reverse()));
    expect(sessionData([]).stats.nCount).toBe(0);
  });

  it("gives the same after edits, deletes and new solves at the newest end", () => {
    let aSolves = Array.from({ length: 130 }, (_, i) => solve(9000 + ((i * 7919) % 3000))).reverse();
    sessionData(aSolves);
    const check = (aNext: Solve[]) => {
      aSolves = aNext;
      expect(sessionData(aNext).stats).toEqual(computeStats([...aNext].reverse()));
    };
    const edit = (nIndex: number, penalty: Penalty) => aSolves.map((s, i) => (i === nIndex ? { ...s, penalty } : s));
    check(edit(0, "dnf"));
    check(edit(0, "none"));
    check(edit(2, "plus2"));
    check(aSolves.slice(1));
    // The best single, then without it again.
    check([solve(1000), ...aSolves]);
    check(aSolves.slice(1));
    check(edit(60, "dnf"));
  });
});
