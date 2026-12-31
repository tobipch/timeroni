import { describe, expect, it } from "vitest";
import type { Session, Solve } from "@/lib/db/schema";
import { heatByRank, longestPracticeStreak, summarizeDays, yearHeatmapKeys } from "@/lib/stats/daily";
import { accountOverview, countMoves, formatLongTime } from "@/lib/stats/overview";
import { currentStreak, longestSubMeanStreak, longestSuccessStreak } from "@/lib/stats/streak";

let nId = 0;
const at = (nYear: number, nMonth: number, nDay: number, nHour = 12, nMinute = 0) => new Date(nYear, nMonth - 1, nDay, nHour, nMinute).getTime();
const solve = (timeMs: number, createdAt: number, more: Partial<Solve> = {}): Solve => ({
  id: `s${nId++}`, sessionId: "a", timeMs, penalty: "none", scramble: "R U R' U'", event: "333", createdAt, updatedAt: createdAt, deleted: false, ...more,
});
const sessions: Pick<Session, "id" | "name" | "type">[] = [
  { id: "a", name: "Main", type: "standard" },
  { id: "b", name: "Blind", type: "standard" },
  { id: "c", name: "Comp", type: "compsim" },
  { id: "t", name: "Timer", type: "timeronly" },
];
const N_NOW = at(2026, 12, 26, 18);
const overview = (a: Solve[], nDayStart = 0) => accountOverview(a, sessions, nDayStart, N_NOW);

describe("longest flames", () => {
  it("is the highest number the badge ever showed", () => {
    // A fixed pseudo-random row with a falling trend, some +2 and DNF: compared with the badge at every solve.
    let nSeed = 7;
    const random = () => (nSeed = (nSeed * 16807) % 2147483647) / 2147483647;
    const a = Array.from({ length: 400 }, (_, i) => {
      const n = random();
      return solve(Math.round(20000 - i * 12 + random() * 5000), i, { penalty: n < 0.03 ? "dnf" : n < 0.08 ? "plus2" : "none" });
    });
    const aShown = a.map((_, i) => currentStreak(a.slice(0, i + 1).reverse(), false).nLength);
    // It grows by one or ends, it never shrinks.
    aShown.forEach((n, i) => expect([0, (aShown[i - 1] ?? 0) + 1]).toContain(n));
    const nMax = Math.max(...aShown);
    expect(nMax).toBeGreaterThan(5);
    expect(longestSubMeanStreak(a)).toEqual({ nLength: nMax, nIndex: aShown.indexOf(nMax) });
  });

  it("keeps earlier solves that a falling mean overtakes", () => {
    // 20, 14 (mean 17), 5 (mean 13): the 14 was under the mean of its moment and stays in.
    expect(longestSubMeanStreak([20000, 14000, 5000].map((n, i) => solve(n, i)))).toEqual({ nLength: 2, nIndex: 2 });
    expect(longestSubMeanStreak([])).toEqual({ nLength: 0, nIndex: -1 });
    expect(longestSubMeanStreak([solve(1000, 0, { penalty: "dnf" })]).nLength).toBe(0);
  });

  it("BLD counts successes", () => {
    const a = ["none", "none", "dnf", "plus2", "none", "none", "dnf"].map((penalty, i) => solve(60000, i, { penalty: penalty as Solve["penalty"] }));
    expect(longestSuccessStreak(a)).toEqual({ nLength: 3, nIndex: 5 });
  });

  it("names the session; comp sim has none, BLD sessions count apart", () => {
    const o = overview([
      ...[20000, 10000, 10000, 9000].map((n, i) => solve(n, at(2026, 1, 1, 10, i))),
      ...[60000, 50000].map((n, i) => solve(n, at(2026, 1, 2, 10, i), { sessionId: "b", event: "333bf" })),
      ...[30000, 9000, 9000, 9000, 9000, 9000].map((n, i) => solve(n, at(2026, 1, 3, 10, i), { sessionId: "c", roundId: "r1" })),
      solve(3000, at(2026, 1, 4), { sessionId: "gone" }),
    ]);
    expect(o.flames).toEqual({ nLength: 3, nAt: at(2026, 1, 1, 10, 3), sSession: "Main", event: "333" });
    expect(o.bldFlames).toMatchObject({ nLength: 2, sSession: "Blind", event: "333bf" });
    expect(overview([solve(9000, 5), solve(8000, 6, { sessionId: "gone" }), solve(7000, 7, { sessionId: "gone" })]).flames).toMatchObject({ nLength: 1, sSession: "" });
  });
});

