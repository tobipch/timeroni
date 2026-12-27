import type { Solve } from "@/lib/db/schema";
import { S_RECAP_DAY } from "./invite";
import { averageSize, isOfficialScramble, type RegionRecords } from "@/lib/records/records";
import { countKindOf, type EventId } from "@/lib/scramble/events";
import { DNF, effectiveMs } from "@/lib/stats/average";
import { dayKey, shiftKey } from "@/lib/stats/daily";
import { accountOverview, type OverviewSession, type StreakRecord } from "@/lib/stats/overview";
import { longestSuccessStreak } from "@/lib/stats/streak";

/*
 * "Your early days" (user request 2026-12-27, approved prototype): a recap of the first weeks with Timeroni, out
 * on 31 December 2026. It covers the time from the launch to the end of that day and stays readable afterwards.
 */

/** First day of the repository; nobody used Timeroni before. */
const S_LAUNCH = "2026-11-29";
/** Fewer solves make no story. */
const N_RECAP_MIN_SOLVES = 10;
const N_GAIN_SOLVES = 30;
const N_MIN_GAIN = 3;
/** The hour of the day needs some solves behind it. */
const N_HOUR_SOLVES = 100;
const N_MIN_FLAMES = 9;
/** Times the world record average: up to this an event is on the list, and the first one must be this close. */
const N_WR_LIST = 5;
const N_WR_CLOSE = 3.5;

export interface RecapEvent {
  event: EventId;
  nCount: number;
  /** Time with the timer running; 0 for FMC (moves). */
  nMs: number;
  best: Solve | null;
}
interface RecapGain {
  event: EventId;
  nFromMs: number;
  nToMs: number;
  nPercent: number;
}
interface RecapClose {
  event: EventId;
  nAverageMs: number;
  nRecordMs: number;
}

export interface Recap {
  nCount: number;
  nMs: number;
  first: Solve;
  /** Day keys. */
  sFrom: string;
  /** Every day from the first solve on: the event with the most time, null = no solve. */
  aDays: (EventId | null)[];
  nActiveDays: number;
  /** Most time first. */
  aEvents: RecapEvent[];
  mostSolves: RecapEvent;
  aGains: RecapGain[];
  aClose: RecapClose[];
  blind: { event: EventId; nCount: number; nSuccesses: number; nRow: number; best: Solve } | null;
  multi: { solved: number; attempted: number } | null;
  hours: { nPeak: number; nShare: number; event: EventId; aHours: { event: EventId; n: number }[][] } | null;
  flames: StreakRecord | null;
}

function countBy<T>(aItems: readonly T[], keyOf: (item: T) => EventId, weightOf: (item: T) => number): { event: EventId; n: number }[] {
  const m = new Map<EventId, number>();
  for (const item of aItems) m.set(keyOf(item), (m.get(keyOf(item)) ?? 0) + weightOf(item));
  return [...m].map(([event, n]) => ({ event, n })).sort((a, b) => b.n - a.n);
}

const solvingMs = (s: Solve) => (s.event === "333fm" ? 0 : s.timeMs);
const mean = (a: readonly number[]) => a.reduce((x, y) => x + y, 0) / a.length;

function gainOf(event: EventId, aSolves: readonly Solve[]): RecapGain | null {
  if (countKindOf(event) || event.endsWith("bf") || event === "relay") return null;
  const aMs = aSolves.filter(isOfficialScramble).map(effectiveMs).filter((n) => n !== DNF);
  if (aMs.length < 3 * N_GAIN_SOLVES) return null;
  const nFromMs = mean(aMs.slice(0, N_GAIN_SOLVES));
  const nToMs = mean(aMs.slice(-N_GAIN_SOLVES));
  const nPercent = Math.round((1 - nToMs / nFromMs) * 100);
  return nPercent >= N_MIN_GAIN ? { event, nFromMs, nToMs, nPercent } : null;
}

/** The solves of the early days, oldest first. */
function earlySolves(aAll: readonly Solve[], aSessions: readonly (OverviewSession & { createdAt: number })[], nDayStartHour: number): Solve[] {
  // Timer Only sessions have no puzzle.
  const mSessions = new Map(aSessions.map((s) => [s.id, s]));
  const aSolves = aAll.filter((s) => mSessions.has(s.sessionId) && mSessions.get(s.sessionId)?.type !== "timeronly");
  const day = (s: Solve) => dayKey(s.createdAt, nDayStartHour);
  // Solves from before the launch come from another timer: then only the time since the first session here counts.
  const nFirstSession = Math.min(...aSessions.map((s) => s.createdAt));
  const nFrom = aSolves.some((s) => day(s) < S_LAUNCH) ? nFirstSession : 0;
  return aSolves.filter((s) => s.createdAt >= nFrom && day(s) >= S_LAUNCH && day(s) <= S_RECAP_DAY).sort((a, b) => a.createdAt - b.createdAt);
}

