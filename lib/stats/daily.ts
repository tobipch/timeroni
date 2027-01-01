import { averageOfValues, DNF, effectiveMs, type TimedResult } from "./average";
import { rollingAverage } from "./rolling";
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

/** How many solves (newest first) were done since a moment. */
export function countSince(aNewestFirst: readonly { createdAt: number }[], nSinceMs: number): number {
  const nFirstOlder = aNewestFirst.findIndex((s) => s.createdAt < nSinceMs);
  return nFirstOlder < 0 ? aNewestFirst.length : nFirstOlder;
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
  // Rolling windows (sorted window, no per-window sort), then the exact rounded value of the best one:
  // rounding is monotonic, so the best rounded average is the rounded best raw average.
  let nBestIndex = -1;
  let nBestRaw = DNF;
  rollingAverage(aValues, nSize).forEach((nRaw, i) => {
    if (nRaw !== null && nRaw !== DNF && nRaw < nBestRaw) {
      nBestRaw = nRaw;
      nBestIndex = i;
    }
  });
  return nBestIndex < 0 ? null : averageOfValues(aValues.slice(nBestIndex + 1 - nSize, nBestIndex + 1));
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

/** Solves (any order) grouped by day: days and the solves of a day oldest first. */
export function groupByDay(aSolves: readonly DailySolve[], nDayStartHour: number): Map<string, DailySolve[]> {
  const mGroups = new Map<string, DailySolve[]>();
  // Sorted solves come day by day: a new key (Date work) only when a solve leaves the current local date.
  // The range is in the same shifted time dayKey uses, so the key is always the one dayKey gives.
  let nFrom = 0;
  let nTo = -1;
  let sDayKey = "";
  for (const solve of [...aSolves].sort((a, b) => a.createdAt - b.createdAt)) {
    const nShifted = solve.createdAt - nDayStartHour * N_HOUR_MS;
    if (nShifted < nFrom || nShifted >= nTo) {
      const date = new Date(nShifted);
      sDayKey = localKey(date);
      nFrom = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
      nTo = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
    }
    const sKey = sDayKey;
    const aDay = mGroups.get(sKey);
    if (aDay) aDay.push(solve);
    else mGroups.set(sKey, [solve]);
  }
  return mGroups;
}

export function summarizeDays(aSolves: readonly DailySolve[], nDayStartHour: number): Map<string, DaySummary> {
  return new Map([...groupByDay(aSolves, nDayStartHour)].map(([sKey, aDay]) => [sKey, summarize(sKey, aDay)]));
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

/** The longest run of days with solves, and its last day. */
export function longestPracticeStreak(mDays: ReadonlyMap<string, DaySummary>): { nDays: number; sEnd: string } {
  const best = { nDays: 0, sEnd: "" };
  let n = 0;
  let sNext = "";
  for (const sKey of [...mDays.keys()].sort()) {
    n = sKey === sNext ? n + 1 : 1;
    sNext = shiftKey(sKey, 1);
    if (n >= best.nDays) {
      best.nDays = n;
      best.sEnd = sKey;
    }
  }
  return best;
}

/** A whole year as columns of Monday ... Sunday; null = not in this year or after today. */
export function yearHeatmapKeys(nYear: number, sToday: string): (string | null)[] {
  const sFirst = `${nYear}-01-01`;
  const sLast = `${nYear}-12-31`;
  const aKeys: (string | null)[] = Array.from({ length: weekdayOf(sFirst) }, () => null);
  for (let sKey = sFirst; sKey <= sLast; sKey = shiftKey(sKey, 1)) aKeys.push(sKey > sToday ? null : sKey);
  return aKeys;
}

/**
 * Shades by rank among the days with solves (year heatmap): one huge day does not make all others pale.
 */
export function heatByRank(aCounts: readonly number[]): (nCount: number) => number {
  const aSorted = aCounts.filter((n) => n > 0).sort((a, b) => a - b);
  const [nLow, nMid, nHigh] = [0.25, 0.55, 0.85].map((nShare) => aSorted[Math.floor(aSorted.length * nShare)] ?? 0) as [number, number, number];
  return (nCount) => (nCount <= 0 ? 0 : nCount >= nHigh ? 4 : nCount >= nMid ? 3 : nCount >= nLow ? 2 : 1);
}

/** Shade 0 (no solves) ... 4 (most) relative to the busiest day shown. */
export function heatLevel(nCount: number, nMax: number): number {
  if (nCount <= 0 || nMax <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((nCount / nMax) * 4)));
}

export interface DayBar {
  /** 0.15 (fastest of the day) ... 1 (slowest); DNFs are 1. */
  nHeight: number;
  /** At or under the mean of the 30 days before the day. */
  bFast: boolean;
  bDnf: boolean;
}

function keyStartMs(sKey: string, nDayStartHour: number): number {
  const [nYear, nMonth, nDay] = sKey.split("-").map(Number) as [number, number, number];
  return new Date(nYear, nMonth - 1, nDay, nDayStartHour).getTime();
}

/**
 * The day's solves as small bars, oldest first (user choice "C2": the parts of the old "Today" card that
 * stay). The reference is the mean of the 30 days before the day, or the day's own mean without them.
 */
export function dayBars(aSolves: readonly DailySolve[], sDay: string, nDayStartHour: number): { aBars: DayBar[]; nBaseMs: number | null } {
  const nStart = keyStartMs(sDay, nDayStartHour);
  const nEnd = keyStartMs(shiftKey(sDay, 1), nDayStartHour);
  const nFrom = keyStartMs(shiftKey(sDay, -30), nDayStartHour);
  const aDay = aSolves.filter((s) => s.createdAt >= nStart && s.createdAt < nEnd).sort((a, b) => a.createdAt - b.createdAt);
  const aBefore = aSolves.filter((s) => s.createdAt >= nFrom && s.createdAt < nStart);
  const aValues = aDay.map(effectiveMs);
  const nBaseMs = sessionMean((aBefore.length > 0 ? aBefore : aDay).map(effectiveMs));
  const aOk = aValues.filter((n) => n !== DNF);
  const nMin = aOk.length > 0 ? Math.min(...aOk) : 0;
  const nRange = aOk.length > 0 ? Math.max(...aOk) - nMin : 0;
  const aBars = aValues.map((nValue) =>
    nValue === DNF
      ? { nHeight: 1, bFast: false, bDnf: true }
      : { nHeight: nRange > 0 ? 0.15 + 0.85 * ((nValue - nMin) / nRange) : 0.6, bFast: nBaseMs !== null && nValue <= nBaseMs, bDnf: false },
  );
  return { aBars, nBaseMs };
}
