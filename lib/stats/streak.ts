import type { Solve } from "@/lib/db/schema";
import { DNF, effectiveMs, type TimedResult } from "./average";

/**
 * Streaks (tester idea, user choice "A"): the newest solves in a row that were each faster than the session mean
 * of their own moment. Also within the bars' grey 1 % band (user request: a time just under the mean keeps the streak alive). BLD:
 * successes in a row. A new tier every 3 (user choice, variant 2): 1-3 flames, then frames of bronze,
 * silver, gold, platinum, emerald, ruby and diamond (30+).
 */
export const N_STREAK_STEP = 3;
const N_MAX_STREAK_TIER = 10;
export const A_STREAK_TIER_NAMES = ["", "1 flame", "2 flames", "3 flames", "Bronze", "Silver", "Gold", "Platinum", "Emerald", "Ruby", "Diamond"] as const;

export interface LongestStreak {
  nLength: number;
  nIndex: number;
}

export interface CurrentStreak {
  nLength: number;
  /** Today's session mean, which the next solve has to beat; null in BLD or without a streak. */
  nMeanMs: number | null;
}

/**
 * Oldest first. Every result is judged once, against the session mean of its own moment (this result included):
 * under it the streak grows, otherwise (or with a DNF) it ends. A mean that falls later never takes a solve back
 * out (user request 2026-12-31: a fast solve must not shorten the streak). The mean must not stay frozen at the
 * start of the streak either: in a session that improves, nothing would ever end it (610 in a row).
 */
function subMeanStreaks(aSolves: readonly TimedResult[]): { current: CurrentStreak; longest: LongestStreak } {
  const longest: LongestStreak = { nLength: 0, nIndex: -1 };
  let nLength = 0;
  let nMean = 0;
  let nSum = 0;
  let nFinite = 0;
  let i = 0;
  for (const solve of aSolves) {
    const nValue = effectiveMs(solve);
    if (nValue === DNF) {
      nLength = 0;
    } else {
      nSum += nValue;
      nFinite++;
      nMean = nSum / nFinite;
      nLength = nValue < nMean ? nLength + 1 : 0;
    }
    if (nLength > longest.nLength) {
      longest.nLength = nLength;
      longest.nIndex = i;
    }
    i++;
  }
  return { current: { nLength, nMeanMs: nLength > 0 ? nMean : null }, longest };
}

export function currentStreak(solvesNewestFirst: readonly Solve[], bBld: boolean): CurrentStreak {
  if (!bBld) return subMeanStreaks([...solvesNewestFirst].reverse()).current;
  const nDnf = solvesNewestFirst.findIndex((s) => s.penalty === "dnf");
  return { nLength: nDnf < 0 ? solvesNewestFirst.length : nDnf, nMeanMs: null };
}

/** The highest number the badge ever showed for these solves (oldest first). nIndex = the solve it was reached at. */
export function longestSubMeanStreak(solvesOldestFirst: readonly TimedResult[]): LongestStreak {
  return subMeanStreaks(solvesOldestFirst).longest;
}

/** BLD: the most successes in a row. */
export function longestSuccessStreak(solvesOldestFirst: readonly TimedResult[]): LongestStreak {
  const best: LongestStreak = { nLength: 0, nIndex: -1 };
  let n = 0;
  solvesOldestFirst.forEach((s, i) => {
    n = s.penalty === "dnf" ? 0 : n + 1;
    if (n > best.nLength) {
      best.nLength = n;
      best.nIndex = i;
    }
  });
  return best;
}

/** 0 below 3, then one tier per 3 in a row, 10 (diamond) from 30. */
export function streakTier(nStreak: number): number {
  return Math.min(N_MAX_STREAK_TIER, Math.floor(nStreak / N_STREAK_STEP));
}
