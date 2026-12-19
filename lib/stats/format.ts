import { formatAverageMs, formatMs, formatResult, type Penalty, type Precision, type TimePrecision } from "@/lib/timer/time";
import { formatMulti } from "./multi";
import { DNF } from "./average";

/** Formats a statistic: averages/means are rounded, singles truncated, to the shown precision. */
export function formatStat(nMs: number | null | undefined, nDp: Precision = 3, bSingle = false): string {
  if (nMs === null || nMs === undefined) return "-";
  if (nMs === DNF) return "DNF";
  return bSingle ? formatMs(nMs, nDp) : formatAverageMs(nMs, nDp);
}

/** Display precision for an event: FMC results are move counts, everything else times. */
export function precisionFor(event: string | null | undefined, nTimesDp: TimePrecision): Precision {
  return event === "333fm" ? "moves" : nTimesDp;
}

/** The shown result of a solve: MultiBLD as cubes and time ("7/8 52:10", "DNF (1/2)"), else the time. */
export function solveText(solve: { timeMs: number; penalty: Penalty; multi?: { solved: number; attempted: number } }, nDp: Precision): string {
  return solve.multi ? formatMulti(solve, true) : formatResult(solve.timeMs, solve.penalty, nDp);
}

/** Sum of the clock times of the solves ("time spent solving"): +2 is a penalty, not time, so it is left out. */
export function totalSolveMs(aSolves: readonly { timeMs: number }[]): number {
  return aSolves.reduce((nSum, solve) => nSum + solve.timeMs, 0);
}

/** A long duration in whole units, floored: "42 s", "6 min 56 s", "23 h 44 min". */
export function formatDuration(nMs: number): string {
  const nSeconds = Math.floor(nMs / 1000);
  const nHours = Math.floor(nSeconds / 3600);
  const nMinutes = Math.floor((nSeconds % 3600) / 60);
  if (nHours > 0) return `${nHours} h ${nMinutes} min`;
  if (nMinutes > 0) return `${nMinutes} min ${nSeconds % 60} s`;
  return `${nSeconds} s`;
}
