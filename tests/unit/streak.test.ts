import { describe, expect, it } from "vitest";
import type { Solve } from "@/lib/db/schema";
import { currentStreak, longestSubMeanStreak, streakTier } from "@/lib/stats/streak";

let nId = 0;
const solve = (timeMs: number, penalty: Solve["penalty"] = "none"): Solve =>
  ({ id: `s${nId++}`, sessionId: "x", timeMs, penalty, scramble: "", event: "333", createdAt: 0, updatedAt: 0, deleted: false }) as Solve;

const length = (solvesNewestFirst: Solve[], bBld: boolean) => currentStreak(solvesNewestFirst, bBld).nLength;

describe("streaks", () => {
  it("counts the newest solves faster than the mean, also just under it", () => {
    // Newest first; means 16, 15, 13.33, 12.49, 11.79, 11.33: all but the first are under the mean of their moment.
    const a = [solve(9000), solve(9000), solve(9950), solve(10000), solve(14000), solve(16000)];
    expect(currentStreak(a, false)).toEqual({ nLength: 5, nMeanMs: 67950 / 6 });
    // 12, 10, then 10.95 (mean 10.983): within 1 % under it (grey in the bars) keeps the streak alive, exactly the mean breaks it.
    expect(length([solve(10950), solve(10000), solve(12000)], false)).toBe(2);
    expect(currentStreak([solve(11000), solve(10000), solve(12000)], false)).toEqual({ nLength: 0, nMeanMs: null });
  });

  it("judges each solve once, so a faster solve never shortens it", () => {
    // 20, 14 (mean 17), 5 (mean now 13, the 14 is no longer under it): still 2.
    const a = [solve(5000), solve(14000), solve(20000)];
    expect(currentStreak(a, false)).toEqual({ nLength: 2, nMeanMs: 13000 });
    // 16 is under the 17 of the start, but not under the mean of now (13.75): it ends the streak.
    expect(length([solve(16000), ...a], false)).toBe(0);
    // So does 17 (mean 14); then 9 (mean 13) starts the next one.
    expect(length([solve(17000), ...a], false)).toBe(0);
    expect(currentStreak([solve(9000), solve(17000), ...a], false)).toEqual({ nLength: 1, nMeanMs: 13000 });
  });

  it("ends in a session that keeps improving", () => {
    // 100, 60, then around 40: 45 is far under the mean at the start (80), but not under the mean of its moment.
    const aOldestFirst = [100000, 60000, ...Array.from({ length: 600 }, (_, i) => (i % 10 === 9 ? 45000 : 40000))];
    const { nLength, nIndex } = longestSubMeanStreak(aOldestFirst.map((n) => solve(n)));
    expect(nLength).toBeLessThan(30);
    expect(nIndex).toBeLessThan(30);
  });

  it("+2 counts with its penalty, a DNF breaks the streak", () => {
    expect(length([solve(8000), solve(8000, "dnf"), solve(8000)], false)).toBe(0);
    // Mean of 9000+2000, 8000, 20000 = 13000: both of the newest are faster.
    expect(length([solve(9000, "plus2"), solve(8000), solve(20000)], false)).toBe(2);
  });

  it("BLD counts successes in a row", () => {
    expect(length([solve(60000), solve(90000, "plus2"), solve(50000, "dnf"), solve(40000)], true)).toBe(2);
    expect(length([], true)).toBe(0);
    expect(length([], false)).toBe(0);
  });

  it("a new tier every 3, diamond (10) from 30", () => {
    expect([0, 2, 3, 5, 6, 9, 12, 27, 29, 30, 99].map(streakTier)).toEqual([0, 0, 1, 1, 2, 3, 4, 9, 9, 10, 10]);
  });
});
