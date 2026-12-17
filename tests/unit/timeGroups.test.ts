import { describe, expect, it } from "vitest";
import { DNF } from "@/lib/stats/average";
import {
  bucketLabel,
  bucketWidthMs,
  fasterThanPercent,
  groupByDay,
  groupByTime,
  groupMarks,
  dateMarks,
  monthMarks,
  weekMarks,
  prRankCount,
  prRanks,
} from "@/lib/stats/timeGroups";

describe("prRankCount", () => {
  it("shows no ranks below 5 solves, then one per 50, at most 10", () => {
    expect(prRankCount(0)).toBe(0);
    expect(prRankCount(4)).toBe(0);
    expect(prRankCount(5)).toBe(1);
    expect(prRankCount(99)).toBe(1);
    expect(prRankCount(100)).toBe(2);
    expect(prRankCount(480)).toBe(9);
    expect(prRankCount(20_000)).toBe(10);
  });
});

describe("prRanks", () => {
  it("ranks the fastest singles, skips DNFs, ties by position", () => {
    const aValues = Array.from({ length: 100 }, (_, i) => 20_000 + i);
    aValues[10] = 9000;
    aValues[20] = DNF;
    aValues[30] = 9000;
    const m = prRanks(aValues.map((n, i) => ({ n, i })), (e) => e.n);
    const aRanked = [...m.entries()].map(([e, nRank]) => [e.i, nRank]);
    expect(aRanked).toEqual([
      [10, 1],
      [30, 2],
    ]);
  });

  it("gives nothing with fewer than 5 solves", () => {
    expect(prRanks([1, 2, 3, 4], (n) => n).size).toBe(0);
  });
});

describe("groupByDay", () => {
  const nNow = new Date(2026, 11, 17, 14, 0).getTime();
  const at = (nDay: number, nHour: number) => new Date(2026, 11, nDay, nHour).getTime();

  it("labels today, yesterday and older days, keeping the order", () => {
    const aItems = [at(17, 13), at(17, 9), at(16, 22), at(14, 10), at(14, 9)];
    const aGroups = groupByDay(aItems, (n) => n, 0, nNow);
    expect(aGroups.map((g) => [g.sLabel, g.items.length])).toEqual([
      ["Today", 2],
      ["Yesterday", 1],
      ["Mon 14 Dec", 2],
    ]);
  });

  it("names yesterday right in the first hour after a DST change", () => {
    const sTz = process.env.TZ;
    process.env.TZ = "Europe/Zurich";
    try {
      // Monday 30 March 2026, 00:30: the Sunday before had only 23 hours (clocks went forward).
      const nMonday = new Date(2026, 2, 30, 0, 30).getTime();
      const aGroups = groupByDay([new Date(2026, 2, 29, 12).getTime()], (n) => n, 0, nMonday);
      expect(aGroups.map((g) => g.sLabel)).toEqual(["Yesterday"]);
    } finally {
      if (sTz === undefined) delete process.env.TZ;
      else process.env.TZ = sTz;
    }
  });

  it("respects the day start hour and adds the year for other years", () => {
    const aGroups = groupByDay([at(17, 2), new Date(2025, 0, 5, 12).getTime()], (n) => n, 4, nNow);
    expect(aGroups[0]?.sLabel).toBe("Yesterday");
    expect(aGroups[1]?.sLabel).toBe("Sun 5 Jan 2025");
  });
});

