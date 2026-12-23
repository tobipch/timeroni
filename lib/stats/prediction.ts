import { DNF, effectiveMs, trimmedAverage, type TimedResult } from "./average";

export interface BpaWpa {
  nBpaMs: number;
  nWpaMs: number;
}

/** Best/worst possible ao5 given the 4 solves of the running average. */
export function bpaWpa(aFour: readonly TimedResult[]): BpaWpa | null {
  if (aFour.length !== 4) return null;
  const aValues = aFour.map(effectiveMs);
  return { nBpaMs: trimmedAverage([...aValues, 0]), nWpaMs: trimmedAverage([...aValues, DNF]) };
}

export type TargetResult =
  | { kind: "any" }
  | { kind: "impossible" }
  /** The next single must be at most nMaxMs (truncated time incl. penalty). */
  | { kind: "needed"; nMaxMs: number };

const N_MAX_SEARCH_MS = 24 * 60 * 60 * 1000;

/**
 * Slowest next single that keeps the ao5 at or below the target ("reached" as in
 * CubeTime). Searched exactly with the real average function, in whole milliseconds.
 */
export function targetForNext(aFour: readonly TimedResult[], nTargetMs: number): TargetResult | null {
  const range = bpaWpa(aFour);
  if (!range) return null;
  if (range.nWpaMs <= nTargetMs) return { kind: "any" };
  if (range.nBpaMs > nTargetMs) return { kind: "impossible" };
  const aValues = aFour.map(effectiveMs);
  const fits = (nMs: number) => trimmedAverage([...aValues, nMs]) <= nTargetMs;
  // fits(0) is true (BPA), fits(huge) is false (WPA); binary search on whole milliseconds.
  let nLo = 0;
  let nHi = N_MAX_SEARCH_MS;
  while (nLo < nHi) {
    const nMid = Math.ceil((nLo + nHi) / 2);
    if (fits(nMid)) nLo = nMid;
    else nHi = nMid - 1;
  }
  return { kind: "needed", nMaxMs: nLo };
}

/** Fewer solves have no ao5 best worth chasing. */
const N_PB_TARGET_MIN_SOLVES = 12;

/**
 * What the next solve must be for a new ao5 best (user request 2026-12-23, like csTimer's "target time for
 * session best"): the slowest time that beats it, or "any". Null when it is out of reach, which includes a
 * time faster than the best single so far. The time is one that can be shown with `nDp` decimals: every time
 * that reads the same is fast enough too. `aValues`: effective times oldest first; `nBestAo5`: exact.
 */
export function nextForAo5Best(aValues: readonly number[], nBestAo5: number | null, nBestSingle: number | null, nDp: 2 | 3): TargetResult | null {
  if (aValues.length < N_PB_TARGET_MIN_SOLVES || nBestAo5 === null || nBestSingle === null || nBestAo5 === DNF) return null;
  const aFour = aValues.slice(-4).map((nMs): TimedResult => (nMs === DNF ? { timeMs: 0, penalty: "dnf" } : { timeMs: nMs, penalty: "none" }));
  // Averages of three whole milliseconds are thirds apart: a little less than a third means "strictly better".
  const target = targetForNext(aFour, nBestAo5 - 0.3);
  if (target?.kind !== "needed") return target?.kind === "any" ? target : null;
  const nMaxMs = nDp === 3 ? target.nMaxMs : Math.floor((target.nMaxMs - 9) / 10) * 10;
  return nMaxMs >= nBestSingle ? { kind: "needed", nMaxMs } : null;
}
