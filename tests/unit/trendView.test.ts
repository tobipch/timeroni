import { describe, expect, it } from "vitest";
import { DNF } from "@/lib/stats/average";
import {
  axisMarks,
  axisTicks,
  bestInRange,
  bestSoFar,
  fitMarks,
  legendSeries,
  mixFrames,
  rangeTitle,
  trendBuckets,
  trendFrame,
  trendMarks,
  trendPeriods,
  trendSeries,
  trendSummary,
  type TrendSeries,
} from "@/lib/stats/trendView";

const at = (nYear: number, nMonth: number, nDay: number, nHour = 12, nMinute = 0) => new Date(nYear, nMonth - 1, nDay, nHour, nMinute).getTime();
const nNowMs = at(2026, 12, 23, 10);
/** nPerDay solves on every nth day back from today, oldest first. */
function history(nDays: number, nEvery: number, nPerDay: number): number[] {
  const a: number[] = [];
  for (let d = nDays; d >= 0; d -= nEvery) for (let i = 0; i < nPerDay; i++) a.push(at(2026, 12, 23 - d, 9, i));
  return a;
}
const ones = (n: number) => new Array<number>(n).fill(1000);
const range = (nFrom: number, nTo: number) => ({ nFrom, nTo });

describe("trendPeriods", () => {
  it("offers only periods shorter than the session, All last", () => {
    const aTimes = history(500, 5, 2);
    const aPeriods = trendPeriods(ones(aTimes.length), aTimes, nNowMs, 0, true);
    expect(aPeriods.map((p) => p.sLabel)).toEqual(["100 solves", "30 days", "3 months", "1 year", "All"]);
    expect(aPeriods[0]).toMatchObject({ nFrom: aTimes.length - 100, nTo: aTimes.length - 1 });
    // 30 days = today and the 29 days before: day 25, 20, 15, 10, 5 and 0 of this history.
    expect(aPeriods[1]).toMatchObject({ nFrom: aTimes.length - 12 });
    expect(trendPeriods(ones(aTimes.length), aTimes, nNowMs, 0, false)[0]?.sLabel).toBe("30 days");
  });
  it("offers only All for one day, comp sim rounds and periods with fewer than two finished solves", () => {
    expect(trendPeriods(ones(40), history(0, 1, 40), nNowMs, 0, true)).toEqual([{ sLabel: "All", nFrom: 0, nTo: 39 }]);
    expect(trendPeriods(ones(300), undefined, nNowMs, 0, true)).toHaveLength(1);
    const aTimes = [at(2026, 1, 1), at(2026, 1, 2), at(2026, 12, 22), at(2026, 12, 23, 9)];
    expect(trendPeriods([1, 2, DNF, 3], aTimes, nNowMs, 0, true).map((p) => p.sLabel)).toEqual(["All"]);
  });
  it("starts days at the chosen hour", () => {
    // 1 am on 24 Nov belongs to 23 Nov with a day start of 4 am, so it is outside the last 30 days.
    const aTimes = [at(2026, 11, 24, 1), at(2026, 11, 24, 5), at(2026, 12, 1)];
    expect(trendPeriods([1, 2, 3], aTimes, nNowMs, 4, true)[0]).toEqual({ sLabel: "30 days", nFrom: 1, nTo: 2 });
    expect(trendPeriods([1, 2, 3], aTimes, nNowMs, 0, true)).toHaveLength(1);
  });
});

describe("trendSummary, rangeTitle", () => {
  it("counts, averages the finished solves and finds the best (later one on ties)", () => {
    expect(trendSummary([3, 2, DNF, 2, 9], range(0, 3))).toEqual({ nCount: 4, nFinished: 3, nMean: 7 / 3, nBestIndex: 3 });
    expect(trendSummary([DNF], range(0, 0))).toEqual({ nCount: 1, nFinished: 0, nMean: null, nBestIndex: -1 });
  });
  it("names a period", () => {
    const aTimes = [at(2024, 1, 14), at(2026, 11, 3), at(2026, 11, 28), at(2026, 12, 23, 8), at(2026, 12, 23, 9)];
    const context = { aTimes, nDayStartHour: 0, nNowMs, sNoun: "Solve" as const };
    expect(rangeTitle(range(0, 4), context)).toBe("14 Jan 2024 - today");
    expect(rangeTitle(range(1, 2), context)).toBe("3 Nov - 28 Nov 2026");
    expect(rangeTitle(range(0, 2), context)).toBe("14 Jan 2024 - 28 Nov 2026");
    expect(rangeTitle(range(1, 1), context)).toBe("3 Nov 2026");
    expect(rangeTitle(range(3, 4), context)).toBe("Today");
    expect(rangeTitle(range(4, 4), context)).toBe("Solve 5");
    expect(rangeTitle(range(0, 11), { ...context, aTimes: undefined, sNoun: "Round" })).toBe("Rounds 1 - 12");
  });
});

