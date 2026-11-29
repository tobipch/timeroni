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
 * CubeTime). Searched exactly with the real average function, in 10 ms steps.
 */
export function targetForNext(aFour: readonly TimedResult[], nTargetMs: number): TargetResult | null {
  const range = bpaWpa(aFour);
  if (!range) return null;
  if (range.nWpaMs <= nTargetMs) return { kind: "any" };
  if (range.nBpaMs > nTargetMs) return { kind: "impossible" };
  const aValues = aFour.map(effectiveMs);
  const fits = (nMs: number) => trimmedAverage([...aValues, nMs]) <= nTargetMs;
  // fits(0) is true (BPA), fits(huge) is false (WPA); binary search on 10 ms steps.
  let nLo = 0;
  let nHi = N_MAX_SEARCH_MS / 10;
  while (nLo < nHi) {
    const nMid = Math.ceil((nLo + nHi) / 2);
    if (fits(nMid * 10)) nLo = nMid;
    else nHi = nMid - 1;
  }
  return { kind: "needed", nMaxMs: nLo * 10 };
}
