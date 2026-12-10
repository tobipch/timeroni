import { describe, expect, it } from "vitest";
import {
  aoN,
  averageOfValues,
  DNF,
  effectiveMs,
  meanOfValues,
  trimEachEnd,
  weightedOfValues,
  type TimedResult,
} from "@/lib/stats/average";
import type { Penalty } from "@/lib/timer/time";
import { bpaWpa, targetForNext } from "@/lib/stats/prediction";
import { bestOf, rollingAverage, rollingMean } from "@/lib/stats/rolling";
import { accuracyBuckets, computeStats, isBestSingle, N_TOP_RANK_MIN_SOLVES, phaseMeans, rollingWeighted, sessionMean, smoothRates, standardDeviation, topSingleRank } from "@/lib/stats/summary";

const ok = (timeMs: number): TimedResult => ({ timeMs, penalty: "none" });
const p2 = (timeMs: number): TimedResult => ({ timeMs, penalty: "plus2" });
const dnf = (timeMs = 5000): TimedResult => ({ timeMs, penalty: "dnf" });

describe("trimming (CubeTime rule)", () => {
  it.each([
    [5, 1],
    [12, 1],
    [50, 2],
    [100, 5],
    [1000, 50],
  ])("ao%i trims %i per end", (nSize, nTrim) => {
    expect(trimEachEnd(nSize)).toBe(nTrim);
  });
});

describe("aoN by hand", () => {
  it("ao5 with 0, 1, 2 DNFs and +2", () => {
    expect(aoN([ok(10000), ok(12000), ok(11000), ok(13000), ok(9000)])).toBe(11000);
    expect(aoN([ok(10000), ok(12000), dnf(), ok(13000), ok(9000)])).toBeCloseTo(11666.667, 3); // 35000 / 3, exact
    expect(aoN([ok(10000), dnf(), dnf(), ok(13000), ok(9000)])).toBe(DNF);
    // +2 counts as 12.00: sorted 9, 11, 12, 12, 13 -> (11 + 12 + 12) / 3 = 11.67
    expect(aoN([p2(10000), ok(12000), ok(11000), ok(13000), ok(9000)])).toBeCloseTo(11666.667, 3);
  });
  it("ao5 with equal times and too few", () => {
    expect(aoN([ok(10000), ok(10000), ok(10000), ok(10000), ok(10000)])).toBe(10000);
    expect(aoN([ok(1), ok(2)])).toBeNull();
  });
  it("averages stay exact; rounding happens only for display", () => {
    // middle 10010, 10000, 10005 -> 30015 / 3 = 10005 (shown as 10.005 or, at 2 d.p., 10.01)
    expect(aoN([ok(9000), ok(10010), ok(10000), ok(10005), ok(20000)])).toBe(10005);
    expect(aoN([ok(9000), ok(10010), ok(10000), ok(10004), ok(20000)])).toBeCloseTo(10004.667, 3);
  });
  it("ao12: one DNF is trimmed, two make it DNF", () => {
    const aBase = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((n) => ok(n * 1000));
    // with 9.00: drop 9 and 20 -> 11..19 + 10 = (10+11+...+19) = 145 / 10 = 14.5
    expect(aoN([...aBase, ok(9000)])).toBe(14500);
    // one DNF: drop 10 and DNF -> 11..20 = 155 / 10 = 15.5
    expect(aoN([...aBase, dnf()])).toBe(15500);
    expect(aoN([...aBase.slice(1), dnf(), dnf()])).toBe(DNF);
  });
  it("ao50 drops 2 per end: 2 DNFs fine, 3 DNFs DNF", () => {
    const aBase = Array.from({ length: 48 }, (_, i) => ok(10000 + i * 100));
    // drop 10000, 10100 and the two DNFs -> 10200..14700 (46 values): mean 12450
    expect(aoN([...aBase, dnf(), dnf()])).toBe(12450);
    expect(aoN([...aBase.slice(1), dnf(), dnf(), dnf()])).toBe(DNF);
  });
  it("mean of values", () => {
    expect(meanOfValues([])).toBeNull();
    expect(meanOfValues([1000, 2000, 2005])).toBeCloseTo(1668.333, 3);
    expect(meanOfValues([1000, DNF])).toBe(DNF);
    expect(averageOfValues([1, 2])).toBeNull();
  });
});

describe("rolling", () => {
  it("rolling ao5 and mo3 by hand", () => {
    const aValues = [10000, 11000, 12000, 13000, 14000, DNF, 9000];
    expect(rollingAverage(aValues, 5)).toEqual([null, null, null, null, 12000, 13000, 13000]);
    expect(rollingMean(aValues, 3)).toEqual([null, null, 11000, 12000, 13000, DNF, DNF]);
    expect(rollingAverage([1, 2], 5)).toEqual([null, null]);
    expect(rollingAverage([1, 2, 3], 2)).toEqual([null, null, null]);
    expect(rollingMean([1], 0)).toEqual([null]);
  });
  it("bestOf: lowest wins, later on ties, DNF only without alternatives", () => {
    expect(bestOf([null, 12000, 11000, 11000, DNF])).toEqual({ nValue: 11000, nIndex: 3 });
    expect(bestOf([DNF, DNF])).toEqual({ nValue: DNF, nIndex: 1 });
    expect(bestOf([DNF, 15000])).toEqual({ nValue: 15000, nIndex: 1 });
    expect(bestOf([null])).toBeNull();
  });
});

