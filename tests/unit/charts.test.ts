import { describe, expect, it } from "vitest";
import { DNF } from "@/lib/stats/average";
import { distribution, formatBin, formatLegend, monotonePath, nearestTrendIndex, overviewTrend, smoothPath, trendScale, trendY, visibleTrendRange, windowEntries, zoomTrendInterval } from "@/lib/stats/charts";

describe("windowEntries", () => {
  it("marks the fastest and slowest of an ao5 as trimmed (DNF is slowest, ties: earlier first)", () => {
    const aValues = [9000, 12000, 10000, DNF, 11000, 10000];
    expect(windowEntries(aValues, 4, 5, false)).toEqual([
      { nIndex: 0, bTrimmed: true },
      { nIndex: 1, bTrimmed: false },
      { nIndex: 2, bTrimmed: false },
      { nIndex: 3, bTrimmed: true },
      { nIndex: 4, bTrimmed: false },
    ]);
    // Window 1..5: 12000 10000 DNF 11000 10000 -> fastest is the earlier 10000 (index 2).
    expect(windowEntries(aValues, 5, 5, false).filter((e) => e.bTrimmed).map((e) => e.nIndex)).toEqual([2, 3]);
  });
  it("trims nothing for a mean and returns nothing for an invalid window", () => {
    expect(windowEntries([1, 2, 3], 2, 3, true).every((e) => !e.bTrimmed)).toBe(true);
    expect(windowEntries([1, 2, 3], 1, 3, true)).toEqual([]);
    expect(windowEntries([1, 2, 3], 5, 3, true)).toEqual([]);
  });
  it("trims 5 per end in an ao100", () => {
    const aValues = Array.from({ length: 100 }, (_, i) => 10000 + i);
    expect(windowEntries(aValues, 99, 100, false).filter((e) => e.bTrimmed)).toHaveLength(10);
  });
});

describe("distribution", () => {
  it("needs 4 non-DNF values", () => {
    expect(distribution([1000, 2000, 3000, DNF])).toBeNull();
  });
  it("puts 10 % per end into the outlier buckets and bins the rest", () => {
    const aValues = Array.from({ length: 20 }, (_, i) => 10000 + i * 1000);
    const result = distribution(aValues);
    expect(result).not.toBeNull();
    if (!result) return;
    // ceil(20 * 0.1) = 2 per end; core 12000 ... 27000 in 8 bins of 1875 ms.
    expect(result.aBars[0]).toEqual({ kind: "below", nFromMs: 12000, nCount: 2 });
    expect(result.aBars.at(-1)).toEqual({ kind: "above", nFromMs: 27000, nCount: 2 });
    const aBins = result.aBars.filter((b) => b.kind === "bin");
    expect(aBins).toHaveLength(8);
    expect(aBins.reduce((n, b) => n + b.nCount, 0)).toBe(16);
    expect(aBins[1]?.nFromMs).toBe(13875);
    expect(result.nMedianMs).toBe(19500);
  });
  it("handles equal times and an odd count", () => {
    const result = distribution([5000, 5000, 5000, 5000, 5000]);
    expect(result?.aBars.filter((b) => b.kind === "bin").map((b) => b.nCount)).toEqual([3, 0, 0, 0, 0]);
    expect(result?.nMedianMs).toBe(5000);
  });
});

