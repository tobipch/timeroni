import { describe, expect, it } from "vitest";
import type { Solve } from "@/lib/db/schema";
import { currentStreak, streakTier } from "@/lib/stats/streak";

let nId = 0;
const solve = (timeMs: number, penalty: Solve["penalty"] = "none"): Solve =>
  ({ id: `s${nId++}`, sessionId: "x", timeMs, penalty, scramble: "", event: "333", createdAt: 0, updatedAt: 0, deleted: false }) as Solve;

const length = (solvesNewestFirst: Solve[], bBld: boolean) => currentStreak(solvesNewestFirst, bBld).nLength;

describe("streaks", () => {
  it("counts the newest solves faster than the mean, also just under it", () => {
    // Newest first. 16, 14 (mean 15) starts at 1, then everything under 15 counts.
    const a = [solve(9000), solve(9000), solve(9950), solve(10000), solve(14000), solve(16000)];
    expect(currentStreak(a, false)).toEqual({ nLength: 5, nMeanMs: 15000 });
    // 12, 10 (mean 11): within 1 % under it (grey in the bars) keeps the streak alive, exactly the mean breaks it.
    expect(length([solve(10950), solve(10000), solve(12000)], false)).toBe(2);
    expect(currentStreak([solve(11000), solve(10000), solve(12000)], false)).toEqual({ nLength: 0, nMeanMs: null });
  });

  it("keeps the mean from its start, so a faster solve never shortens it", () => {
    // 20, 14 (mean 17), 5 (mean now 13, the 14 is no longer under it): still 2, and 16 makes it 3.
    const a = [solve(5000), solve(14000), solve(20000)];
    expect(currentStreak(a, false)).toEqual({ nLength: 2, nMeanMs: 17000 });
    expect(length([solve(16000), ...a], false)).toBe(3);
    // 17 ends it; the next streak takes the mean of its own start: (20 + 14 + 5 + 17 + 9) / 5.
    expect(length([solve(17000), ...a], false)).toBe(0);
    expect(currentStreak([solve(9000), solve(17000), ...a], false)).toEqual({ nLength: 1, nMeanMs: 13000 });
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
