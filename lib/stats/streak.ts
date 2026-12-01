import type { Solve } from "@/lib/db/schema";
import { DNF, effectiveMs } from "./average";
import { sessionMean } from "./summary";

/**
 * Streaks (tester idea, user choice "A"): the newest solves in a row that are "green" in the bars above
 * the cards: faster than the session mean by more than 1 % (the bars' grey band does not count). BLD:
 * successes in a row. A new tier every 3 (user choice, variant 2): 1-3 flames, then frames of bronze,
 * silver, gold, platinum, emerald, ruby and diamond (30+).
 */
export const N_STREAK_STEP = 3;
export const N_MAX_STREAK_TIER = 10;
export const A_STREAK_TIER_NAMES = ["", "1 flame", "2 flames", "3 flames", "Bronze", "Silver", "Gold", "Platinum", "Emerald", "Ruby", "Diamond"] as const;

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

/** 0 below 3, then one tier per 3 in a row, 10 (diamond) from 30. */
export function streakTier(nStreak: number): number {
  return Math.min(N_MAX_STREAK_TIER, Math.floor(nStreak / N_STREAK_STEP));
}