describe("overview trend (Stats tab)", () => {
  const ao = (nSize: number) => ({ sLabel: `ao${nSize}`, bMean: false, nSize });
  const A_DEFAULT = [ao(5), ao(12), ao(100)];
  it("needs two non-DNF results", () => {
    expect(overviewTrend([1000, DNF], A_DEFAULT)).toBeNull();
    expect(overviewTrend([], A_DEFAULT)).toBeNull();
  });
  it("few solves: dots and best-single steps, no line", () => {
    const result = overviewTrend([12000, DNF, 11000, 13000, 10500], A_DEFAULT);
    expect(result?.nCount).toBe(5);
    expect(result?.aLines).toEqual([]);
    expect(result?.aDots.map((p) => p.nIndex)).toEqual([0, 2, 3, 4]);
    expect(result?.aSteps).toEqual([
      { nIndex: 0, nValue: 12000 },
      { nIndex: 2, nValue: 11000 },
      { nIndex: 4, nValue: 10500 },
      { nIndex: 4, nValue: 10500 },
    ]);
    // Range 10.5 .. 13 s: five 0.5 s steps.
    expect(result?.aTicks).toEqual([10500, 11000, 11500, 12000, 12500, 13000]);
  });
  it("one line per chosen window with two values, the three largest, drawn smallest first; mo is a plain mean", () => {
    const a24 = Array.from({ length: 24 }, (_, i) => 10000 + (i % 5) * 100);
    const result = overviewTrend(a24, A_DEFAULT);
    // ao100 has no value yet: only ao5 (20 points) and ao12 (13 points).
    expect(result?.aLines.map((l) => [l.sLabel, l.aPoints.length])).toEqual([["ao5", 20], ["ao12", 13]]);
    const aMo = overviewTrend([10000, 11000, 12000, 13000], [{ sLabel: "mo3", bMean: true, nSize: 3 }]);
    expect(aMo?.aLines[0]?.aPoints).toEqual([{ nIndex: 2, nValue: 11000 }, { nIndex: 3, nValue: 12000 }]);
    // The three largest windows win; a window without two values yet (ao100) leaves its place to a smaller one.
    const aFour = overviewTrend(a24, [ao(3), ao(5), ao(10), ao(12), ao(100)]);
    expect(aFour?.aLines.map((l) => l.sLabel)).toEqual(["ao5", "ao10", "ao12"]);
    // BLD: no windows, singles only.
    expect(overviewTrend(a24, [])?.aLines).toEqual([]);
  });
  it("thinned; axis cut at the 98th percentile, the largest line stays inside", () => {
    const aMany = Array.from({ length: 2000 }, (_, i) => (i < 10 ? 600_000 : 10000 + (i % 7) * 200));
    const result = overviewTrend(aMany, A_DEFAULT);
    expect(result?.aDots.length).toBeLessThanOrEqual(701);
    expect(result?.aDots[result.aDots.length - 1]?.nIndex).toBe(1999);
    const main = result?.aLines[result.aLines.length - 1];
    // 2000 solves: ao5 (up to 500) and ao12 (up to 1200) are hidden, ao100 stays.
    expect(result?.aLines.map((l) => l.sLabel)).toEqual(["ao100"]);
    // The largest window always stays, even when it is short.
    expect(overviewTrend(aMany, [ao(5), ao(12)])?.aLines.map((l) => l.sLabel)).toEqual(["ao12"]);
    expect(overviewTrend(aMany.slice(0, 1000), A_DEFAULT)?.aLines.map((l) => l.sLabel)).toEqual(["ao12", "ao100"]);
    expect(main?.sLabel).toBe("ao100");
    expect(main?.aPoints.length).toBeLessThanOrEqual(401);
    // The ten 10-minute outliers do not stretch the axis, but the ao100 line stays inside it.
    const nTop = result?.aTicks[result.aTicks.length - 1] ?? 0;
    expect(nTop).toBeLessThan(600_000);
    expect(Math.max(...(main?.aPoints ?? []).map((p) => p.nValue))).toBeLessThanOrEqual(nTop);
  });
});

describe("distribution bin labels", () => {
  it("adds a decimal only where whole seconds would repeat", () => {
    expect(formatBin(9876, 300)).toBe("9.8");
    expect(formatBin(11400, 2000)).toBe("11");
    expect(formatBin(11460, 300)).toBe("11.4");
    expect(formatBin(62340, 500)).toBe("1:02.3");
  });
});

describe("smoothPath and formatLegend", () => {
  it("builds a smoothed path", () => {
    expect(smoothPath([])).toBe("");
    expect(smoothPath([[0, 0]])).toBe("M0 0");
    expect(smoothPath([[0, 0], [10, 5]])).toBe("M0 0 L10 5");
    expect(smoothPath([[0, 0], [10, 10], [20, 0]])).toBe("M0 0 Q10 10 15 5 L20 0");
  });
  it("formats axis labels", () => {
    expect(formatLegend(9876)).toBe("9.8");
    expect(formatLegend(59400)).toBe("59");
    expect(formatLegend(72000)).toBe("1:12");
    expect(formatLegend(-5)).toBe("0.0");
  });
});

