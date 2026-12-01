import type { Solve } from "@/lib/db/schema";
import { DNF, effectiveMs } from "./average";
import { sessionMean } from "./summary";

/**
 * Streaks (tester idea, user choice "A"): the newest solves in a row that are "green" in the bars above
 * the cards: faster than the session mean by more than 1 % (the bars' grey band does not count). BLD:
 * successes in a row. Tiers from 3 on: 3+, 5+, 10+, 20+.
 */
export const A_STREAK_TIERS = [3, 5, 10, 20] as const;

export function currentStreak(solvesNewestFirst: readonly Solve[], bBld: boolean): number {
  let n = 0;
  if (bBld) {
    for (const s of solvesNewestFirst) {
      if (s.penalty === "dnf") break;
      n++;
    }
    return n;
  }
  const nMean = sessionMean(solvesNewestFirst.map(effectiveMs));
  if (nMean === null || nMean === DNF) return 0;
  for (const s of solvesNewestFirst) {
    if (s.penalty === "dnf" || effectiveMs(s) - nMean >= -nMean * 0.01) break;
    n++;
  }
  return n;
}

/** 0 below 3, then 1-4. */
export function streakTier(nStreak: number): 0 | 1 | 2 | 3 | 4 {
  return A_STREAK_TIERS.filter((n) => nStreak >= n).length as 0 | 1 | 2 | 3 | 4;
}
