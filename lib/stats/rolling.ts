import { DNF, trimEachEnd } from "./average";

// Index accesses below are always in range; "as number" spares unreachable fallbacks.

/*
 * Rolling statistics over all consecutive windows, oldest first.
 * The window is kept sorted (binary search insert/remove); the trimmed sum is
 * derived from a running sum of finite values minus the trimmed ends, so each
 * step costs O(N) for the array shift plus O(trim) for the ends.
 */

function lowerBound(aSorted: readonly number[], nValue: number): number {
  let nLo = 0;
  let nHi = aSorted.length;
  while (nLo < nHi) {
    const nMid = (nLo + nHi) >>> 1;
    if ((aSorted[nMid] as number) < nValue) nLo = nMid + 1;
    else nHi = nMid;
  }
  return nLo;
}

function sumRange(aSorted: readonly number[], nFrom: number, nTo: number): number {
  let nSum = 0;
  for (let i = nFrom; i < nTo; i++) nSum += aSorted[i] as number;
  return nSum;
}

/** aoN of every window ending at index i (null while fewer than N values). */
export function rollingAverage(aValues: readonly number[], nSize: number): (number | null)[] {
  const aOut: (number | null)[] = new Array<number | null>(aValues.length).fill(null);
  if (nSize < 3 || aValues.length < nSize) return aOut;
  const nTrim = trimEachEnd(nSize);
  const nCounted = nSize - 2 * nTrim;
  const aWindow: number[] = [];
  let nFiniteSum = 0;
  let nDnf = 0;

  for (let i = 0; i < aValues.length; i++) {
    const nIn = aValues[i] as number;
    aWindow.splice(lowerBound(aWindow, nIn), 0, nIn);
    if (nIn === DNF) nDnf++;
    else nFiniteSum += nIn;

    if (i >= nSize) {
      const nOut = aValues[i - nSize] as number;
      aWindow.splice(lowerBound(aWindow, nOut), 1);
      if (nOut === DNF) nDnf--;
      else nFiniteSum -= nOut;
    }
    if (i < nSize - 1) continue;

    if (nDnf > nTrim) {
      aOut[i] = DNF;
      continue;
    }
    // Remove the lowest nTrim and the highest nTrim; DNFs are among the highest.
    const nLowSum = sumRange(aWindow, 0, nTrim);
    const nHighFiniteSum = sumRange(aWindow, nSize - nTrim, nSize - nDnf);
    aOut[i] = (nFiniteSum - nLowSum - nHighFiniteSum) / nCounted;
  }
  return aOut;
}

/** Mean of every window of N values (mo3); DNF if the window contains a DNF. */
export function rollingMean(aValues: readonly number[], nSize: number): (number | null)[] {
  const aOut: (number | null)[] = new Array<number | null>(aValues.length).fill(null);
  if (nSize < 1 || aValues.length < nSize) return aOut;
  let nFiniteSum = 0;
  let nDnf = 0;
  for (let i = 0; i < aValues.length; i++) {
    const nIn = aValues[i] as number;
    if (nIn === DNF) nDnf++;
    else nFiniteSum += nIn;
    if (i >= nSize) {
      const nOut = aValues[i - nSize] as number;
      if (nOut === DNF) nDnf--;
      else nFiniteSum -= nOut;
    }
    if (i >= nSize - 1) aOut[i] = nDnf > 0 ? DNF : nFiniteSum / nSize;
  }
  return aOut;
}

/** aoN of the last N values: the value rollingAverage gives for its last window (null below N). */
export function lastAverage(aValues: readonly number[], nSize: number): number | null {
  if (nSize < 3 || aValues.length < nSize) return null;
  const aWindow = aValues.slice(-nSize).sort((a, b) => a - b);
  const nTrim = trimEachEnd(nSize);
  if (aWindow.filter((n) => n === DNF).length > nTrim) return DNF;
  return sumRange(aWindow, nTrim, nSize - nTrim) / (nSize - 2 * nTrim);
}

/** Mean of the last N values: the value rollingMean gives for its last window (null below N). */
export function lastMean(aValues: readonly number[], nSize: number): number | null {
  if (nSize < 1 || aValues.length < nSize) return null;
  const aWindow = aValues.slice(-nSize);
  return aWindow.includes(DNF) ? DNF : sumRange(aWindow, 0, nSize) / nSize;
}

export interface BestValue {
  nValue: number;
  /** Index of the window end (or the single); on ties the later one wins (as in CubeTime). */
  nIndex: number;
}

/** Lowest value; a DNF only counts when nothing else exists. */
export function bestOf(aSeries: readonly (number | null)[]): BestValue | null {
  let best: BestValue | null = null;
  for (let i = 0; i < aSeries.length; i++) {
    const nValue = aSeries[i] as number | null;
    if (nValue === null) continue;
    if (!best || nValue <= best.nValue) best = { nValue, nIndex: i };
  }
  return best;
}
