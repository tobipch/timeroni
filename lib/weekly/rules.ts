import { averageSize, formatRecord, singleValue } from "@/lib/records/records";
import type { EventId } from "@/lib/scramble/events";
import { formatResult, type Penalty } from "@/lib/timer/time";

/*
 * Weekly Competition (Tools, user request, approved prototype 2026-12-24): the same scrambles for everyone from
 * Monday to Sunday (UTC), all 17 WCA events and FTO. Values are compared in the WCA's units (lib/records):
 * centiseconds, FMC moves (mean x 100), MultiBLD's encoded result. Smaller is better, null = DNF.
 */

/** In the order of the event grid. */
export const A_WEEKLY_EVENTS = ["333", "222", "444", "555", "666", "777", "333oh", "333bf", "333fm", "clock", "minx", "pyram", "skewb", "sq1", "444bf", "555bf", "333mbf", "fto"] as const satisfies readonly EventId[];
export type WeeklyEventId = (typeof A_WEEKLY_EVENTS)[number];

const N_DAY_MS = 86_400_000;
const N_WEEK_MS = 7 * N_DAY_MS;
/** Weeks are named by their Monday (UTC) as a number, 20261221. The first competition: */
export const N_FIRST_WEEK = 20261221;
/** Results of attempts that were started in time are taken for so long after the end (a MultiBLD takes an hour). */
export const N_WEEK_GRACE_MS = 2 * 3_600_000;
/** An FMC solution has to arrive within the hour (WCA E2) and a little time to send it. */
export const N_FMC_SEND_MS = 65 * 60_000;
export const N_WEEKLY_MULTI_MAX = 60;
/** Medals: places count in events with a result of at least so many people. */
export const N_MEDAL_PEOPLE = 4;

function dayNumber(nMs: number): number {
  const d = new Date(nMs);
  return d.getUTCFullYear() * 10_000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}

export function weekStartMs(nWeek: number): number {
  return Date.UTC(Math.floor(nWeek / 10_000), (Math.floor(nWeek / 100) % 100) - 1, nWeek % 100);
}
export const weekEndMs = (nWeek: number): number => weekStartMs(nWeek) + N_WEEK_MS;

/** The week a moment belongs to. */
export function weekOf(nMs: number): number {
  const nDay = Math.floor(nMs / N_DAY_MS);
  // Day 0 (1970-01-01) was a Thursday.
  return dayNumber((nDay - ((nDay + 3) % 7)) * N_DAY_MS);
}

/** The week n weeks later (or earlier). */
export const shiftWeek = (nWeek: number, n: number): number => dayNumber(weekStartMs(nWeek) + n * N_WEEK_MS);

/** A week that exists: a Monday, not before the first competition, not in the future. */
export function isWeek(nWeek: number, nNow: number): boolean {
  return nWeek >= N_FIRST_WEEK && nWeek <= weekOf(nNow) && weekOf(weekStartMs(nWeek)) === nWeek;
}

/** ISO week number ("Week 52"): the week of its Thursday. */
export function isoWeekNumber(nWeek: number): number {
  const nThursday = weekStartMs(nWeek) + 3 * N_DAY_MS;
  return Math.floor((nThursday - Date.UTC(new Date(nThursday).getUTCFullYear(), 0, 1)) / N_WEEK_MS) + 1;
}

/** "5 days left", "3 hours left", "12 minutes left". */
export function timeLeftText(nWeek: number, nNow: number): string {
  const nLeft = weekEndMs(nWeek) - nNow;
  if (nLeft <= 0) return "Over";
  const text = (n: number, sUnit: string) => `${n} ${sUnit}${n === 1 ? "" : "s"} left`;
  if (nLeft >= N_DAY_MS) return text(Math.floor(nLeft / N_DAY_MS), "day");
  if (nLeft >= 3_600_000) return text(Math.floor(nLeft / 3_600_000), "hour");
  return text(Math.max(1, Math.floor(nLeft / 60_000)), "minute");
}

/** "Dec 21 to 27", "Dec 28 to Jan 3". */
export function weekDatesText(nWeek: number): string {
  const nStart = weekStartMs(nWeek);
  const nLast = nStart + 6 * N_DAY_MS;
  const month = (n: number) => new Date(n).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  const day = (n: number) => new Date(n).getUTCDate();
  return `${month(nStart)} ${day(nStart)} to ${month(nStart) === month(nLast) ? "" : `${month(nLast)} `}${day(nLast)}`;
}

export interface WeeklyFormat {
  nAttempts: number;
  sName: string;
}

/** Blind events are ranked by the best single, as at competitions (WCA 9b3, 9b5, 9b6; user request). */
export const isBestOf = (event: WeeklyEventId): boolean => event === "333bf" || event === "444bf" || event === "555bf" || event === "333mbf";

export function weeklyFormat(event: WeeklyEventId): WeeklyFormat {
  if (event === "333mbf") return { nAttempts: 1, sName: "One attempt" };
  if (isBestOf(event)) return event === "333bf" ? { nAttempts: 5, sName: "Best of 5" } : { nAttempts: 3, sName: "Best of 3" };
  return averageSize(event)?.bMean ? { nAttempts: 3, sName: "Mean of 3" } : { nAttempts: 5, sName: "Average of 5" };
}