describe("summary", () => {
  const aSolves = [ok(10000), p2(10000), dnf(), ok(14000), ok(8000), ok(9000)];

  it("computeStats", () => {
    const stats = computeStats(aSolves);
    expect(stats.nCount).toBe(6);
    expect(stats.nDnf).toBe(1);
    expect(stats.nDnfRate).toBeCloseTo(1 / 6);
    expect(stats.nMeanMs).toBe(10600); // (10 + 12 + 14 + 8 + 9) / 5 = 10.6
    expect(stats.bestSingle).toEqual({ nValue: 8000, nIndex: 4 });
    expect(stats.nCurrentSingle).toBe(9000);
    // ao5 windows: [10,12,DNF,14,8] -> 12,10? sorted 8,10,12,14,DNF -> 10,12,14 = 12; [12,DNF,14,8,9] -> 9,12,14 = 11.67
    expect(stats.averages.ao5.series[4]).toBe(12000);
    expect(stats.averages.ao5.series[5]).toBeCloseTo(11666.667, 3);
    expect(stats.averages.ao5.best?.nIndex).toBe(5);
    expect(stats.averages.ao5.best?.nValue).toBeCloseTo(11666.667, 3);
    expect(stats.averages.ao5.nCurrent).toBeCloseTo(11666.667, 3);
    expect(stats.averages.mo3.nCurrent).toBeCloseTo(10333.333, 3);
    expect(stats.averages.ao12.best).toBeNull();
    expect(stats.averages.ao12.nCurrent).toBeNull();
  });

  it("empty session", () => {
    const stats = computeStats([]);
    expect(stats).toMatchObject({ nCount: 0, nDnfRate: null, nMeanMs: null, nStdDevMs: null, bestSingle: null, nCurrentSingle: null });
  });

  it("mean excludes DNFs, standard deviation is the sample one", () => {
    expect(sessionMean([DNF])).toBeNull();
    expect(standardDeviation([10000])).toBeNull();
    // values 10, 12, 14: mean 12, sample variance (4 + 0 + 4) / 2 = 4 -> sd 2.00
    expect(standardDeviation([10000, 12000, DNF, 14000])).toBe(2000);
  });

  it("BLD: Wo50 = mean of the fastest 25 of the last 50, DNF below 50 % success", () => {
    // 50 solves: 30 successes 1000..30000 ms (one +2), 20 DNFs; fastest 25 = 1000..25000 (+2 on 2000).
    const aNewest = [
      ...Array.from({ length: 30 }, (_, i) => ({ timeMs: (i + 1) * 1000, penalty: (i === 1 ? "plus2" : "none") as Penalty })),
      ...Array.from({ length: 20 }, () => ({ timeMs: 500, penalty: "dnf" as Penalty })),
    ];
    expect(weightedOfValues(aNewest.map(effectiveMs))).toBe((((25 * 26) / 2) * 1000 + 2000) / 25);
    // 26 DNFs out of 50: fewer than half succeed -> DNF.
    const aBad = [...Array.from({ length: 24 }, (_, i) => ({ timeMs: i + 1, penalty: "none" as Penalty })), ...Array.from({ length: 26 }, () => ({ timeMs: 1, penalty: "dnf" as Penalty }))];
    expect(weightedOfValues(aBad.map(effectiveMs))).toBe(DNF);
    expect(weightedOfValues([5])).toBeNull();
  });

  it("accuracy: 20 equal consecutive parts of the session, success rate each; none below 20 attempts", () => {
    const att = (b: boolean) => ({ timeMs: 1000, penalty: (b ? "none" : "dnf") as Penalty });
    expect(accuracyBuckets(Array.from({ length: 19 }, () => att(true)))).toBeNull();
    // 40 attempts: 2 per part; the first half all DNF, the second half all successes.
    const aRates = accuracyBuckets(Array.from({ length: 40 }, (_, i) => att(i >= 20)));
    expect(aRates).toHaveLength(20);
    expect(aRates?.slice(0, 10)).toEqual(Array(10).fill(0));
    expect(aRates?.slice(10)).toEqual(Array(10).fill(1));
    // 30 attempts: parts of 1 or 2 attempts, every attempt in exactly one part.
    const aMixed = accuracyBuckets(Array.from({ length: 30 }, (_, i) => att(i % 3 !== 0)));
    expect(aMixed).toHaveLength(20);
    expect(aMixed?.every((n) => n >= 0 && n <= 1)).toBe(true);
  });

  it("accuracy curve: 1-2-1 neighbour average, ends 2-1", () => {
    expect(smoothRates([0, 1, 0, 1])).toEqual([1 / 3, 0.5, 0.5, 2 / 3]);
    expect(smoothRates([0.5])).toEqual([0.5]);
  });

  it("rolling Wo50: null before 50 values, then the Wo50 of each window", () => {
    const aValues = Array.from({ length: 60 }, (_, i) => (i % 2 === 0 ? 1000 + i : DNF));
    const aRolling = rollingWeighted(aValues, 50);
    expect(aRolling.slice(0, 49).every((n) => n === null)).toBe(true);
    expect(aRolling[49]).toBe(weightedOfValues(aValues.slice(0, 50)));
    expect(aRolling[59]).toBe(weightedOfValues(aValues.slice(10, 60)));
  });

  it("phase means (BLD memo / exec splits)", () => {
    const aBld = [
      { timeMs: 60000, penalty: "none" as const, phasesMs: [20000, 60000] },
      { timeMs: 80000, penalty: "plus2" as const, phasesMs: [30000, 80000] },
      { timeMs: 70000, penalty: "dnf" as const, phasesMs: [25000, 70000] },
      { timeMs: 50000, penalty: "none" as const },
    ];
    expect(phaseMeans(aBld, 2)).toEqual([25000, 45000]);
    expect(phaseMeans(aBld, 3)).toEqual([null, null, null]);
  });
});

