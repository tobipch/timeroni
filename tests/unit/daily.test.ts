import { describe, expect, it } from "vitest";
import { DNF } from "@/lib/stats/average";
import { bestWindow, dayBars, dayKey, dayStartMs, heatLevel, heatmapKeys, practiceStreak, shiftKey, summarizeDays, weekdayOf, type DailySolve } from "@/lib/stats/daily";

const at = (nDay: number, nHour: number, nMinute = 0) => new Date(2026, 11, nDay, nHour, nMinute).getTime();
const solve = (createdAt: number, timeMs: number, penalty: DailySolve["penalty"] = "none"): DailySolve => ({ createdAt, timeMs, penalty });

describe("daily stats", () => {
  it("assigns moments to days, also with a later day start", () => {
    expect(dayKey(at(4, 0, 30), 0)).toBe("2026-12-04");
    expect(dayKey(at(4, 0, 30), 2)).toBe("2026-12-03");
    expect(dayKey(at(4, 2), 2)).toBe("2026-12-04");
    expect(dayStartMs(at(4, 15), 0)).toBe(at(4, 0));
    expect(dayStartMs(at(4, 1), 3)).toBe(at(3, 3));
    expect(dayStartMs(at(4, 5), 3)).toBe(at(4, 3));
  });

  it("moves date keys by days across months and years and knows weekdays", () => {
    expect(shiftKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftKey("2026-03-01", -1)).toBe("2026-02-28");
    expect(weekdayOf("2026-12-07")).toBe(0);
    expect(weekdayOf("2026-12-06")).toBe(6);
  });

  it("finds the best window and ignores DNF windows unless nothing else exists", () => {
    expect(bestWindow([1000, 2000, 3000], 5)).toBeNull();
    expect(bestWindow([DNF, DNF, 1000], 3)).toBeNull();
    expect(bestWindow([DNF, DNF, 1000, 2000, 3000], 3)).toBe(2000);
    expect(bestWindow([5000, 4000, 3000, 2000, 1000, DNF], 3)).toBe(2000);
    expect(bestWindow([1000, 2000, 3000, 4000, 5000], 5)).toBe(3000);
  });

  it("summarises each day", () => {
    const aSolves = [
      solve(at(4, 10, 5), 10000),
      solve(at(4, 10), 12000, "plus2"),
      solve(at(4, 10, 10), 9000, "dnf"),
      solve(at(4, 10, 15), 11000),
      solve(at(4, 10, 20), 13000),
      solve(at(3, 23), 20000),
    ];
    const mDays = summarizeDays(aSolves, 0);
    expect([...mDays.keys()]).toEqual(["2026-12-03", "2026-12-04"]);
    const today = mDays.get("2026-12-04");
    expect(today).toMatchObject({ nCount: 5, nBestMs: 10000, nBestAo12Ms: null, nSolvingMs: 55000 });
    expect(today?.nMeanMs).toBe((14000 + 10000 + 11000 + 13000) / 4);
    // 14000 10000 DNF 11000 13000: trim DNF and 10000 -> (14000 + 11000 + 13000) / 3
    expect(today?.nBestAo5Ms).toBe(38000 / 3);
    expect(summarizeDays([solve(at(4, 10), 1000, "dnf")], 0).get("2026-12-04")).toMatchObject({ nBestMs: null, nMeanMs: null });
    // FMC results are move counts: no solving time.
    expect(summarizeDays([{ ...solve(at(4, 10), 30_000), event: "333fm" }, solve(at(4, 11), 1000)], 0).get("2026-12-04")?.nSolvingMs).toBe(1000);
  });

  it("counts the practice streak up to today or yesterday", () => {
    const mDays = summarizeDays([solve(at(1, 9), 1000), solve(at(2, 9), 1000), solve(at(3, 9), 1000)], 0);
    expect(practiceStreak(mDays, "2026-12-03")).toBe(3);
    expect(practiceStreak(mDays, "2026-12-04")).toBe(3);
    expect(practiceStreak(mDays, "2026-12-05")).toBe(0);
  });

  it("lays out the heatmap Monday to Sunday ending in today's week", () => {
    const aKeys = heatmapKeys("2026-12-04", 2);
    expect(aKeys).toHaveLength(14);
    expect(aKeys[0]).toBe("2026-11-23");
    expect(aKeys[11]).toBe("2026-12-04");
    expect(aKeys.slice(12)).toEqual([null, null]);
  });

  it("shades counts in four levels", () => {
    expect(heatLevel(0, 10)).toBe(0);
    expect(heatLevel(3, 0)).toBe(0);
    expect(heatLevel(1, 100)).toBe(1);
    expect(heatLevel(50, 100)).toBe(2);
    expect(heatLevel(100, 100)).toBe(4);
  });
});

