import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Session, Solve } from "@/lib/db/schema";
import { DNF } from "@/lib/stats/average";
import { averagePlaceAt, averageRankMinSolves, hasAverageBadge, statRanks, topAverageRank } from "@/lib/stats/averageRank";
import { rollingAverage, rollingMean } from "@/lib/stats/rolling";
import { computeStats } from "@/lib/stats/summary";

/** The prototype's rule, written out plainly: local best, then greedy groups of non-overlapping windows. */
function referencePlace(aSeries: readonly (number | null)[], nSize: number, nEnd: number): number | null {
  const nValue = aSeries[nEnd];
  if (nValue === null || nValue === undefined || nValue === DNF) return null;
  const aEarlier: number[] = [];
  for (let j = 0; j < nEnd; j++) {
    const nOther = aSeries[j];
    if (nOther !== null && nOther !== undefined && nOther !== DNF) aEarlier.push(j);
  }
  if (aEarlier.some((j) => j > nEnd - nSize && (aSeries[j] as number) <= nValue)) return null;
  const aTaken: number[] = [];
  for (const j of [...aEarlier].sort((a, b) => (aSeries[a] as number) - (aSeries[b] as number) || a - b)) {
    if (aTaken.every((p) => Math.abs(p - j) >= nSize)) aTaken.push(j);
  }
  const nPlace = 1 + aTaken.filter((j) => (aSeries[j] as number) < nValue).length;
  return nPlace <= 10 ? nPlace : null;
}

/** An Ao5 series of 300 windows at 20 s with good groups: 15.000 (and its neighbour 15.010), 15.100, 15.200. */
function baseSeries(nLength = 300): (number | null)[] {
  const a: (number | null)[] = Array.from({ length: nLength }, (_, i) => (i < 4 ? null : 20_000));
  a[10] = 15_000;
  a[11] = 15_010;
  a[30] = 15_100;
  a[50] = 15_200;
  return a;
}

describe("averagePlaceAt", () => {
  it("counts groups of overlapping averages once", () => {
    const a = [...baseSeries(), 15_150];
    // Windows: 15.000, 15.010 and 15.100 are better, but 15.000 and 15.010 share solves: place 3, not 4.
    expect(averagePlaceAt(a, 5, a.length - 1)).toBe(3);
  });

  it("gives no place to an average that an overlapping earlier one beats or ties", () => {
    // The user's example: a PB 3 average, then an okay solve; the next window is still good but no new PB.
    const a = [...baseSeries(), 15_150, 15_300];
    expect(averagePlaceAt(a, 5, a.length - 2)).toBe(3);
    expect(averagePlaceAt(a, 5, a.length - 1)).toBeNull();
    const aTie = [...baseSeries(), 15_150, 15_150];
    expect(averagePlaceAt(aTie, 5, aTie.length - 1)).toBeNull();
    // Five windows later the solves are new: it places again (behind 15.000, 15.100, 15.150 and 15.200).
    const aLater = [...baseSeries(), 15_150, 20_000, 20_000, 20_000, 20_000, 15_300];
    expect(averagePlaceAt(aLater, 5, aLater.length - 1)).toBe(5);
  });

  it("is null for DNF averages and beyond place 10", () => {
    expect(averagePlaceAt([...baseSeries(), DNF], 5, 300)).toBeNull();
    const a = baseSeries();
    for (let i = 0; i < 10; i++) a[100 + i * 10] = 14_000 + i;
    a.push(14_500);
    expect(averagePlaceAt(a, 5, a.length - 1)).toBeNull();
  });

  it("matches the prototype's rule on random series", () => {
    const arbValue = fc.oneof(fc.integer({ min: 1, max: 40 }).map((n) => n * 100), fc.constant(DNF));
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 6 }), fc.array(arbValue, { minLength: 1, maxLength: 160 }), (nSize, aValues) => {
        const a = aValues.map((n, i) => (i < nSize - 1 ? null : n));
        for (let k = 0; k < a.length; k++) expect(averagePlaceAt(a, nSize, k)).toBe(referencePlace(a, nSize, k));
      }),
      { numRuns: 150 },
    );
  });
});

