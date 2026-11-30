import { DNF, effectiveMs, averageOfValues, meanOfValues, weightedOfValues, type TimedResult } from "./average";
import { bestOf, rollingAverage, rollingMean, type BestValue } from "./rolling";

export interface StatInput extends TimedResult {
  phasesMs?: readonly number[];
}

export type AverageKey = "mo3" | "ao5" | "ao12" | "ao50" | "ao100" | "ao1000";

export const A_AVERAGES: readonly { key: AverageKey; nSize: number; bMean: boolean }[] = [
  { key: "mo3", nSize: 3, bMean: true },
  { key: "ao5", nSize: 5, bMean: false },
  { key: "ao12", nSize: 12, bMean: false },
  { key: "ao50", nSize: 50, bMean: false },
  { key: "ao100", nSize: 100, bMean: false },
  { key: "ao1000", nSize: 1000, bMean: false },
];

export interface AverageStat {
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

/** Rolling WoN (blindfolded weighted average) over values oldest first; null until N values exist. */
export function rollingWeighted(aValues: readonly number[], nSize: number): (number | null)[] {
  return aValues.map((_, i) => (i + 1 < nSize ? null : weightedOfValues(aValues.slice(i + 1 - nSize, i + 1))));
}

/** Accuracy over a session (user request): the attempts split into this many equal consecutive parts. */
export const N_ACCURACY_BUCKETS = 20;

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

export interface QuickStats {
  nCount: number;
  nMeanMs: number | null;
  nAo5: number | null;
  nAo12: number | null;
  nAo100: number | null;
  /** Blindfolded: Wo50 of the last 50 solves (null below 50). */
  nWo50: number | null;
  /** Share of non-DNF solves in the session, 0..1 (null without solves). */
  nSuccessRate: number | null;
}

/** Cheap current values for the timer screen. Input newest first (as in the data store). */
export function quickStats(aNewestFirst: readonly TimedResult[]): QuickStats {
  const current = (nSize: number) =>
    aNewestFirst.length < nSize ? null : averageOfValues(aNewestFirst.slice(0, nSize).map(effectiveMs));
  return {
    nCount: aNewestFirst.length,
    nMeanMs: sessionMean(aNewestFirst.map(effectiveMs)),
    nAo5: current(5),
    nAo12: current(12),
    nAo100: current(100),
    nWo50: aNewestFirst.length < 50 ? null : weightedOfValues(aNewestFirst.slice(0, 50).map(effectiveMs)),
    nSuccessRate: aNewestFirst.length === 0 ? null : aNewestFirst.filter((s) => s.penalty !== "dnf").length / aNewestFirst.length,
  };
}

export interface BldStats {
  nAttempts: number;
  nSuccesses: number;
  /** 0..1 */
  nSuccessRate: number | null;
  nSuccessMeanMs: number | null;
  nMemoMeanMs: number | null;
  nExecMeanMs: number | null;
}

/** Blindfolded: success rate, mean of successes, memo (phase 1) / exec (rest) from multiphase splits. */
export function bldStats(aSolves: readonly StatInput[]): BldStats {
  const aSuccess = aSolves.filter((s) => s.penalty !== "dnf");
  const aMemo: number[] = [];
  const aExec: number[] = [];
  for (const solve of aSuccess) {
    const aSplits = solve.phasesMs;
    if (!aSplits || aSplits.length < 2) continue;
    const nMemo = aSplits[0] as number;
    aMemo.push(nMemo);
    aExec.push(solve.timeMs - nMemo);
  }
  return {
    nAttempts: aSolves.length,
    nSuccesses: aSuccess.length,
    nSuccessRate: aSolves.length === 0 ? null : aSuccess.length / aSolves.length,
    nSuccessMeanMs: sessionMean(aSuccess.map(effectiveMs)),
    nMemoMeanMs: meanOfValues(aMemo),
    nExecMeanMs: meanOfValues(aExec),
  };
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
