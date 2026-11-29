import { effectiveMs, meanOfValues, trimEachEnd, trimmedAverage, type TimedResult } from "./average";

/** CubeTime's Calculator tool: "Average" (trimmed, like aoN) or "Mean" (plain, DNF if any is DNF). */
export type CalculatorKind = "average" | "mean";

export const N_CALCULATOR_MAX = 1000;

/** Smallest sensible count per kind: an average needs 3 times (one trimmed per end), a mean 1. */
export function clampCalculatorCount(kind: CalculatorKind, nCount: number): number {
  const nMin = kind === "average" ? 3 : 1;
  if (!Number.isFinite(nCount)) return nMin;
  return Math.min(N_CALCULATOR_MAX, Math.max(nMin, Math.floor(nCount)));
}

/** Result once nCount times are entered (exact ms, Infinity = DNF); null before that. */
export function calculatorResult(kind: CalculatorKind, aSolves: readonly TimedResult[], nCount: number): number | null {
  if (aSolves.length < nCount) return null;
  const aValues = aSolves.slice(0, nCount).map(effectiveMs);
  return kind === "average" ? trimmedAverage(aValues) : meanOfValues(aValues);
}

/**
 * Indices shown in parentheses (the trimmed ones): for an average with more than 3 times, the
 * trimEachEnd(nCount) best and worst of the entered times (DNFs count as worst, ties keep order).
 */
export function trimmedIndices(kind: CalculatorKind, aSolves: readonly TimedResult[], nCount: number): Set<number> {
  const nTrim = trimEachEnd(nCount);
  const nShown = Math.min(aSolves.length, nCount);
  if (kind !== "average" || nShown <= 3 || nShown < 2 * nTrim + 1) return new Set();
  const aOrder = aSolves
    .slice(0, nShown)
    .map((solve, i) => ({ i, n: effectiveMs(solve) }))
    .sort((a, b) => a.n - b.n || a.i - b.i)
    .map((e) => e.i);
  return new Set([...aOrder.slice(0, nTrim), ...aOrder.slice(nShown - nTrim)]);
}