describe("days", () => {
  it("longest practice streak: the latest of equal ones", () => {
    const days = (...a: number[]) => summarizeDays(a.map((n) => solve(1000, at(2026, 3, n))), 0);
    expect(longestPracticeStreak(days(1, 2, 3, 5, 6, 7, 9))).toEqual({ nDays: 3, sEnd: "2026-03-07" });
    expect(longestPracticeStreak(days())).toEqual({ nDays: 0, sEnd: "" });
  });

  it("year heatmap: Monday first, nothing after today", () => {
    const aKeys = yearHeatmapKeys(2026, "2026-01-03");
    // 1 January 2026 is a Thursday.
    expect(aKeys.slice(0, 7)).toEqual([null, null, null, "2026-01-01", "2026-01-02", "2026-01-03", null]);
    expect(aKeys).toHaveLength(3 + 365);
    expect(yearHeatmapKeys(2024, "2026-01-03").filter(Boolean)).toHaveLength(366);
  });

  it("shades by rank, so one huge day leaves the others visible", () => {
    const level = heatByRank([0, 5, 10, 20, 30, 40, 1000]);
    expect([0, 1, 5, 10, 20, 30, 40, 1000].map(level)).toEqual([0, 1, 1, 2, 2, 3, 3, 4]);
    expect(heatByRank([])(3)).toBe(4);
  });
});

