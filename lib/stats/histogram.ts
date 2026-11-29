import { DNF } from "./average";

export interface Histogram {
  nStartMs: number;
  nBinMs: number;
  aCounts: number[];
  nDnf: number;
}

const A_NICE_BINS_MS = [100, 200, 250, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000, 120000, 300000, 600000];

/** Bins of non-DNF effective times with a "nice" width so there are at most nMaxBins bins. */
export function histogram(aValues: readonly number[], nMaxBins = 20): Histogram {
  const aFinite = aValues.filter((n) => n !== DNF);
  const nDnf = aValues.length - aFinite.length;
  if (aFinite.length === 0) return { nStartMs: 0, nBinMs: 1000, aCounts: [], nDnf };
  let nMin = DNF;
  let nMax = 0;
  for (const n of aFinite) {
    if (n < nMin) nMin = n;
    if (n > nMax) nMax = n;
  }
  const nBinMs =
    A_NICE_BINS_MS.find((nBin) => Math.floor(nMax / nBin) - Math.floor(nMin / nBin) + 1 <= nMaxBins) ??
    Math.ceil((nMax - nMin + 1) / nMaxBins);
  const nStartMs = Math.floor(nMin / nBinMs) * nBinMs;
  const aCounts = new Array<number>(Math.floor((nMax - nStartMs) / nBinMs) + 1).fill(0);
  for (const n of aFinite) {
    const nIndex = Math.floor((n - nStartMs) / nBinMs);
    aCounts[nIndex] = (aCounts[nIndex] as number) + 1;
  }
  return { nStartMs, nBinMs, aCounts, nDnf };
}
