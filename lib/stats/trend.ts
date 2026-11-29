import { DNF, roundAverageMs } from "./average";

export interface Trend {
  nWindow: number;
  /** Mean of the last window (non-DNF). */
  nRecentMeanMs: number | null;
  /** Mean of the window before it. */
  nPreviousMeanMs: number | null;
  /** Least-squares slope over the last window, ms per solve (negative = getting faster). */
  nSlopeMsPerSolve: number | null;
}

function meanFinite(aValues: readonly number[]): number | null {
  const aFinite = aValues.filter((n) => n !== DNF);
  return aFinite.length === 0 ? null : roundAverageMs(aFinite.reduce((a, b) => a + b, 0) / aFinite.length);
}

/** Trend over the last nWindow solves. Input: effective times oldest first. */
export function trend(aValues: readonly number[], nWindow: number): Trend {
  const aRecent = aValues.slice(-nWindow);
  const aPrevious = aValues.slice(-2 * nWindow, -nWindow);
  const aPoints = aRecent.map((n, i) => [i, n] as const).filter(([, n]) => n !== DNF);
  let nSlope: number | null = null;
  if (aPoints.length >= 2) {
    const nMeanX = aPoints.reduce((a, [x]) => a + x, 0) / aPoints.length;
    const nMeanY = aPoints.reduce((a, [, y]) => a + y, 0) / aPoints.length;
    const nCov = aPoints.reduce((a, [x, y]) => a + (x - nMeanX) * (y - nMeanY), 0);
    const nVar = aPoints.reduce((a, [x]) => a + (x - nMeanX) ** 2, 0);
    nSlope = Math.round((nCov / nVar) * 10) / 10;
  }
  return {
    nWindow,
    nRecentMeanMs: meanFinite(aRecent),
    nPreviousMeanMs: aPrevious.length === 0 ? null : meanFinite(aPrevious),
    nSlopeMsPerSolve: nSlope,
  };
}