describe("account overview", () => {
  it("has empty values without solves", () => {
    const o = overview([]);
    expect(o).toMatchObject({ nCount: 0, nSolvingMs: 0, nMoves: 0, nThisYear: 0, nFirstAt: null, sToday: "2026-12-26", nStreakDays: 0, aEvents: [], flames: null, bldFlames: null });
    expect(o.facts).toEqual({ favourite: null, biggestDay: null, nNearMisses: 0, longestWait: null, nPlus2: 0, weekday: null });
    expect(o.aHours).toHaveLength(24);
  });

  it("sums all sessions; Timer Only belongs to no event", () => {
    const o = overview([
      solve(12000, at(2025, 5, 1)),
      solve(10000, at(2026, 12, 25), { penalty: "plus2" }),
      solve(8000, at(2026, 12, 26)),
      solve(60000, at(2026, 12, 26, 13), { sessionId: "t", scramble: "" }),
    ]);
    expect(o).toMatchObject({ nCount: 4, nSolvingMs: 90000, nMoves: 12, nThisYear: 3, nFirstAt: at(2025, 5, 1), nStreakDays: 2, longestDays: { nDays: 2, sEnd: "2026-12-26" } });
    expect(o.aEvents.map((e) => [e.event, e.nCount])).toEqual([["333", 3]]);
    expect(o.aHours[12]?.nCount).toBe(3);
    expect(o.facts.nPlus2).toBe(1);
    expect(o.facts.biggestDay).toEqual({ sKey: "2026-12-26", nCount: 2 });
  });

  it("bests: per session, without practice scrambles and DNFs", () => {
    const a = [20000, 16000, 14000, 13000, 12000, 11000].map((n, i) => solve(n, at(2026, 1, 1, 10, i)));
    const [event] = overview([
      ...a,
      solve(2000, at(2026, 2, 1), { scrambleType: "pll" }),
      solve(1000, at(2026, 2, 2), { penalty: "dnf" }),
      solve(9500, at(2026, 2, 3), { sessionId: "c", roundId: "r1" }),
    ]).aEvents;
    expect(event).toMatchObject({ event: "333", nCount: 9, nFirstAt: at(2026, 1, 1, 10), nRecent: 8 });
    expect(event?.best?.timeMs).toBe(9500);
    // Both ao5 windows of "Main" (16 ... 11 and 14 ... 11 with the DNF) count 12, 13 and 14.
    expect(event?.aAverages).toEqual([{ sLabel: "ao5", nMs: 13000 }, { sLabel: "ao12", nMs: null }, { sLabel: "ao100", nMs: null }]);
    expect(event?.aPbs.map((p) => p.nMs)).toEqual([20000, 16000, 14000, 13000, 12000, 11000, 9500]);
    expect(event?.aMonthMeans.map((m) => Math.round(m.nMs))).toEqual([14333, 9500]);
    expect(event?.aWcaSingles).toHaveLength(7);
    // Sub 25 was never a barrier (the first solve was under it).
    expect(event?.aBarriers.map((b) => b.nMs / 1000)).toEqual([10, 12, 15, 20]);
    expect(event?.aBarriers[1]).toEqual({ nMs: 12000, nFirstAt: at(2026, 1, 1, 10, 5), nShare: 2 / 8 });
  });

  it("events with means, move counts and cubes", () => {
    const o = overview([
      ...[30000, 28000, 29000].map((n, i) => solve(n, at(2026, 1, 1, 10, i), { event: "333fm" })),
      solve(3000000, at(2026, 1, 2), { event: "333mbf", multi: { solved: 5, attempted: 8 } }),
      solve(3000000, at(2026, 1, 3), { event: "333mbf", multi: { solved: 7, attempted: 8 } }),
      solve(9000, at(2026, 1, 4), { event: "222", penalty: "dnf" }),
    ]);
    const fmc = o.aEvents.find((e) => e.event === "333fm");
    expect(fmc?.aAverages[0]).toEqual({ sLabel: "mo3", nMs: 29000 });
    expect(fmc?.aBarriers).toEqual([]);
    expect(o.aEvents.find((e) => e.event === "333mbf")?.best?.multi?.solved).toBe(7);
    expect(o.aEvents.find((e) => e.event === "222")).toMatchObject({ best: null, aBarriers: [], aPbs: [], aMonthMeans: [] });
    expect(overview([solve(60000, 1, { event: "333mbf", penalty: "dnf", multi: { solved: 1, attempted: 2 } })]).aEvents[0]?.best).toBeNull();
  });

  it("speed by hour and weekday against the mean of the month", () => {
    // 40 slow solves on Monday mornings, 40 fast ones on Tuesday evenings of the same month.
    const o = overview([
      ...Array.from({ length: 40 }, (_, i) => solve(11000, at(2026, 6, 1, 9, i))),
      ...Array.from({ length: 40 }, (_, i) => solve(9000, at(2026, 6, 2, 20, i))),
      solve(0, at(2026, 7, 1), { event: "222" }),
    ]);
    expect(o.aHours[9]).toEqual({ nCount: 40, nSpeed: expect.closeTo(10, 6) as number });
    expect(o.aHours[20]?.nSpeed).toBeCloseTo(-10, 6);
    expect(o.aHours[12]).toEqual({ nCount: 1, nSpeed: null });
    expect(o.facts.weekday).toEqual({ nDay: 2, nFaster: expect.closeTo(10, 6) as number });
    expect(o.facts.favourite).toEqual({ nMs: 11000, nTimes: 40, event: "333" });
    expect(o.facts.longestWait).toEqual({ nSolves: 40, nMs: 9000, event: "333" });
  });

  it("near misses: slower than the best by less than 0.1 s, from the sixth solve on", () => {
    const a = [10000, 10050, 10050, 10050, 10050, 10050, 10099, 10100, 10000, 9990].map((n, i) => solve(n, at(2026, 1, 1, 10, i)));
    expect(overview(a).facts.nNearMisses).toBe(2);
  });
});

describe("texts", () => {
  it("counts the moves of every notation", () => {
    expect(countMoves("")).toBe(0);
    expect(countMoves("R2 U' Fw  D\nL")).toBe(5);
    expect(countMoves("(1,0)/ (3,-3)/ (0,2)")).toBe(5);
    expect(countMoves("UR5+ DR2- ALL3+ y2 U1-")).toBe(5);
    expect(countMoves("2x2: R U\n3x3 #1: F\nSquare-1: (1,0)/ (3,3)/")).toBe(7);
  });

  it("formats long times", () => {
    expect([0, 59_000, 42 * 60_000, 18 * 3_600_000 + 5 * 60_000, 114 * 3_600_000].map(formatLongTime)).toEqual(["0 min", "<1 min", "42 min", "18 h 5 min", "4 d 18 h"]);
  });
});