describe("groupByTime", () => {
  it("uses whole seconds for fast times and puts DNFs in their own group", () => {
    const aGroups = groupByTime([8964, 9120, 9402, 10_212, DNF], (n) => n);
    expect(aGroups.map((g) => [g.sLabel, g.items.length])).toEqual([
      ["8 s", 1],
      ["9 s", 2],
      ["10 s", 1],
      ["DNF", 1],
    ]);
  });

  it("uses wider ranges for slow events", () => {
    expect(bucketWidthMs([30_000, 35_000])).toBe(5000);
    expect(bucketWidthMs([90_000])).toBe(10_000);
    expect(bucketWidthMs([400_000])).toBe(60_000);
    expect(bucketWidthMs([DNF])).toBe(1000);
    expect(bucketLabel(35_000, 5000)).toBe("35-40 s");
    expect(bucketLabel(90_000, 10_000)).toBe("1:30-1:40");
    expect(bucketLabel(55_000, 5000)).toBe("55-60 s");
  });

  it("makes one mark per group", () => {
    const aGroups = groupByTime([9000, 10_000], (n) => n);
    expect(groupMarks(aGroups)).toEqual([
      { sShort: "9 s", sLong: "9 s", nCount: 1, nGroup: 0 },
      { sShort: "10 s", sLong: "10 s", nCount: 1, nGroup: 1 },
    ]);
    const aWide = groupByTime([95_000, 101_000, 152_000], (n) => n);
    expect(groupMarks(aWide).map((m) => [m.sShort, m.sLong])).toEqual([
      ["1:30", "1:30-1:40"],
      ["1:40", "1:40-1:50"],
      ["2:30", "2:30-2:40"],
    ]);
  });
});

describe("monthMarks", () => {
  it("marks each month with its count and shows the year where it changes", () => {
    const nNow = new Date(2026, 11, 17).getTime();
    const aItems = [new Date(2026, 11, 17), new Date(2026, 11, 2), new Date(2026, 10, 20), new Date(2025, 11, 1), new Date(2025, 10, 1)].map((d) => d.getTime());
    const aGroups = groupByDay(aItems, (n) => n, 0, nNow);
    expect(monthMarks(aGroups, (n) => n, nNow)).toEqual([
      { sShort: "Dec", sLong: "December 2026", nCount: 2, nGroup: 0 },
      { sShort: "Nov", sLong: "November 2026", nCount: 1, nGroup: 2 },
      { sShort: "2025", sLong: "December 2025", nCount: 1, nGroup: 3 },
      { sShort: "Nov", sLong: "November 2025", nCount: 1, nGroup: 4 },
    ]);
  });
});

describe("weekMarks", () => {
  it("marks ISO calendar weeks with their date range", () => {
    const nNow = new Date(2026, 11, 17).getTime();
    // 17 Dec 2026 is in week 51; 31 Dec 2026 - 3 Jan 2027 is week 53 of 2026; 4 Jan 2027 starts week 1.
    const aItems = [new Date(2027, 0, 4), new Date(2027, 0, 2), new Date(2026, 11, 31), new Date(2026, 11, 17), new Date(2026, 11, 14)].map((d) => d.getTime());
    const aGroups = groupByDay(aItems, (n) => n, 0, nNow);
    expect(weekMarks(aGroups, (n) => n)).toEqual([
      { sShort: "W1", sLong: "Week 1, 4-10 Jan", nCount: 1, nGroup: 0 },
      { sShort: "W53", sLong: "Week 53, 28 Dec-3 Jan", nCount: 2, nGroup: 1 },
      { sShort: "W51", sLong: "Week 51, 14-20 Dec", nCount: 2, nGroup: 3 },
    ]);
  });
});

describe("dateMarks", () => {
  const nNow = new Date(2026, 11, 17).getTime();
  const marks = (aDates: Date[]) => {
    const aItems = aDates.map((d) => d.getTime());
    return dateMarks(groupByDay(aItems, (n) => n, 0, nNow), (n) => n, nNow).map((m) => m.sShort);
  };
  it("uses months from 3 months on", () => {
    expect(marks([new Date(2026, 11, 1), new Date(2026, 10, 1), new Date(2026, 9, 1)])).toEqual(["Dec", "Nov", "Oct"]);
  });
  it("falls back to weeks, and to nothing below 3 weeks", () => {
    expect(marks([new Date(2026, 11, 17), new Date(2026, 11, 10), new Date(2026, 10, 30)])).toEqual(["W51", "W50", "W49"]);
    expect(marks([new Date(2026, 11, 17), new Date(2026, 11, 10)])).toEqual([]);
  });
});

describe("fasterThanPercent", () => {
  it("counts the slower other solves", () => {
    expect(fasterThanPercent(10, [10, 11, 12, 9, 13])).toBe(75);
    expect(fasterThanPercent(DNF, [1, 2])).toBeNull();
    expect(fasterThanPercent(5, [5])).toBeNull();
  });
});