describe("trendBuckets", () => {
  const labels = (aTimes: number[] | undefined, nCount: number, r = range(0, nCount - 1)) =>
    trendBuckets(ones(nCount), r, { aTimes, nDayStartHour: 0, nNowMs, sNoun: "Solve" }).map((b) => b.sLabel);
  it("lists months, weeks or days, newest first", () => {
    const aYear = history(200, 10, 1);
    expect(labels(aYear, aYear.length).slice(0, 2)).toEqual(["Dec 2026", "Nov 2026"]);
    const aQuarter = history(84, 7, 1);
    expect(labels(aQuarter, aQuarter.length).slice(0, 4)).toEqual(["21 - 27 Dec", "14 - 20 Dec", "7 - 13 Dec", "30 Nov - 6 Dec"]);
    const aMonth = history(28, 14, 2);
    expect(labels(aMonth, aMonth.length)).toEqual(["Today", "9 Dec", "25 Nov"]);
    expect(labels([at(2025, 3, 1), at(2025, 3, 2)], 2)).toEqual(["2 Mar 2025", "1 Mar 2025"]);
  });
  it("lists blocks within one day, numbered in the whole session", () => {
    const aTimes = history(0, 1, 60);
    expect(labels(aTimes, 40)).toEqual(["Solves 31 - 40", "Solves 21 - 30", "Solves 11 - 20", "Solves 1 - 10"]);
    expect(labels(aTimes, 60, range(48, 59))).toEqual(["Solves 59 - 60", "Solves 54 - 58", "Solves 49 - 53"]);
    expect(labels(undefined, 6)).toEqual(["Solve 6", "Solves 1 - 5"]);
    expect(labels(undefined, 2000)).toHaveLength(40);
    expect(labels(undefined, 5000)).toHaveLength(50);
  });
  it("carries the numbers of each part", () => {
    const aBuckets = trendBuckets([1000, 3000, DNF, 2000], range(0, 3), { aTimes: [...history(1, 1, 2)], nDayStartHour: 0, nNowMs, sNoun: "Solve" });
    expect(aBuckets[0]).toEqual({ sLabel: "Today", nFrom: 2, nTo: 3, nCount: 2, nFinished: 1, nMean: 2000, nBestIndex: 3 });
    expect(aBuckets[1]).toMatchObject({ nFrom: 0, nTo: 1, nMean: 2000, nBestIndex: 0 });
  });
});

describe("average lines", () => {
  const w = (nSize: number, bMean = false) => ({ sLabel: `${bMean ? "mo" : "ao"}${nSize}`, bMean, nSize });
  const fake = (...aSizes: number[]): TrendSeries[] => aSizes.map((nSize) => ({ sLabel: `ao${nSize}`, nSize, aValues: [] }));
  it("keeps the averages with two values, largest first", () => {
    const aSeries = trendSeries([1, 2, 3, 4, 5, 6], [w(3, true), w(5), w(6)]);
    expect(aSeries.map((s) => s.sLabel)).toEqual(["ao5", "mo3"]);
    expect(aSeries[0]?.aValues.slice(4)).toEqual([3, 4]);
  });
  it("draws the lines that suit the period and offers the next smaller one", () => {
    const on = (nCount: number, M_choice = {}) => legendSeries(fake(100, 12, 5), nCount, M_choice).map((s) => `${s.sLabel}${s.bOn ? "+" : "-"}`);
    expect(on(5000)).toEqual(["ao100+", "ao12-"]);
    expect(on(300)).toEqual(["ao100+", "ao12+", "ao5-"]);
    expect(on(150)).toEqual(["ao100+", "ao12+", "ao5+"]);
    expect(on(5000, { ao12: true, ao100: false })).toEqual(["ao100-", "ao12+"]);
    expect(on(5000, { ao5: true })).toEqual(["ao100+", "ao12-", "ao5+"]);
    expect(legendSeries(fake(1000, 100, 50, 12), 100, {}).map((s) => s.bOn)).toEqual([true, true, true, false]);
    expect(legendSeries([], 100, {})).toEqual([]);
  });
  it("finds the best value in a period and the best so far", () => {
    expect(bestInRange([null, 5, 3, DNF, 9], range(3, 4))).toBe(9);
    expect(bestInRange([null, DNF], range(0, 1))).toBeNull();
    expect(bestSoFar([DNF, 5, 7, 3])).toEqual([DNF, 5, 5, 3]);
  });
});

