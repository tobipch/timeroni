import type { Penalty } from "@/lib/timer/time";

/**
 * Minimal averages for comp sim rounds (Phase 3 extends this module).
 * Integer milliseconds throughout; rounding only at the end (WCA 9f1/9f2).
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

const N_TEN_MINUTES_MS = 600_000;

/** WCA 9f1/9f2: under 10 minutes round to 1/100 s (half up), from 10 minutes to whole seconds. */
export function roundAverageMs(nMs: number): number {
  if (!Number.isFinite(nMs)) return nMs;
  if (nMs >= N_TEN_MINUTES_MS) return Math.round(nMs / 1000) * 1000;
  return Math.round(nMs / 10) * 10;
}

function sum(aValues: readonly number[]): number {
  return aValues.reduce((nAcc, n) => nAcc + n, 0);
}

/** Mean of the values after dropping best and worst; DNF if more than one DNF. */
export function ao5(aResults: readonly TimedResult[]): number | null {
  if (aResults.length !== 5) return null;
  const aSorted = aResults.map(effectiveMs).sort((a, b) => a - b);
  const aMiddle = aSorted.slice(1, 4);
  if (aMiddle.some((n) => n === DNF)) return DNF;
  return roundAverageMs(sum(aMiddle) / 3);
}

export function mo3(aResults: readonly TimedResult[]): number | null {
  if (aResults.length !== 3) return null;
  const aValues = aResults.map(effectiveMs);
  if (aValues.some((n) => n === DNF)) return DNF;
  return roundAverageMs(sum(aValues) / 3);
}

export function bo3(aResults: readonly TimedResult[]): number | null {
  if (aResults.length !== 3) return null;
  return Math.min(...aResults.map(effectiveMs));
}