/** A result as stored: the time without its penalty; FMC: moves x 1000; MultiBLD: cubes and time. */
export interface WeeklyResult {
  nTimeMs: number;
  penalty: Penalty;
  nSolved?: number | null;
  nCubes?: number | null;
}

/** One attempt in WCA units, null = DNF. */
export function attemptValue(event: WeeklyEventId, result: WeeklyResult): number | null {
  const bMulti = event === "333mbf";
  return singleValue({ event, timeMs: result.nTimeMs, penalty: result.penalty, ...(bMulti ? { multi: { solved: result.nSolved ?? 0, attempted: result.nCubes ?? 0 } } : {}) });
}

export interface EntryValue {
  /** The ranked result (average, mean, best single, MultiBLD), null = DNF. */
  nValue: number | null;
  nBest: number | null;
}

/** The result of an event; attempts that are missing (the week is over) count as DNF. */
export function entryValue(event: WeeklyEventId, aResults: readonly WeeklyResult[]): EntryValue {
  const { nAttempts } = weeklyFormat(event);
  const aValues = aResults.slice(0, nAttempts).map((r) => attemptValue(event, r) ?? Infinity);
  while (aValues.length < nAttempts) aValues.push(Infinity);
  aValues.sort((a, b) => a - b);
  const nBest = aValues[0] ?? Infinity;
  const finite = (n: number): number | null => (Number.isFinite(n) ? n : null);
  if (isBestOf(event)) return { nValue: finite(nBest), nBest: finite(nBest) };
  const aCounted = nAttempts === 5 ? aValues.slice(1, 4) : aValues;
  // FMC means are moves x 100, times are centiseconds.
  const nMean = (aCounted.reduce((a, b) => a + b, 0) / 3) * (event === "333fm" ? 100 : 1);
  return { nValue: finite(Math.round(nMean)), nBest: finite(nBest) };
}

const orInfinity = (n: number | null): number => n ?? Infinity;

/** Negative when a is better: result first, then the best single (WCA 9f). */
function compareEntries(a: EntryValue, b: EntryValue): number {
  const compare = (x: number, y: number) => (x === y ? 0 : x < y ? -1 : 1);
  return compare(orInfinity(a.nValue), orInfinity(b.nValue)) || compare(orInfinity(a.nBest), orInfinity(b.nBest));
}

/** Sorted with places; equal results share a place. */
export function rankEntries<T extends EntryValue>(aEntries: readonly T[]): (T & { nPlace: number })[] {
  const aSorted = [...aEntries].sort(compareEntries);
  let nPlace = 1;
  return aSorted.map((entry, i) => {
    const previous = aSorted[i - 1];
    if (previous && compareEntries(previous, entry) !== 0) nPlace = i + 1;
    return { ...entry, nPlace };
  });
}

/** The ranked result as text: "12.34", "DNF", FMC "27.33", MultiBLD "7/8 52:10". */
export function valueText(event: WeeklyEventId, nValue: number | null): string {
  if (nValue === null) return "DNF";
  return formatRecord(nValue, isBestOf(event) ? "single" : "average", event);
}

/** One attempt as text; +2 is marked as everywhere ("14.34+"). */
export function attemptText(event: WeeklyEventId, result: WeeklyResult): string {
  if (event === "333mbf") return valueText(event, attemptValue(event, result));
  return formatResult(result.nTimeMs, result.penalty, event === "333fm" ? "moves" : 2);
}

/** All attempts of a finished average of 5 as at competitions: the best and the worst, which do not count, in brackets. */
export function attemptTexts(event: WeeklyEventId, aResults: readonly WeeklyResult[]): string[] {
  const aTexts = aResults.map((r) => attemptText(event, r));
  if (isBestOf(event) || weeklyFormat(event).nAttempts !== 5 || aResults.length !== 5) return aTexts;
  const aValues = aResults.map((r) => attemptValue(event, r) ?? Infinity);
  const nBest = aValues.indexOf(Math.min(...aValues));
  // Five equal times: the last one is the worst.
  const nWorst = aValues.lastIndexOf(Math.max(...aValues));
  return aTexts.map((sText, i) => (i === nBest || i === nWorst ? `(${sText})` : sText));
}

export interface WeeklyReference {
  /** Official WCA result and the usual result in Timeroni, in the units of the ranked result. */
  nOfficial: number | null;
  nUsual: number | null;
  /** World record in the same units. */
  nRecord: number | null;
}

const pointsOf = (nValue: number): number => 99 - Math.floor(nValue / 10_000_000);

/**
 * Not realistic without a look by an admin: more than a third faster than both the official and the usual result,
 * or better than the world record. Without either of them: under twice the world record.
 */
export function isUnrealistic(event: WeeklyEventId, nValue: number | null, reference: WeeklyReference): boolean {
  if (nValue === null) return false;
  const { nRecord } = reference;
  if (nRecord !== null && nValue < nRecord) return true;
  const aKnown = [reference.nOfficial, reference.nUsual].filter((n): n is number => n !== null);
  if (event === "333mbf") {
    const nPoints = pointsOf(nValue);
    if (aKnown.length > 0) return nPoints > 1.5 * Math.max(2, ...aKnown.map(pointsOf));
    return nRecord !== null && nPoints > pointsOf(nRecord) / 2;
  }
  if (aKnown.length > 0) return nValue < (Math.min(...aKnown) * 2) / 3;
  return nRecord !== null && nValue < nRecord * 2;
}