describe("frame and zoom", () => {
  it("spans the results, the best so far and the main line, not the slowest outliers", () => {
    const aValues = [10_000, ...new Array<number>(200).fill(12_000), 14_000, 90_000];
    const aBest = bestSoFar(aValues);
    const frame = trendFrame(aValues, range(1, 202), undefined, aBest);
    expect(frame).toMatchObject({ nA: 1, nB: 202, nLow: 9900, nHigh: 12_100 });
    expect(trendFrame(aValues, range(1, 202), undefined, null).nLow).toBe(11_500);
    const main = { sLabel: "ao5", nSize: 5, aValues: aValues.map(() => 20_000) };
    expect(trendFrame(aValues, range(1, 202), main, aBest).nHigh).toBe(20_500);
    expect(trendFrame([DNF, DNF], range(0, 1), undefined, null)).toMatchObject({ nLow: -50, nHigh: 1050 });
  });
  it("zooms from one frame to the other", () => {
    const from = { nA: 0, nB: 5000, nLow: 0, nHigh: 30 };
    const to = { nA: 4000, nB: 4050, nLow: 10, nHigh: 20 };
    const near = (a: object, b: Record<string, number>) => Object.entries(a).forEach(([k, n]) => expect(n).toBeCloseTo(b[k] as number, 6));
    near(mixFrames(from, to, 0), from);
    near(mixFrames(from, to, 1), to);
    const half = mixFrames(from, to, 0.5);
    expect(half.nB - half.nA).toBeCloseTo(500, 6);
    near(mixFrames(to, { ...to, nA: 4100, nB: 4150 }, 0.5), { nA: 4050, nB: 4100, nLow: 10, nHigh: 20 });
  });
});

describe("axes", () => {
  it("picks round values, whole moves for FMC", () => {
    expect(axisTicks(9_900, 18_200, 6, false)).toEqual({ nStep: 2000, aTicks: [10_000, 12_000, 14_000, 16_000, 18_000] });
    expect(axisTicks(-500, 900, 3, false)).toEqual({ nStep: 500, aTicks: [0, 500] });
    expect(axisTicks(24_500, 26_600, 6, true).aTicks).toEqual([25_000, 26_000]);
    expect(axisTicks(0, 1e8, 6, false).nStep).toBe(3_600_000);
  });
  it("labels years, months, days or solve numbers by the length of the period", () => {
    const aTimes = [at(2024, 11, 3), at(2025, 1, 5), at(2025, 1, 6), at(2026, 2, 1), at(2026, 2, 1), at(2026, 12, 1)];
    const marks = trendMarks(aTimes, 0);
    const labels = (nFrom: number, nTo: number) => axisMarks(marks, aTimes, range(nFrom, nTo)).map((m) => `${m.nIndex}:${m.sLabel}`);
    expect(labels(0, 5)).toEqual(["0:2024", "1:2025", "3:2026"]);
    expect(labels(1, 3)).toEqual(["1:2025", "3:2026"]);
    expect(labels(0, 2)).toEqual(["0:3 Nov", "1:5 Jan", "2:6 Jan"]);
    expect(labels(3, 4)).toEqual(["3:4", "4:5"]);
    expect(axisMarks(undefined, undefined, range(0, 39)).map((m) => m.sLabel)).toEqual(["1", "10", "20", "30", "40"]);
    expect(axisMarks(undefined, undefined, range(1200, 1699)).map((m) => m.sLabel)).toEqual(["1,201", "1,300", "1,400", "1,500", "1,600", "1,700"]);
  });
  it("skips the number of the first solve when a round one follows at once", () => {
    expect(axisMarks(undefined, undefined, range(20, 29)).map((m) => m.sLabel)).toEqual(["22", "24", "26", "28", "30"]);
  });
  it("places labels inside the plot and drops crowded ones", () => {
    const m = (nX: number, sLabel = "Oct") => ({ nX, sLabel });
    const aOut = fitMarks([m(0, "Sep"), m(12), m(80, "Nov"), m(95, "Dec"), m(300, "Jan")], 0, 300);
    expect(aOut.map((x) => x.sLabel)).toEqual(["Oct", "Nov", "Jan"]);
    expect(aOut.map((x) => Math.round(x.nX))).toEqual([2, 70, 280]);
    // Two days close to the left edge: the first is moved inside, so it counts as crowded.
    expect(fitMarks([m(0, "2 Nov"), m(38, "4 Nov")], 0, 300).map((x) => x.sLabel)).toEqual(["4 Nov"]);
  });
});
