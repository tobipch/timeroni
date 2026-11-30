/*
 * Data for the Stats tab as in CubeTime (pure, integer ms in): which solves of an average are
 * trimmed, the time distribution (bins plus "<" / ">" outlier buckets and the median) and the
 * time trend (last N non-DNF singles, axis ticks, a smoothed curve).
 */
import { DNF, trimEachEnd } from "./average";

/** One solve of an average window: its index (oldest first) and whether it is trimmed. */
export interface WindowEntry {
  nIndex: number;
  bTrimmed: boolean;
}

/**
 * The solves of the window that ends at `nEnd` (inclusive). Trimmed are the k fastest and k slowest
 * (DNF counts as slowest; ties go to the earlier solve), none for a mean.
 */
export function windowEntries(aValues: readonly number[], nEnd: number, nSize: number, bMean: boolean): WindowEntry[] {
  const nStart = nEnd - nSize + 1;
  if (nStart < 0 || nEnd >= aValues.length) return [];
  const aIndices = Array.from({ length: nSize }, (_, i) => nStart + i);
  const nTrim = bMean ? 0 : trimEachEnd(nSize);
  const aSorted = [...aIndices].sort((a, b) => (aValues[a] as number) - (aValues[b] as number) || a - b);
  const mTrimmed = new Set([...aSorted.slice(0, nTrim), ...aSorted.slice(aSorted.length - nTrim)]);
  return aIndices.map((nIndex) => ({ nIndex, bTrimmed: nTrim > 0 && mTrimmed.has(nIndex) }));
}

export interface DistributionBar {
  kind: "below" | "bin" | "above";
  /** Lower bound of the bar ("<" bucket: the first regular value; ">" bucket: the last). */
  nFromMs: number;
  nCount: number;
}

export interface Distribution {
  aBars: DistributionBar[];
  nMedianMs: number;
  /** Range of the regular bins (for placing the median line). */
  nFirstMs: number;
  nLastMs: number;
}

/** CubeTime-style distribution: 10 % (rounded up) per end as outliers, up to 8 bins. Needs 4 non-DNF values. */
export function distribution(aValues: readonly number[]): Distribution | null {
  const aSorted = aValues.filter((n) => n !== DNF).sort((a, b) => a - b);
  const nCount = aSorted.length;
  if (nCount < 4) return null;
  const nTrim = Math.ceil(nCount * 0.1);
  const aCore = aSorted.slice(nTrim, nCount - nTrim);
  const nFirst = aCore[0] as number;
  const nLast = aCore[aCore.length - 1] as number;
  const nBins = Math.min(nCount, 8);
  const nWidth = nLast > nFirst ? (nLast - nFirst) / nBins : 1;
  const aCounts = new Array<number>(nBins).fill(0);
  for (const n of aCore) {
    const nBin = Math.min(nBins - 1, Math.floor((n - nFirst) / nWidth));
    aCounts[nBin] = (aCounts[nBin] as number) + 1;
  }
  const nMid = Math.floor(nCount / 2);
  const nMedianMs = nCount % 2 === 1 ? (aSorted[nMid] as number) : ((aSorted[nMid - 1] as number) + (aSorted[nMid] as number)) / 2;
  return {
    aBars: [
      { kind: "below", nFromMs: nFirst, nCount: nTrim },
      ...aCounts.map((n, i) => ({ kind: "bin" as const, nFromMs: nFirst + i * nWidth, nCount: n })),
      { kind: "above", nFromMs: nLast, nCount: nTrim },
    ],
    nMedianMs,
    nFirstMs: nFirst,
    nLastMs: nLast,
  };
}

export interface Trend {
  /** Last N non-DNF values, oldest first. */
  aValues: number[];
  /** 5 axis values from min to max (equal steps). */
  aTicks: number[];
}

/** CubeTime's time trend: the last `nCount` singles without DNFs; null with fewer than 2. */
export function trend(aValues: readonly number[], nCount: number): Trend | null {
  const aFinite = aValues.filter((n) => n !== DNF).slice(-nCount);
  if (aFinite.length < 2) return null;
  const nMin = Math.min(...aFinite);
  const nMax = Math.max(...aFinite);
  const nStep = (nMax - nMin) / 4;
  return { aValues: aFinite, aTicks: [0, 1, 2, 3, 4].map((i) => nMin + i * nStep) };
}

/**
 * Smooth SVG path through the points: quadratic curves with the points as control points, joined at
 * the midpoints, then a straight end to the last point.
 */
export function smoothPath(aPoints: readonly (readonly [number, number])[]): string {
  const r = (n: number) => Math.round(n * 100) / 100;
  const xy = (p: readonly [number, number]) => `${r(p[0])} ${r(p[1])}`;
  const first = aPoints[0];
  if (!first) return "";
  let sPath = `M${xy(first)}`;
  for (let i = 1; i < aPoints.length - 1; i++) {
    const point = aPoints[i] as readonly [number, number];
    const next = aPoints[i + 1] as readonly [number, number];
    sPath += ` Q${xy(point)} ${xy([(point[0] + next[0]) / 2, (point[1] + next[1]) / 2])}`;
  }
  const last = aPoints[aPoints.length - 1] as readonly [number, number];
  if (aPoints.length > 1) sPath += ` L${xy(last)}`;
  return sPath;
}