export function buildRecap(aAll: readonly Solve[], aSessions: readonly (OverviewSession & { createdAt: number })[], nDayStartHour: number, nNow: number, records: RegionRecords | null): Recap | null {
  const aSolves = earlySolves(aAll, aSessions, nDayStartHour);
  const first = aSolves[0];
  if (!first || aSolves.length < N_RECAP_MIN_SOLVES) return null;
  const overview = accountOverview(aSolves, aSessions, nDayStartHour, nNow);

  const mByEvent = new Map<EventId, Solve[]>();
  for (const { event } of overview.aEvents) mByEvent.set(event, aSolves.filter((s) => s.event === event));
  const aEvents: RecapEvent[] = overview.aEvents
    .map(({ event, nCount, best }) => ({ event, nCount, best, nMs: (mByEvent.get(event) ?? []).reduce((n, s) => n + solvingMs(s), 0) }))
    .sort((a, b) => b.nMs - a.nMs || b.nCount - a.nCount);
  const mostSolves = [...aEvents].sort((a, b) => b.nCount - a.nCount)[0] as RecapEvent;

  const mDays = new Map<string, Solve[]>();
  for (const s of aSolves) {
    const sKey = dayKey(s.createdAt, nDayStartHour);
    const a = mDays.get(sKey);
    if (a) a.push(s);
    else mDays.set(sKey, [s]);
  }
  const sFrom = dayKey(first.createdAt, nDayStartHour);
  const sToday = dayKey(nNow, nDayStartHour);
  const sTo = sToday < S_RECAP_DAY ? sToday : S_RECAP_DAY;
  const aDays: (EventId | null)[] = [];
  // FMC has no time of its own: it only decides a day without anything else.
  for (let sKey = sFrom; sKey <= sTo; sKey = shiftKey(sKey, 1)) aDays.push(countBy(mDays.get(sKey) ?? [], (s) => s.event, (s) => solvingMs(s) + 1)[0]?.event ?? null);

  const aClose = overview.aEvents
    .flatMap(({ event, aAverages }) => {
      const nRecord = records?.events[event]?.wr.average;
      const nAverageMs = aAverages[0]?.nMs;
      return nRecord && nAverageMs && averageSize(event) && event !== "333fm" && !event.endsWith("bf") ? [{ event, nAverageMs, nRecordMs: nRecord * 10 }] : [];
    })
    .filter((c) => c.nAverageMs <= N_WR_LIST * c.nRecordMs)
    .sort((a, b) => a.nAverageMs / a.nRecordMs - b.nAverageMs / b.nRecordMs);

  const blindEvent = aEvents.find((e) => /^\d{3}bf$/.test(e.event) && e.best !== null);
  const aBlind = blindEvent ? (mByEvent.get(blindEvent.event) ?? []) : [];
  const multiBest = aEvents.find((e) => e.event === "333mbf")?.best?.multi ?? null;

  const aHours = Array.from({ length: 24 }, (_, nHour) => countBy(aSolves.filter((s) => new Date(s.createdAt).getHours() === nHour), (s) => s.event, () => 1));
  const aSums = aHours.map((a) => a.reduce((n, e) => n + e.n, 0));
  const nPeak = aSums.indexOf(Math.max(...aSums));

  return {
    nCount: aSolves.length,
    nMs: aSolves.reduce((n, s) => n + solvingMs(s), 0),
    first,
    sFrom,
    aDays,
    nActiveDays: mDays.size,
    aEvents,
    mostSolves,
    aGains: aEvents.flatMap(({ event }) => gainOf(event, mByEvent.get(event) ?? []) ?? []).sort((a, b) => b.nPercent - a.nPercent),
    aClose: aClose[0] && aClose[0].nAverageMs <= N_WR_CLOSE * aClose[0].nRecordMs ? aClose : [],
    blind: blindEvent?.best ? { event: blindEvent.event, nCount: aBlind.length, nSuccesses: aBlind.filter((s) => s.penalty !== "dnf").length, nRow: longestSuccessStreak(aBlind).nLength, best: blindEvent.best } : null,
    multi: multiBest,
    hours: aSolves.length >= N_HOUR_SOLVES ? { nPeak, nShare: (aSums[nPeak] ?? 0) / aSolves.length, event: aHours[nPeak]?.[0]?.event ?? first.event, aHours } : null,
    flames: overview.flames && overview.flames.nLength >= N_MIN_FLAMES ? overview.flames : null,
  };
}
