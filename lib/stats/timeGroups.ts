/*
 * Times tab layout (Tobi's redesign 2026-12-17): the shown list split into groups (days when sorted
 * by date, time ranges when sorted by time), PR ranks of the fastest singles and the jump marks of
 * the scrubber at the right edge.
 */
import { DNF } from "./average";
import { dayKey, shiftKey } from "./daily";

/** Number of PR ranks shown: none below 5 solves, then one per 50 solves, at least 1, at most 10. */
export function prRankCount(nSolves: number): number {
  if (nSolves < 5) return 0;
  return Math.min(10, Math.max(1, Math.floor(nSolves / 50)));
}

/**
 * PR rank (1 = fastest) of the fastest singles. `aValues` are the shown values of every solve of the
 * session (DNF = Infinity), in any order; equal values rank by their position (earlier = better).
 */
export function prRanks<T>(aItems: readonly T[], value: (item: T) => number): Map<T, number> {
  const nCount = prRankCount(aItems.length);
  const aSorted = aItems
    .map((item, nIndex) => ({ item, nIndex, nValue: value(item) }))
    .filter((e) => e.nValue !== DNF)
    .sort((a, b) => (a.nValue === b.nValue ? a.nIndex - b.nIndex : a.nValue - b.nValue));
  return new Map(aSorted.slice(0, nCount).map((e, i) => [e.item, i + 1]));
}

export interface TimeGroup<T> {
  /** Stable key (day key, bucket start or "dnf"). */
  sKey: string;
  /** Header text ("Today", "Mon, 14 Dec", "9 s", "DNF"); null = no header (one plain group). */
  sLabel: string | null;
  items: T[];
}

const N_DAY_MS = 86_400_000;
export const A_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
export const A_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function dayLabel(sKey: string, sToday: string, sYesterday: string, nYear: number): string {
  if (sKey === sToday) return "Today";
  if (sKey === sYesterday) return "Yesterday";
  const [sY, sM, sD] = sKey.split("-");
  const date = new Date(Number(sY), Number(sM) - 1, Number(sD));
  // Fixed short names: en-GB writes "Sept".
  const sDay = `${A_WEEKDAYS[date.getDay()]} ${date.getDate()} ${A_MONTHS[date.getMonth()]}`;
  return date.getFullYear() === nYear ? sDay : `${sDay} ${date.getFullYear()}`;
}

/** Consecutive items with the same key form one group (the list keeps its order). */
function runs<T>(aItems: readonly T[], keyOf: (item: T) => string, labelOf: (sKey: string) => string | null): TimeGroup<T>[] {
  const aGroups: TimeGroup<T>[] = [];
  for (const item of aItems) {
    const sKey = keyOf(item);
    const last = aGroups[aGroups.length - 1];
    if (last && last.sKey === sKey) last.items.push(item);
    else aGroups.push({ sKey, sLabel: labelOf(sKey), items: [item] });
  }
  return aGroups;
}

/** Groups by the day of `createdAt` (the "day starts at" setting applies). */
export function groupByDay<T>(aItems: readonly T[], createdAt: (item: T) => number, nDayStartHour: number, nNowMs: number): TimeGroup<T>[] {
  const sToday = dayKey(nNowMs, nDayStartHour);
  // Calendar arithmetic: "now - 24 h" is the wrong day in the first hour after a DST change.
  const sYesterday = shiftKey(sToday, -1);
  const nYear = new Date(nNowMs).getFullYear();
  return runs(aItems, (item) => dayKey(createdAt(item), nDayStartHour), (sKey) => dayLabel(sKey, sToday, sYesterday, nYear));
}

/** Bucket width for grouping by time: whole seconds for fast events, wider ranges for slow ones. */
export function bucketWidthMs(aValues: readonly number[]): number {
  const aFinite = aValues.filter((n) => n !== DNF).sort((a, b) => a - b);
  const nMedian = aFinite[Math.floor(aFinite.length / 2)] ?? 0;
  if (nMedian < 20_000) return 1000;
  if (nMedian < 60_000) return 5000;
  if (nMedian < 300_000) return 10_000;
  return 60_000;
}

function shortTime(nMs: number): string {
  const nSeconds = Math.round(nMs / 1000);
  if (nSeconds < 60) return String(nSeconds);
  return `${Math.floor(nSeconds / 60)}:${String(nSeconds % 60).padStart(2, "0")}`;
}

export function bucketLabel(nStartMs: number, nWidthMs: number): string {
  if (nWidthMs === 1000 && nStartMs < 60_000) return `${shortTime(nStartMs)} s`;
  const nEnd = nStartMs + nWidthMs;
  if (nEnd <= 60_000) return `${Math.round(nStartMs / 1000)}-${Math.round(nEnd / 1000)} s`;
  return `${shortTime(nStartMs)}-${shortTime(nEnd)}`;
}

/** Groups a list sorted by time into time ranges; DNFs form their own group. */
export function groupByTime<T>(aItems: readonly T[], value: (item: T) => number): TimeGroup<T>[] {
  const nWidth = bucketWidthMs(aItems.map(value));
  return runs(
    aItems,
    (item) => {
      const nValue = value(item);
      return nValue === DNF ? "dnf" : String(Math.floor(nValue / nWidth) * nWidth);
    },
    (sKey) => (sKey === "dnf" ? "DNF" : bucketLabel(Number(sKey), nWidth)),
  );
}

