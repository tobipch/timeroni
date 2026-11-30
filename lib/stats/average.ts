import type { Penalty } from "@/lib/timer/time";

/**
 * Averages on integer milliseconds. Results are exact (not rounded); rounding to the
 * shown precision happens only when displaying (formatAverageMs).
 * Trimming follows CubeTime: 1 per end up to 12 solves, otherwise floor(N / 20)
 * per end (ao50: 2, ao100: 5, ao1000: 50). More DNFs than trimmed per end -> DNF.
 */

export interface TimedResult {
  timeMs: number;
  penalty: Penalty;
}

export const DNF = Number.POSITIVE_INFINITY;

export function effectiveMs(result: TimedResult): number {
  if (result.penalty === "dnf") return DNF;
  return result.penalty === "plus2" ? result.timeMs + 2000 : result.timeMs;
}

export function trimEachEnd(nSize: number): number {
  return nSize <= 12 ? 1 : Math.floor(nSize / 20);
}

function sum(aValues: readonly number[]): number {
  return aValues.reduce((nAcc, n) => nAcc + n, 0);
}

/** Trimmed average of effective values (Infinity = DNF); null below 3 values. */
export function averageOfValues(aValues: readonly number[]): number | null {
  return aValues.length < 3 ? null : trimmedAverage(aValues);
}

/** Trimmed average for at least 3 values (caller guarantees the count). */
export function trimmedAverage(aValues: readonly number[]): number {
  const nSize = aValues.length;
  const nTrim = trimEachEnd(nSize);
  const aSorted = [...aValues].sort((a, b) => a - b);
  const aCounted = aSorted.slice(nTrim, nSize - nTrim);
  if (aCounted.some((n) => n === DNF)) return DNF;
  return sum(aCounted) / aCounted.length;
}

/**
 * Blindfolded "weighted average" WoN: the mean of the fastest half of the N values (Wo50: fastest 25),
 * as if the success rate were 50 %. DNF when fewer than half are successes; null below 2 values.
 */
export function weightedOfValues(aValues: readonly number[]): number | null {
  if (aValues.length < 2) return null;
  const aFastest = [...aValues].sort((a, b) => a - b).slice(0, Math.floor(aValues.length / 2));
  return meanOfValues(aFastest);
}

/** Plain mean; DNF if any value is DNF; null for no values. */
export function meanOfValues(aValues: readonly number[]): number | null {
  if (aValues.length === 0) return null;
  if (aValues.some((n) => n === DNF)) return DNF;
  return sum(aValues) / aValues.length;
}

/** Average of N results (ao5, ao12, ...). */
export function aoN(aResults: readonly TimedResult[]): number | null {
  return averageOfValues(aResults.map(effectiveMs));
}

export function ao5(aResults: readonly TimedResult[]): number | null {
  return aResults.length === 5 ? aoN(aResults) : null;
}

export function mo3(aResults: readonly TimedResult[]): number | null {
  return aResults.length === 3 ? meanOfValues(aResults.map(effectiveMs)) : null;
}

export function bo3(aResults: readonly TimedResult[]): number | null {
  if (aResults.length !== 3) return null;
  return Math.min(...aResults.map(effectiveMs));
}
