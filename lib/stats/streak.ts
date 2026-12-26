import type { Solve } from "@/lib/db/schema";
import { DNF, effectiveMs, type TimedResult } from "./average";
import { sessionMean } from "./summary";

/**
 * Streaks (tester idea, user choice "A"): the newest solves in a row that are faster than the session mean.
 * Also within the bars' grey 1 % band (user request: a time just under the mean keeps the streak alive). BLD:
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
    if (s.penalty === "dnf" || effectiveMs(s) >= nMean) break;
    n++;
  }
  return n;
}

/**
 * The highest number the badge ever showed for these solves (oldest first): at every solve, the results in a
 * row up to it that were faster than the mean of that moment. nIndex = the solve it was reached at.
 */
export function longestSubMeanStreak(solvesOldestFirst: readonly TimedResult[]): LongestStreak {
  const best: LongestStreak = { nLength: 0, nIndex: -1 };
  const aValues = solvesOldestFirst.map(effectiveMs);
  // Slowest results of the current run, falling: the first one decides how far back the run reaches. A faster
  // result only lowers the mean, so the start of a run never moves back.
  const aSlowest: number[] = [];
  let nHead = 0;
  let nStart = 0;
  let nSum = 0;
  let nFinite = 0;
  for (let i = 0; i < aValues.length; i++) {
    const nValue = aValues[i] as number;
    if (nValue !== DNF) {
      nSum += nValue;
      nFinite++;
    }
    const nMean = nSum / nFinite;
    if (nValue === DNF || nValue >= nMean) {
      nStart = i + 1;
      aSlowest.length = 0;
      nHead = 0;
      continue;
    }
    while (aSlowest.length > nHead && (aValues[aSlowest[aSlowest.length - 1] as number] as number) <= nValue) aSlowest.pop();
    aSlowest.push(i);
    while ((aValues[aSlowest[nHead] as number] as number) >= nMean) nStart = (aSlowest[nHead++] as number) + 1;
    if (i - nStart + 1 > best.nLength) {
      best.nLength = i - nStart + 1;
      best.nIndex = i;
    }
  }
  return best;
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
