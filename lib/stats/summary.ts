import { DNF, effectiveMs, meanOfValues, weightedOfValues, type TimedResult } from "./average";
import { bestOf, lastAverage, lastMean, rollingAverage, rollingMean, type BestValue } from "./rolling";

export interface StatInput extends TimedResult {
  phasesMs?: readonly number[];
}

export type AverageKey = "mo3" | "ao5" | "ao12" | "ao50" | "ao100" | "ao1000";

const A_AVERAGES: readonly { key: AverageKey; nSize: number; bMean: boolean }[] = [
  { key: "mo3", nSize: 3, bMean: true },
  { key: "ao5", nSize: 5, bMean: false },
  { key: "ao12", nSize: 12, bMean: false },
  { key: "ao50", nSize: 50, bMean: false },
  { key: "ao100", nSize: 100, bMean: false },
  { key: "ao1000", nSize: 1000, bMean: false },
];

interface AverageStat {
  best: BestValue | null;
  nCurrent: number | null;
  /** Value of the window ending at each solve (oldest first); null before N solves. */
  series: (number | null)[];
}

export interface SessionStats {
  nCount: number;
  nDnf: number;
  /** 0..1, null without solves. */
  nDnfRate: number | null;
  nMeanMs: number | null;
  nStdDevMs: number | null;
  bestSingle: BestValue | null;
  nCurrentSingle: number | null;
  averages: Record<AverageKey, AverageStat>;
  /** Effective times oldest first (Infinity = DNF), for graphs. */
  values: number[];
}

/** Mean of non-DNF effective times (+2 included); DNFs are excluded, as in CubeTime. */
export function sessionMean(aValues: readonly number[]): number | null {
  const aFinite = aValues.filter((n) => n !== DNF);
  return aFinite.length === 0 ? null : meanOfValues(aFinite);
}

/** Sample standard deviation (n - 1) of non-DNF effective times. */
export function standardDeviation(aValues: readonly number[]): number | null {
  const aFinite = aValues.filter((n) => n !== DNF);
  if (aFinite.length < 2) return null;
  const nMean = aFinite.reduce((a, b) => a + b, 0) / aFinite.length;
  const nVariance = aFinite.reduce((a, n) => a + (n - nMean) ** 2, 0) / (aFinite.length - 1);
  return Math.sqrt(nVariance);
}

/** Full statistics for a session. Input oldest first. */
export function computeStats(aSolves: readonly StatInput[]): SessionStats {
  const values = aSolves.map(effectiveMs);
  const nDnf = values.filter((n) => n === DNF).length;
  const averages = {} as Record<AverageKey, AverageStat>;
  for (const { key, nSize, bMean } of A_AVERAGES) {
    const series = bMean ? rollingMean(values, nSize) : rollingAverage(values, nSize);
    averages[key] = { best: bestOf(series), nCurrent: series.at(-1) ?? null, series };
  }
  return {
    nCount: values.length,
    nDnf,
    nDnfRate: values.length === 0 ? null : nDnf / values.length,
    nMeanMs: sessionMean(values),
    nStdDevMs: standardDeviation(values),
    bestSingle: bestOf(values),
    nCurrentSingle: values.at(-1) ?? null,
    averages,
    values,
  };
}

/**
 * computeStats of the same solves plus one newer solve, from the earlier result: O(window) per average
 * instead of a pass over every solve (after each solve on the timer). Gives exactly computeStats' result.
 */
export function appendSolve(prev: SessionStats, solve: StatInput): SessionStats {
  const nValue = effectiveMs(solve);
  const values = [...prev.values, nValue];
  const nIndex = values.length - 1;
  const nDnf = prev.nDnf + (nValue === DNF ? 1 : 0);
  const better = (best: BestValue | null, nNew: number | null): BestValue | null =>
    nNew !== null && (!best || nNew <= best.nValue) ? { nValue: nNew, nIndex } : best;
  const averages = {} as Record<AverageKey, AverageStat>;
  for (const { key, nSize, bMean } of A_AVERAGES) {
    const nNew = bMean ? lastMean(values, nSize) : lastAverage(values, nSize);
    const prevStat = prev.averages[key];
    averages[key] = { best: better(prevStat.best, nNew), nCurrent: nNew, series: [...prevStat.series, nNew] };
  }
  return {
    nCount: values.length,
    nDnf,
    nDnfRate: nDnf / values.length,
    nMeanMs: sessionMean(values),
    nStdDevMs: standardDeviation(values),
    bestSingle: better(prev.bestSingle, nValue),
    nCurrentSingle: nValue,
    averages,
    values,
  };
}

