import { describe, expect, it } from "vitest";
import { DNF } from "@/lib/stats/average";
import { distribution, formatLegend, monotonePath, nearestTrendIndex, smoothPath, trend, trendScale, trendY, visibleTrendRange, windowEntries, zoomTrendInterval } from "@/lib/stats/charts";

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

describe("trend", () => {
  it("uses the last N singles without DNFs and five ticks", () => {
    expect(trend([1000, DNF], 10)).toBeNull();
    const result = trend([9000, DNF, 13000, 11000, 15000], 3);
    expect(result?.aValues).toEqual([13000, 11000, 15000]);
    expect(result?.aTicks).toEqual([11000, 12000, 13000, 14000, 15000]);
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