describe("detailed time trend helpers", () => {
  const p = (nValue: number, nRawMs = nValue) => ({ nValue, nRawMs });
  it("scales over finished solves with six ticks from top to bottom", () => {
    expect(trendScale([p(DNF, 0)])).toBeNull();
    expect(trendScale([p(10000), p(DNF, 30000), p(20000)])).toEqual({ nMin: 10000, nMax: 20000, aTicks: [20000, 18000, 16000, 14000, 12000, 10000] });
  });
  it("places DNFs at their raw time (clamped) or at the top", () => {
    const scale = trendScale([p(10000), p(20000)]) as NonNullable<ReturnType<typeof trendScale>>;
    expect(trendY(p(10000), scale)).toBe(1);
    expect(trendY(p(20000), scale)).toBe(0);
    expect(trendY(p(DNF, 15000), scale)).toBe(0.5);
    expect(trendY(p(DNF, 99000), scale)).toBe(0);
    expect(trendY(p(DNF, 0), scale)).toBe(0);
    expect(trendY(p(5), { nMin: 5, nMax: 5, aTicks: [] })).toBe(0.5);
  });
  it("finds the nearest point, the visible range and zoom steps", () => {
    expect(nearestTrendIndex(44, 30, 10)).toBe(1);
    expect(nearestTrendIndex(46, 30, 10)).toBe(2);
    expect(nearestTrendIndex(-5, 30, 10)).toBe(0);
    expect(nearestTrendIndex(9999, 30, 10)).toBe(9);
    expect(visibleTrendRange(3000, 300, 30, 20000, 100)).toEqual({ nStart: 0, nEnd: 210 });
    expect(visibleTrendRange(300000, 300, 30, 20000, 100)).toEqual({ nStart: 9900, nEnd: 10110 });
    expect(visibleTrendRange(0, 300, 30, 5)).toEqual({ nStart: 0, nEnd: 4 });
    expect(zoomTrendInterval(30, true)).toBe(45);
    expect(zoomTrendInterval(30, false)).toBe(15);
    expect(zoomTrendInterval(90, true)).toBe(100);
    expect(zoomTrendInterval(3, false)).toBe(2);
  });
});

describe("monotonePath", () => {
  /** Numbers of an SVG path, as [x, y] pairs. */
  const pairs = (sPath: string) => {
    const a = (sPath.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    return Array.from({ length: a.length / 2 }, (_, i) => [a[2 * i] as number, a[2 * i + 1] as number]);
  };
  it("passes through every point and never leaves the range of its two neighbours", () => {
    const aPoints = [[0, 50], [10, 20], [20, 20], [30, 80], [40, 70]] as const;
    const sPath = monotonePath(aPoints);
    const aPairs = pairs(sPath);
    // M + one C (3 pairs) per segment; the end point of each segment is the next data point.
    expect(aPairs).toHaveLength(1 + 3 * 4);
    for (let i = 0; i < 4; i++) {
      expect(aPairs[3 * (i + 1)]).toEqual([...(aPoints[i + 1] as readonly number[])]);
      const [c1, c2] = [aPairs[3 * i + 1], aPairs[3 * i + 2]] as [number[], number[]];
      const nLo = Math.min((aPoints[i] as readonly number[])[1] as number, (aPoints[i + 1] as readonly number[])[1] as number);
      const nHi = Math.max((aPoints[i] as readonly number[])[1] as number, (aPoints[i + 1] as readonly number[])[1] as number);
      for (const c of [c1, c2]) expect((c[1] as number) >= nLo - 1e-9 && (c[1] as number) <= nHi + 1e-9).toBe(true);
    }
  });
  it("handles empty and single points", () => {
    expect(monotonePath([])).toBe("");
    expect(monotonePath([[1, 2]])).toBe("M1 2");
  });
});