/** A jump mark of the scrubber: where a month (date order) or a time range starts. */
export interface JumpMark {
  /** Short text at the edge ("Dec", "2025", "9 s"). */
  sShort: string;
  /** Text of the bubble while dragging ("December 2026", "9 s"). */
  sLong: string;
  nCount: number;
  /** Index of the first group of the mark. */
  nGroup: number;
}

/** One mark per month (date order): the month name, or the year where the year changes. */
export function monthMarks<T>(aGroups: readonly TimeGroup<T>[], createdAt: (item: T) => number, nNowMs: number): JumpMark[] {
  const nYear = new Date(nNowMs).getFullYear();
  const aMarks: (JumpMark & { nYear: number; nMonth: number })[] = [];
  aGroups.forEach((group, nGroup) => {
    for (const item of group.items) {
      const date = new Date(createdAt(item));
      const last = aMarks[aMarks.length - 1];
      if (last && last.nYear === date.getFullYear() && last.nMonth === date.getMonth()) {
        last.nCount++;
        continue;
      }
      const bYearChange = date.getFullYear() !== nYear && (!last || last.nYear !== date.getFullYear());
      aMarks.push({
        sShort: bYearChange ? String(date.getFullYear()) : A_MONTHS[date.getMonth()] ?? "",
        sLong: date.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
        nCount: 1,
        nGroup,
        nYear: date.getFullYear(),
        nMonth: date.getMonth(),
      });
    }
  });
  return aMarks.map(({ sShort, sLong, nCount, nGroup }) => ({ sShort, sLong, nCount, nGroup }));
}

/** ISO week of a local date: its year (of the week's Thursday) and number 1-53, and the Monday it starts on. */
function isoWeek(date: Date): { nYear: number; nWeek: number; monday: Date } {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7));
  const thursday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 3);
  const firstThursday = new Date(thursday.getFullYear(), 0, 4);
  firstThursday.setDate(firstThursday.getDate() - ((firstThursday.getDay() + 6) % 7) + 3);
  const nWeek = 1 + Math.round((thursday.getTime() - firstThursday.getTime()) / (7 * N_DAY_MS));
  return { nYear: thursday.getFullYear(), nWeek, monday };
}

/** One mark per calendar week (date order): "W51", bubble "Week 51, 14-20 Dec". */
export function weekMarks<T>(aGroups: readonly TimeGroup<T>[], createdAt: (item: T) => number): JumpMark[] {
  const aMarks: (JumpMark & { sKey: string })[] = [];
  aGroups.forEach((group, nGroup) => {
    for (const item of group.items) {
      const week = isoWeek(new Date(createdAt(item)));
      const sKey = `${week.nYear}-${week.nWeek}`;
      const last = aMarks[aMarks.length - 1];
      if (last && last.sKey === sKey) {
        last.nCount++;
        continue;
      }
      const sunday = new Date(week.monday.getFullYear(), week.monday.getMonth(), week.monday.getDate() + 6);
      const sStart = week.monday.getMonth() === sunday.getMonth() ? String(week.monday.getDate()) : `${week.monday.getDate()} ${A_MONTHS[week.monday.getMonth()] ?? ""}`;
      aMarks.push({ sKey, sShort: `W${week.nWeek}`, sLong: `Week ${week.nWeek}, ${sStart}-${sunday.getDate()} ${A_MONTHS[sunday.getMonth()] ?? ""}`, nCount: 1, nGroup });
    }
  });
  return aMarks.map(({ sShort, sLong, nCount, nGroup }) => ({ sShort, sLong, nCount, nGroup }));
}

/** Fewest marks for the scrubber to be worth its space (Tobi 2026-12-17: only when it makes sense). */
export const N_MIN_MARKS = 3;

/** Date order: months from 3 months on, else calendar weeks from 3 weeks on, else none (no scrubber). */
export function dateMarks<T>(aGroups: readonly TimeGroup<T>[], createdAt: (item: T) => number, nNowMs: number): JumpMark[] {
  const aMonths = monthMarks(aGroups, createdAt, nNowMs);
  if (aMonths.length >= N_MIN_MARKS) return aMonths;
  const aWeeks = weekMarks(aGroups, createdAt);
  return aWeeks.length >= N_MIN_MARKS ? aWeeks : [];
}

/** One mark per group (time order). */
export function groupMarks<T>(aGroups: readonly TimeGroup<T>[]): JumpMark[] {
  // The edge shows where a range starts ("35 s", "1:30"), the bubble the whole range.
  return aGroups.map((group, nGroup) => ({ sShort: (group.sLabel ?? "").replace(/-[^ ]+/, ""), sLong: group.sLabel ?? "", nCount: group.items.length, nGroup }));
}

/** Share of the other values that are slower than `nValue` (0-100, rounded down); null without others or for a DNF. */
export function fasterThanPercent(nValue: number, aAllValues: readonly number[]): number | null {
  if (nValue === DNF || aAllValues.length < 2) return null;
  const nSlower = aAllValues.filter((n) => n > nValue).length;
  return Math.floor((nSlower / (aAllValues.length - 1)) * 100);
}
