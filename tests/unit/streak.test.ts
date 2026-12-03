import { describe, expect, it } from "vitest";
import type { Solve } from "@/lib/db/schema";
import { currentStreak, streakTier } from "@/lib/stats/streak";

let nId = 0;
const solve = (timeMs: number, penalty: Solve["penalty"] = "none"): Solve =>
  ({ id: `s${nId++}`, sessionId: "x", timeMs, penalty, scramble: "", event: "333", createdAt: 0, updatedAt: 0, deleted: false }) as Solve;

describe("streaks", () => {
  it("counts the newest solves faster than the mean, also just under it", () => {
    // Mean of 10, 10, 10, 14, 16 (+ the newest) ... newest first: 9, 9, 9.95 (inside 1 %), ...
    const a = [solve(9000), solve(9000), solve(9950), solve(10000), solve(14000), solve(16000)];
    // Mean = 11325; 9000 and 9000 are green, 9950 too (12 % faster); 10000 green; 14000 stops.
    expect(currentStreak(a, false)).toBe(4);
    // Mean 9683: 9000 faster, 10000 slower: 1.
    expect(currentStreak([solve(9000), solve(10000), solve(10050)], false)).toBe(1);
    // Within 1 % under the mean (grey in the bars) keeps the streak alive: mean 10000, 9950 counts.
    expect(currentStreak([solve(9000), solve(9950), solve(9000), solve(12100)], false)).toBe(3);
    // Exactly the mean breaks it.
    expect(currentStreak([solve(9000), solve(10000), solve(11000)], false)).toBe(1);
  });

  it("+2 counts with its penalty, a DNF breaks the streak", () => {
    expect(currentStreak([solve(8000), solve(8000, "dnf"), solve(8000)], false)).toBe(0);
    // Mean of 9000+2000, 8000, 20000 = 13000: both of the newest are faster.
    expect(currentStreak([solve(9000, "plus2"), solve(8000), solve(20000)], false)).toBe(2);
  });

  it("BLD counts successes in a row", () => {
    expect(currentStreak([solve(60000), solve(90000, "plus2"), solve(50000, "dnf"), solve(40000)], true)).toBe(2);
    expect(currentStreak([], true)).toBe(0);
    expect(currentStreak([], false)).toBe(0);
  });

  it("a new tier every 3, diamond (10) from 30", () => {
    expect([0, 2, 3, 5, 6, 9, 12, 27, 29, 30, 99].map(streakTier)).toEqual([0, 0, 1, 1, 2, 3, 4, 9, 9, 10, 10]);
  });
});