describe("prediction", () => {
  const aFour = [ok(10000), ok(12000), ok(11000), ok(13000)];

  it("BPA/WPA", () => {
    expect(bpaWpa(aFour)).toEqual({ nBpaMs: 11000, nWpaMs: 12000 });
    const bpa = bpaWpa([ok(10000), dnf(), ok(11000), ok(13000)]);
    expect(bpa?.nBpaMs).toBeCloseTo(11333.333, 3);
    expect(bpa?.nWpaMs).toBe(DNF);
    expect(bpaWpa(aFour.slice(0, 3))).toBeNull();
  });

  it("target time for the next solve", () => {
    expect(targetForNext(aFour, 12000)).toEqual({ kind: "any" });
    expect(targetForNext(aFour, 10990)).toEqual({ kind: "impossible" });
    // exact average: (11 + 12 + x) / 3 <= 11.500 -> x <= 11.500
    expect(targetForNext(aFour, 11500)).toEqual({ kind: "needed", nMaxMs: 11500 });
    // (11 + 12 + x) / 3 <= 11.400 -> x <= 11.200; 11.201 would give 11.40033
    expect(targetForNext(aFour, 11400)).toEqual({ kind: "needed", nMaxMs: 11200 });
    expect(targetForNext(aFour, 11401)).toEqual({ kind: "needed", nMaxMs: 11203 });
    expect(targetForNext(aFour.slice(1), 11400)).toBeNull();
  });
});

describe("isBestSingle (confetti)", () => {
  it("is true for the best single incl. ties and penalties, never for DNF", () => {
    // +2 on 7.000 counts as 9.000.
    const aSolves = [ok(10000), p2(7000), ok(9500)];
    expect(isBestSingle([...aSolves, ok(8999)], ok(8999))).toBe(true);
    expect(isBestSingle([...aSolves, ok(9000)], ok(9000))).toBe(true); // tie
    expect(isBestSingle(aSolves, p2(7000))).toBe(true);
    expect(isBestSingle(aSolves, ok(9500))).toBe(false);
    expect(isBestSingle([...aSolves, dnf()], dnf())).toBe(false);
    expect(isBestSingle([dnf(), ok(12000)], ok(12000))).toBe(true);
  });
});

describe("topSingleRank (PB n! badge)", () => {
  type EventSolve = { timeMs: number; penalty: Penalty; event: string };
  const solve = (timeMs: number, penalty: Penalty = "none", event = "333"): EventSolve => ({ timeMs, penalty, event });
  // 299 solves from 10.000 s up, so a new one makes 300.
  const base = Array.from({ length: N_TOP_RANK_MIN_SOLVES - 1 }, (_, i) => solve(10_000 + i * 10));

  it("gives the place among the session's singles of the event, ties sharing the better place", () => {
    const fresh = solve(10_055);
    expect(topSingleRank([fresh, ...base], fresh)).toBe(7);
    const best = solve(9_000);
    expect(topSingleRank([best, ...base], best)).toBe(1);
    const tied = solve(10_020);
    expect(topSingleRank([tied, ...base], tied)).toBe(3);
    const plus2 = solve(8_070, "plus2");
    expect(topSingleRank([plus2, ...base], plus2)).toBe(8);
  });

  it("is null outside the top 10, for DNFs and below 300 solves of the event", () => {
    const slow = solve(10_095);
    expect(topSingleRank([slow, ...base], slow)).toBeNull();
    const dnf = solve(5_000, "dnf");
    expect(topSingleRank([dnf, ...base], dnf)).toBeNull();
    const early = solve(10_055);
    expect(topSingleRank([early, ...base.slice(1)], early)).toBeNull();
    // Playground: other events do not count.
    const other = solve(10_055, "none", "222");
    expect(topSingleRank([other, ...base], other)).toBeNull();
  });
});