describe("summarizeDays day keys", () => {
  it("groups exactly as dayKey, also across time zones with DST changes", () => {
    const nStart = new Date(2026, 2, 20).getTime();
    const aSolves: DailySolve[] = Array.from({ length: 4000 }, (_, i) => ({ timeMs: 9000, penalty: "none", createdAt: nStart + i * 977_311 }));
    for (const nHour of [0, 3, 6]) {
      const mDays = summarizeDays(aSolves, nHour);
      const mExpected = new Map<string, number>();
      for (const s of aSolves) mExpected.set(dayKey(s.createdAt, nHour), (mExpected.get(dayKey(s.createdAt, nHour)) ?? 0) + 1);
      expect([...mDays].map(([k, d]) => [k, d.nCount])).toEqual([...mExpected]);
    }
  });
});

describe("bestWindow equals the naive search", () => {
  it("for random days with DNFs", async () => {
    const fc = (await import("fast-check")).default;
    const { averageOfValues } = await import("@/lib/stats/average");
    const naive = (aValues: number[], nSize: number) => {
      let nBest: number | null = null;
      for (let i = 0; i + nSize <= aValues.length; i++) {
        const nAvg = averageOfValues(aValues.slice(i, i + nSize));
        if (nAvg === null) continue;
        if (nBest === null || nBest === DNF || (nAvg !== DNF && nAvg < nBest)) nBest = nAvg;
      }
      return nBest === DNF ? null : nBest;
    };
    const arbValue = fc.oneof({ weight: 8, arbitrary: fc.integer({ min: 1, max: 99_999 }) }, { weight: 1, arbitrary: fc.constant(DNF) });
    fc.assert(
      fc.property(fc.array(arbValue, { maxLength: 60 }), fc.constantFrom(3, 5, 12), (aValues, nSize) => {
        expect(bestWindow(aValues, nSize)).toBe(naive(aValues, nSize));
      }),
      { numRuns: 300 },
    );
  });
});

describe("dayBars", () => {
  const at = (sDay: string, nHour: number) => {
    const [y, m, d] = sDay.split("-").map(Number) as [number, number, number];
    return new Date(y, m - 1, d, nHour).getTime();
  };
  const solve = (timeMs: number, createdAt: number, penalty: "none" | "plus2" | "dnf" = "none"): DailySolve => ({ timeMs, penalty, createdAt });

  it("marks the day's solves against the 30 days before, oldest first", () => {
    const aSolves = [
      solve(12000, at("2026-12-01", 10)),
      solve(14000, at("2026-12-10", 10)),
      // 40 days before: not part of the reference.
      solve(5000, at("2026-11-10", 10)),
      solve(15000, at("2026-12-20", 12)),
      solve(11000, at("2026-12-20", 11)),
      solve(10000, at("2026-12-20", 13), "dnf"),
      // The next day (day starts at 4 h): not shown.
      solve(9000, at("2026-12-21", 5)),
    ];
    const { aBars, nBaseMs } = dayBars(aSolves, "2026-12-20", 4);
    expect(nBaseMs).toBe(13000);
    expect(aBars).toEqual([
      { nHeight: 0.15, bFast: true, bDnf: false },
      { nHeight: 1, bFast: false, bDnf: false },
      { nHeight: 1, bFast: false, bDnf: true },
    ]);
  });

  it("uses the day's own mean without earlier solves; one solve is a middle bar", () => {
    expect(dayBars([solve(12000, at("2026-12-20", 10))], "2026-12-20", 0)).toEqual({ aBars: [{ nHeight: 0.6, bFast: true, bDnf: false }], nBaseMs: 12000 });
    expect(dayBars([], "2026-12-20", 0)).toEqual({ aBars: [], nBaseMs: null });
  });
});