/**
 * Monotone cubic curve through the points (Fritsch-Carlson): passes through every point, never
 * overshoots between them and has no wiggles, unlike smoothPath. Points must have increasing x.
 */
export function monotonePath(aPoints: readonly (readonly [number, number])[]): string {
  const r = (n: number) => Math.round(n * 100) / 100;
  const n = aPoints.length;
  const first = aPoints[0];
  if (!first) return "";
  if (n === 1) return `M${r(first[0])} ${r(first[1])}`;
  const x = (i: number) => (aPoints[i] as readonly [number, number])[0];
  const y = (i: number) => (aPoints[i] as readonly [number, number])[1];
  const aSlopes = Array.from({ length: n - 1 }, (_, i) => (y(i + 1) - y(i)) / (x(i + 1) - x(i)));
  const aTangents = Array.from({ length: n }, (_, i) => {
    if (i === 0) return aSlopes[0] as number;
    if (i === n - 1) return aSlopes[n - 2] as number;
    const a = aSlopes[i - 1] as number;
    const b = aSlopes[i] as number;
    // Flat at local extrema and where the direction changes, harmonic mean otherwise (no overshoot).
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  let sPath = `M${r(x(0))} ${r(y(0))}`;
  for (let i = 0; i < n - 1; i++) {
    const nDx = (x(i + 1) - x(i)) / 3;
    sPath += ` C${r(x(i) + nDx)} ${r(y(i) + (aTangents[i] as number) * nDx)} ${r(x(i + 1) - nDx)} ${r(y(i + 1) - (aTangents[i + 1] as number) * nDx)} ${r(x(i + 1))} ${r(y(i + 1))}`;
  }
  return sPath;
}

/** Axis label: one decimal below 10 s, whole seconds above ("59", "1:12"), as in CubeTime's charts. */
export function formatLegend(nMs: number): string {
  const nSafe = Math.max(0, nMs);
  if (nSafe < 10000) return (Math.floor(nSafe / 100) / 10).toFixed(1);
  const nSeconds = Math.floor(nSafe / 1000);
  const nMinutes = Math.floor(nSeconds / 60);
  return nMinutes > 0 ? `${nMinutes}:${String(nSeconds % 60).padStart(2, "0")}` : String(nSeconds);
}

/** A point of the detailed time trend: its effective value (DNF = Infinity) and, for DNFs, the raw time. */
export interface TrendPoint {
  nValue: number;
  nRawMs: number;
}

export interface TrendScale {
  nMin: number;
  nMax: number;
  /** Six axis values from max (top) to min (bottom), as CubeTime's detailed trend. */
  aTicks: number[];
}

/** Value range over the finished solves (DNFs are drawn inside it); null without any finished solve. */
export function trendScale(aPoints: readonly TrendPoint[]): TrendScale | null {
  const aFinite = aPoints.map((p) => p.nValue).filter((n) => n !== DNF);
  if (aFinite.length === 0) return null;
  const nMin = Math.min(...aFinite);
  const nMax = Math.max(...aFinite);
  return { nMin, nMax, aTicks: [5, 4, 3, 2, 1, 0].map((i) => nMin + (i * (nMax - nMin)) / 5) };
}

/** Vertical position (0 = top, 1 = bottom) of a point; a DNF sits at its raw time, clamped into the range. */
export function trendY(point: TrendPoint, scale: TrendScale): number {
  const nRange = scale.nMax - scale.nMin;
  const nValue = point.nValue === DNF ? (point.nRawMs > 0 ? point.nRawMs : scale.nMax) : point.nValue;
  if (nRange === 0) return 0.5;
  return 1 - (Math.min(scale.nMax, Math.max(scale.nMin, nValue)) - scale.nMin) / nRange;
}

/** Index of the point nearest to x (points are nInterval apart, the first at x = 0). */
export function nearestTrendIndex(nX: number, nInterval: number, nCount: number): number {
  return Math.min(nCount - 1, Math.max(0, Math.round(nX / nInterval)));
}

/** Points to draw for a scroll position: the visible ones plus nMargin on each side. */
export function visibleTrendRange(nScrollLeft: number, nWidth: number, nInterval: number, nCount: number, nMargin = 100): { nStart: number; nEnd: number } {
  const nFirst = Math.floor(nScrollLeft / nInterval);
  const nLast = Math.ceil((nScrollLeft + nWidth) / nInterval);
  return { nStart: Math.max(0, nFirst - nMargin), nEnd: Math.min(nCount - 1, nLast + nMargin) };
}

/** CubeTime's zoom steps: zooming in widens the gap by half, zooming out narrows it by half (2-100 px). */
export function zoomTrendInterval(nInterval: number, bIn: boolean): number {
  return bIn ? Math.min(100, nInterval + Math.floor(nInterval / 2)) : Math.max(2, nInterval - Math.floor(nInterval / 2));
}
