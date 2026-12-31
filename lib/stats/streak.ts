import type { Solve } from "@/lib/db/schema";
import { DNF, effectiveMs, type TimedResult } from "./average";

/**
 * Streaks (tester idea, user choice "A"): the newest solves in a row that are faster than the session mean
 * of the moment the streak began. Also within the bars' grey 1 % band (user request: a time just under the mean keeps the streak alive). BLD:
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
  /** The mean the streak is measured against; null in BLD or without a streak. */
  nMeanMs: number | null;
}

/**
 * Oldest first. A streak starts with a result under the session mean of that moment (this result included) and
 * keeps that mean until a DNF or a result that is not under it (user request 2026-12-31: the falling mean used to
 * drop earlier solves, so a fast solve could shorten the streak). The mean only falls during a streak, so the
 * result that ends one never starts the next.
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
      if (nLength === 0) nMean = nSum / nFinite;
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
