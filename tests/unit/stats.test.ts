import { describe, expect, it } from "vitest";
import {
  aoN,
  averageOfValues,
  DNF,
  meanOfValues,
  roundAverageMs,
  trimEachEnd,
  type TimedResult,
} from "@/lib/stats/average";
import { histogram } from "@/lib/stats/histogram";
import { bpaWpa, targetForNext } from "@/lib/stats/prediction";
import { bestOf, rollingAverage, rollingMean } from "@/lib/stats/rolling";
import { bldStats, computeStats, phaseMeans, quickStats, sessionMean, standardDeviation } from "@/lib/stats/summary";
import { trend } from "@/lib/stats/trend";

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
    expect(aoN([ok(10000), ok(12000), dnf(), ok(13000), ok(9000)])).toBe(11670); // 35000 / 3 = 11666.67
    expect(aoN([ok(10000), dnf(), dnf(), ok(13000), ok(9000)])).toBe(DNF);
    // +2 counts as 12.00: sorted 9, 11, 12, 12, 13 -> (11 + 12 + 12) / 3 = 11.67
    expect(aoN([p2(10000), ok(12000), ok(11000), ok(13000), ok(9000)])).toBe(11670);
  });
  it("ao5 with equal times and too few", () => {
    expect(aoN([ok(10000), ok(10000), ok(10000), ok(10000), ok(10000)])).toBe(10000);
    expect(aoN([ok(1), ok(2)])).toBeNull();
  });
  it("rounds half up at x.xx5 and to seconds from 10 minutes", () => {
    // middle 10010, 10000, 10005 -> 30015 / 3 = 10005 -> 10.01
    expect(aoN([ok(9000), ok(10010), ok(10000), ok(10005), ok(20000)])).toBe(10010);
    // middle 10010, 10000, 10004 -> 10004.67 -> 10.00
    expect(aoN([ok(9000), ok(10010), ok(10000), ok(10004), ok(20000)])).toBe(10000);
    expect(roundAverageMs(600_499)).toBe(600_000);
    expect(roundAverageMs(600_500)).toBe(601_000);
    expect(roundAverageMs(599_995)).toBe(600_000);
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
    expect(meanOfValues([1000, 2000, 2005])).toBe(1670);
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
    expect(stats.averages.ao5.series.slice(4)).toEqual([12000, 11670]);
    expect(stats.averages.ao5.best).toEqual({ nValue: 11670, nIndex: 5 });
    expect(stats.averages.ao5.nCurrent).toBe(11670);
    expect(stats.averages.mo3.nCurrent).toBe(10330);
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

  it("quickStats on newest-first input", () => {
    const aNewest = [...aSolves].reverse();
    expect(quickStats(aNewest)).toEqual({ nCount: 6, nMeanMs: 10600, nAo5: 11670, nAo12: null, nAo100: null });
  });

  it("BLD stats with memo/exec splits", () => {
    const aBld = [
      { timeMs: 60000, penalty: "none" as const, phasesMs: [20000, 60000] },
      { timeMs: 80000, penalty: "plus2" as const, phasesMs: [30000, 80000] },
      { timeMs: 70000, penalty: "dnf" as const, phasesMs: [25000, 70000] },
      { timeMs: 50000, penalty: "none" as const },
    ];
    expect(bldStats(aBld)).toEqual({
      nAttempts: 4,
      nSuccesses: 3,
      nSuccessRate: 0.75,
      nSuccessMeanMs: 64000, // (60 + 82 + 50) / 3
      nMemoMeanMs: 25000,
      nExecMeanMs: 45000,
    });
    expect(bldStats([])).toMatchObject({ nSuccessRate: null, nSuccessMeanMs: null, nMemoMeanMs: null });
    expect(phaseMeans(aBld, 2)).toEqual([25000, 45000]);
    expect(phaseMeans(aBld, 3)).toEqual([null, null, null]);
  });
});

describe("prediction", () => {
  const aFour = [ok(10000), ok(12000), ok(11000), ok(13000)];

  it("BPA/WPA", () => {
    expect(bpaWpa(aFour)).toEqual({ nBpaMs: 11000, nWpaMs: 12000 });
    expect(bpaWpa([ok(10000), dnf(), ok(11000), ok(13000)])).toEqual({ nBpaMs: 11330, nWpaMs: DNF });
    expect(bpaWpa(aFour.slice(0, 3))).toBeNull();
  });

  it("target time for the next solve", () => {
    expect(targetForNext(aFour, 12000)).toEqual({ kind: "any" });
    expect(targetForNext(aFour, 10990)).toEqual({ kind: "impossible" });
    // (11 + 12 + x) / 3 must round to <= 11.50: x = 11.51 gives 11.503 -> 11.50; 11.52 gives 11.507 -> 11.51
    expect(targetForNext(aFour, 11500)).toEqual({ kind: "needed", nMaxMs: 11510 });
    // rounding: (11 + 12 + x) / 3 rounds to <= 11.40 -> sum <= 34214.99 -> x <= 11.21 (11.215 rounds up)
    expect(targetForNext(aFour, 11400)).toEqual({ kind: "needed", nMaxMs: 11210 });
    expect(targetForNext(aFour.slice(1), 11400)).toBeNull();
  });
});

describe("trend and histogram", () => {
  it("trend compares the last window with the one before", () => {
    const aValues = [12000, 12000, 11000, 11000, 10000, DNF, 9000];
    const result = trend(aValues, 3);
    expect(result.nRecentMeanMs).toBe(9500);
    expect(result.nPreviousMeanMs).toBe(11330);
    expect(result.nSlopeMsPerSolve).toBe(-500);
    expect(trend([10000], 5)).toEqual({ nWindow: 5, nRecentMeanMs: 10000, nPreviousMeanMs: null, nSlopeMsPerSolve: null });
    expect(trend([DNF, DNF], 1).nRecentMeanMs).toBeNull();
  });

  it("histogram with nice bins", () => {
    // At most 10 bins: 200 ms would need 20, 250 ms 16, 500 ms needs 8.
    const result = histogram([9100, 9900, 10000, 10400, 12999, DNF], 10);
    expect(result).toEqual({ nStartMs: 9000, nBinMs: 500, aCounts: [1, 1, 2, 0, 0, 0, 0, 1], nDnf: 1 });
    expect(histogram([DNF])).toEqual({ nStartMs: 0, nBinMs: 1000, aCounts: [], nDnf: 1 });
    expect(histogram([0, 100_000_000], 3).aCounts.length).toBeLessThanOrEqual(3);
  });
});