/** computeStats of only the oldest nCount solves, from the result of all of them (no new pass over the windows). */
export function truncateStats(prev: SessionStats, nCount: number): SessionStats {
  if (nCount >= prev.nCount) return prev;
  const values = prev.values.slice(0, nCount);
  const nDnf = values.filter((n) => n === DNF).length;
  const averages = {} as Record<AverageKey, AverageStat>;
  for (const { key } of A_AVERAGES) {
    const { best, series: aPrev } = prev.averages[key];
    const series = aPrev.slice(0, nCount);
    averages[key] = { best: best && best.nIndex < nCount ? best : bestOf(series), nCurrent: series.at(-1) ?? null, series };
  }
  return {
    nCount,
    nDnf,
    nDnfRate: nCount === 0 ? null : nDnf / nCount,
    nMeanMs: sessionMean(values),
    nStdDevMs: standardDeviation(values),
    bestSingle: prev.bestSingle && prev.bestSingle.nIndex < nCount ? prev.bestSingle : bestOf(values),
    nCurrentSingle: values.at(-1) ?? null,
    averages,
    values,
  };
}

/** Rolling WoN (blindfolded weighted average) over values oldest first; null until N values exist. */
export function rollingWeighted(aValues: readonly number[], nSize: number): (number | null)[] {
  return aValues.map((_, i) => (i + 1 < nSize ? null : weightedOfValues(aValues.slice(i + 1 - nSize, i + 1))));
}

/** Accuracy over a session (user request): the attempts split into this many equal consecutive parts. */
const N_ACCURACY_BUCKETS = 20;

/**
 * Success rate (0..1) of each of N_ACCURACY_BUCKETS consecutive parts of the session (5 % of the attempts
 * each), oldest first; null below N_ACCURACY_BUCKETS attempts (parts of single attempts only jump 0 / 1).
 */
export function accuracyBuckets(aOldestFirst: readonly TimedResult[]): number[] | null {
  const nCount = aOldestFirst.length;
  if (nCount < N_ACCURACY_BUCKETS) return null;
  return Array.from({ length: N_ACCURACY_BUCKETS }, (_, i) => {
    const aPart = aOldestFirst.slice(Math.floor((i * nCount) / N_ACCURACY_BUCKETS), Math.floor(((i + 1) * nCount) / N_ACCURACY_BUCKETS));
    return aPart.filter((s) => s.penalty !== "dnf").length / aPart.length;
  });
}

/**
 * The accuracy curve (user request: smooth, no big spikes): each part's rate averaged with its two
 * neighbours, weights 1-2-1 (at the ends 2-1). Parts of a few attempts jump by +-15 %; this keeps the
 * trend and drops the noise.
 */
export function smoothRates(aRates: readonly number[]): number[] {
  return aRates.map((nRate, i) => {
    const nPrev = aRates[i - 1];
    const nNext = aRates[i + 1];
    let nSum = 2 * nRate;
    let nWeight = 2;
    if (nPrev !== undefined) {
      nSum += nPrev;
      nWeight++;
    }
    if (nNext !== undefined) {
      nSum += nNext;
      nWeight++;
    }
    return nSum / nWeight;
  });
}

/** Mean duration per phase over non-DNF solves that have exactly nPhases splits. */
export function phaseMeans(aSolves: readonly StatInput[], nPhases: number): (number | null)[] {
  const aDurations: number[][] = Array.from({ length: nPhases }, () => []);
  for (const solve of aSolves) {
    const aSplits = solve.phasesMs;
    if (solve.penalty === "dnf" || !aSplits || aSplits.length !== nPhases) continue;
    aSplits.forEach((nSplit, i) => (aDurations[i] as number[]).push(nSplit - (i === 0 ? 0 : (aSplits[i - 1] as number))));
  }
  return aDurations.map((a) => meanOfValues(a));
}

/**
 * CubeTime's confetti rule: the solve (incl. penalty) equals the session's best single, ties included.
 * DNFs never count. `aSolves` must contain the solve itself.
 */
export function isBestSingle(aSolves: readonly TimedResult[], solve: TimedResult): boolean {
  const nValue = effectiveMs(solve);
  if (nValue === DNF) return false;
  return aSolves.every((other) => effectiveMs(other) >= nValue);
}

/** Sessions need this many solves of the event before a top-10 single gets its "PB n!" badge (user request). */
export const N_TOP_RANK_MIN_SOLVES = 300;
export const N_TOP_RANK_MAX = 10;

/**
 * Place of a single among the session's singles of its event (1 = best; ties share the better place), or
 * null when it is a DNF, outside the top N_TOP_RANK_MAX or the session has fewer than N_TOP_RANK_MIN_SOLVES
 * solves of that event. `aSolves` must contain the solve itself.
 */
export function topSingleRank<T extends TimedResult & { event: string }>(aSolves: readonly T[], solve: T): number | null {
  const nValue = effectiveMs(solve);
  if (nValue === DNF) return null;
  let nCount = 0;
  let nFaster = 0;
  for (const other of aSolves) {
    if (other.event !== solve.event) continue;
    nCount++;
    if (effectiveMs(other) < nValue) nFaster++;
  }
  if (nCount < N_TOP_RANK_MIN_SOLVES || nFaster >= N_TOP_RANK_MAX) return null;
  return nFaster + 1;
}
