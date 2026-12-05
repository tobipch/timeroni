import { averageOfValues, DNF, effectiveMs, type TimedResult } from "./average";
import { sessionMean } from "./summary";

/*
 * Daily statistics (user request, approved prototype "Timeroni Tools"): solves grouped by local day. A day
 * may start after midnight (setting "Day Starts At", 0-6 h) so a late session counts to the evening before.
 */

export interface DailySolve extends TimedResult {
  createdAt: number;
  /** FMC results are move counts (moves x 1000), not durations: they add nothing to the solving time. */
  event?: string;
}

export interface DaySummary {
  /** Local date "YYYY-MM-DD" of the day. */
  sKey: string;
  nCount: number;
  /** Mean of the non-DNF results (+2 included), exact. */
  nMeanMs: number | null;
  nBestMs: number | null;
  nBestAo5Ms: number | null;
  nBestAo12Ms: number | null;
  /** Sum of the raw times of every attempt (time spent solving). */
  nSolvingMs: number;
}

const N_HOUR_MS = 3_600_000;

function localKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The day a moment belongs to. */
export function dayKey(nMs: number, nDayStartHour: number): string {
  return localKey(new Date(nMs - nDayStartHour * N_HOUR_MS));
}

/** The moment the day containing nMs began (local time, nDayStartHour after midnight). */
export function dayStartMs(nMs: number, nDayStartHour: number): number {
  const date = new Date(nMs - nDayStartHour * N_HOUR_MS);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), nDayStartHour).getTime();
}

/** A local date key moved by whole days (calendar arithmetic, safe across DST changes). */
export function shiftKey(sKey: string, nDays: number): string {
  const [nYear, nMonth, nDay] = sKey.split("-").map(Number) as [number, number, number];
  return localKey(new Date(nYear, nMonth - 1, nDay + nDays));
}

/** Monday = 0 ... Sunday = 6 of a date key. */
export function weekdayOf(sKey: string): number {
  const [nYear, nMonth, nDay] = sKey.split("-").map(Number) as [number, number, number];
  return (new Date(nYear, nMonth - 1, nDay).getDay() + 6) % 7;
}

/** Best average of N consecutive results within a list (DNF averages only if nothing else exists). */
export function bestWindow(aValues: readonly number[], nSize: number): number | null {
  let nBest: number | null = null;
  for (let i = 0; i + nSize <= aValues.length; i++) {
    const nAvg = averageOfValues(aValues.slice(i, i + nSize));
    if (nAvg === null) continue;
    if (nBest === null || nBest === DNF || (nAvg !== DNF && nAvg < nBest)) nBest = nAvg;
  }
  return nBest === DNF ? null : nBest;
}

function summarize(sKey: string, aSolves: readonly DailySolve[]): DaySummary {
  const aValues = aSolves.map(effectiveMs);
  const aOk = aValues.filter((n) => n !== DNF);
  return {
    sKey,
    nCount: aSolves.length,
    nMeanMs: sessionMean(aValues),
    nBestMs: aOk.length > 0 ? Math.min(...aOk) : null,
    nBestAo5Ms: bestWindow(aValues, 5),
    nBestAo12Ms: bestWindow(aValues, 12),
    nSolvingMs: aSolves.reduce((n, s) => n + (s.event === "333fm" ? 0 : s.timeMs), 0),
  };
}

/** Solves (any order) grouped by day; the solves of a day are taken oldest first. */
export function summarizeDays(aSolves: readonly DailySolve[], nDayStartHour: number): Map<string, DaySummary> {
  const mGroups = new Map<string, DailySolve[]>();
  for (const solve of [...aSolves].sort((a, b) => a.createdAt - b.createdAt)) {
    const sKey = dayKey(solve.createdAt, nDayStartHour);
    const aDay = mGroups.get(sKey);
    if (aDay) aDay.push(solve);
    else mGroups.set(sKey, [solve]);
  }
  return new Map([...mGroups].map(([sKey, aDay]) => [sKey, summarize(sKey, aDay)]));
}

/** Days in a row with solves, ending today (or yesterday while today has none yet). */
export function practiceStreak(mDays: ReadonlyMap<string, DaySummary>, sToday: string): number {
  let sKey = mDays.has(sToday) ? sToday : shiftKey(sToday, -1);
  let n = 0;
  while (mDays.has(sKey)) {
    n++;
    sKey = shiftKey(sKey, -1);
  }
  return n;
}

/**
 * The heatmap's days: nWeeks columns of Monday ... Sunday, the last column holding today; days after
 * today are null.
 */
export function heatmapKeys(sToday: string, nWeeks: number): (string | null)[] {
  const sFirst = shiftKey(sToday, -weekdayOf(sToday) - (nWeeks - 1) * 7);
  return Array.from({ length: nWeeks * 7 }, (_, i) => {
    const sKey = shiftKey(sFirst, i);
    return sKey > sToday ? null : sKey;
  });
}

/** Shade 0 (no solves) ... 4 (most) relative to the busiest day shown. */
export function heatLevel(nCount: number, nMax: number): number {
  if (nCount <= 0 || nMax <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((nCount / nMax) * 4)));
}