describe("topAverageRank (PB n! badge for averages)", () => {
  it("gives places 2-10 of sessions with enough solves", () => {
    expect(topAverageRank([...baseSeries(), 15_150], 5)).toBe(3);
    expect(topAverageRank([...baseSeries(), 14_000], 5)).toBeNull(); // place 1: the crown
    expect(topAverageRank([...baseSeries(298), 15_150], 5)).toBeNull(); // 299 solves
  });

  it("needs 50 separate windows (Ao12: 600 solves) and only covers windows up to 12", () => {
    expect(averageRankMinSolves(5)).toBe(300);
    expect(averageRankMinSolves(12)).toBe(600);
    const a12 = (nLength: number) => {
      const a: (number | null)[] = Array.from({ length: nLength }, (_, i) => (i < 11 ? null : 20_000));
      a[20] = 15_000;
      return [...a, 15_500];
    };
    expect(topAverageRank(a12(598), 12)).toBeNull();
    expect(topAverageRank(a12(599), 12)).toBe(2);
    const a100: (number | null)[] = Array.from({ length: 6000 }, (_, i) => (i < 99 ? null : 20_000));
    a100[200] = 15_000;
    expect(topAverageRank([...a100, 15_500], 100)).toBeNull();
  });

  it("shows a place once per overlap: again only when it gets better", () => {
    // 15.160 is place 3; the next window, a bit better, is place 3 again: no second badge.
    expect(topAverageRank([...baseSeries(), 15_160, 15_150], 5)).toBeNull();
    // Better than 15.100 now: place 2 shows.
    expect(topAverageRank([...baseSeries(), 15_160, 15_050], 5)).toBe(2);
  });
});

let nId = 0;
function solve(timeMs: number): Solve {
  nId++;
  return { id: `id-${nId}`, sessionId: "s", timeMs, penalty: "none", scramble: "R", event: "333", createdAt: nId, updatedAt: nId, deleted: false } as Solve;
}

describe("statRanks / hasAverageBadge", () => {
  // 300 solves at 20 s with one fast stretch, then a good solve: second-best Mo3 (and Mo2) groups.
  const aOldestFirst = Array.from({ length: 300 }, (_, i) => solve(i >= 40 && i < 47 ? 10_000 : 20_000));
  aOldestFirst.push(solve(10_050));
  const stats = computeStats(aOldestFirst);

  it("ranks AoN and MoN up to 12, shared or computed, and nothing else", () => {
    const aRanks = statRanks(["mo3", "ao5", "mo2", "ao12", "ao100", "mean", "wo5", "best"], stats);
    expect(aRanks).toEqual([
      topAverageRank(rollingMean(stats.values, 3), 3),
      topAverageRank(rollingAverage(stats.values, 5), 5),
      topAverageRank(rollingMean(stats.values, 2), 2),
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(aRanks[0]).not.toBeNull();
    expect(aRanks[1]).toBeNull(); // the Ao5 still trims the new solve: no better than before
    expect(aRanks[2]).not.toBeNull();
  });

  it("tells the timer when a badge shows (not in comp sim or MultiBLD)", () => {
    const session = { id: "s", event: "333", type: "standard", stats: ["mo3", "ao100"] } as unknown as Session;
    const aNewestFirst = [...aOldestFirst].reverse();
    expect(hasAverageBadge(session, aNewestFirst)).toBe(true);
    expect(hasAverageBadge({ ...session, stats: ["ao5", "ao100", "mean"] }, aNewestFirst)).toBe(false);
    expect(hasAverageBadge({ ...session, type: "compsim" }, aNewestFirst)).toBe(false);
    expect(hasAverageBadge({ ...session, event: "333mbf" }, aNewestFirst)).toBe(false);
    expect(hasAverageBadge(null, aNewestFirst)).toBe(false);
  });
});
