import type { Session, Solve } from "@/lib/db/schema";
import { averageSize, centis, isOfficialScramble, singleValue } from "@/lib/records/records";
import { A_EVENT_IDS, countKindOf, type EventId } from "@/lib/scramble/events";
import { DNF, effectiveMs } from "@/lib/stats/average";
import { dayKey, shiftKey } from "@/lib/stats/daily";
import { rollingAverage, rollingMean } from "@/lib/stats/rolling";
import type { OfficialPr } from "./prs";

/*
 * What stands behind a new official PR: the practice of that event in the days before the competition, and
 * where the official result lies among the results at home. Computed on the device.
 */

export const N_PRACTICE_DAYS = 30;
/** Fewer solves are no practice (FMC and MultiBLD: one attempt counts). */
const N_MIN_SOLVES = 5;
/** Fewer results at home say nothing about the official one. */
const N_MIN_COMPARED = 5;

interface HomeComparison {
  nCount: number;
  /** Results at home that were worse than the official one (a DNF is worse, a tie not). */
  nWorse: number;
  /** Mean at home without DNFs, WCA units; null for MultiBLD. */
  nMean: number | null;
}

export interface ComparedPr extends OfficialPr {
  /** null = too few results at home. */
  home: HomeComparison | null;
}

/** The PRs of one event at one competition, with the practice before it. */
export interface PrNews {
  event: EventId;
  aPrs: ComparedPr[];
  sCompetition: string;
  sEnd: string;
  nSolves: number;
  /** Days with solves. */
  nDays: number;
}

function compare(aValues: readonly number[], pr: OfficialPr): HomeComparison | null {
  if (aValues.length < N_MIN_COMPARED) return null;
  const aFinished = aValues.filter((n) => n !== DNF);
  // MultiBLD values are a code (points, time, missed): fine to rank, not to add up.
  const bNumbers = pr.sEvent !== "333mbf" && aFinished.length > 0;
  return {
    nCount: aValues.length,
    nWorse: aValues.filter((n) => n > pr.nValue).length,
    nMean: bNumbers ? aFinished.reduce((a, b) => a + b, 0) / aFinished.length : null,
  };
}

/** Every WCA average at home, in WCA units; within one session, comp sim within one round. */
function homeAverages(aSolves: readonly Solve[], event: EventId): number[] {
  const size = averageSize(event);
  if (!size) return [];
  const mGroups = new Map<string, number[]>();
  for (const s of aSolves) {
    const sKey = `${s.sessionId}|${s.roundId ?? ""}`;
    const a = mGroups.get(sKey);
    if (a) a.push(effectiveMs(s));
    else mGroups.set(sKey, [effectiveMs(s)]);
  }
  return [...mGroups.values()]
    .flatMap((a) => (size.bMean ? rollingMean(a, size.nSize) : rollingAverage(a, size.nSize)))
    .filter((n) => n !== null)
    .map((nMs) => (nMs === DNF ? DNF : centis(nMs, true)));
}

function newsOf(event: EventId, aPrs: readonly OfficialPr[], aEventSolves: readonly Solve[], nDayStartHour: number): PrNews | null {
  const { sStart, sEnd, sCompetition } = aPrs[0] as OfficialPr;
  const sFirstDay = shiftKey(sStart, -N_PRACTICE_DAYS);
  const day = (s: Solve) => dayKey(s.createdAt, nDayStartHour);
  const aRecent = aEventSolves.filter((s) => day(s) >= sFirstDay && day(s) < sStart);
  if (aRecent.length < (countKindOf(event) ? 1 : N_MIN_SOLVES)) return null;

  const aHome = aRecent.filter(isOfficialScramble);
  return {
    event,
    aPrs: aPrs.map((pr) => ({ ...pr, home: compare(pr.kind === "single" ? aHome.map((s) => singleValue(s) ?? DNF) : homeAverages(aHome, event), pr) })),
    sCompetition,
    sEnd,
    nSolves: aRecent.length,
    nDays: new Set(aRecent.map(day)).size,
  };
}

/** One entry per event and competition with recent practice, newest competition first, then the most practised event. */
export function prNews(aPrs: readonly OfficialPr[], aSolves: readonly Solve[], aSessions: readonly Pick<Session, "id" | "type">[], nDayStartHour: number): PrNews[] {
  // Timer Only sessions have no puzzle.
  const aNoPuzzle = new Set(aSessions.filter((s) => s.type === "timeronly").map((s) => s.id));
  const aSorted = aSolves.filter((s) => !aNoPuzzle.has(s.sessionId)).sort((a, b) => a.createdAt - b.createdAt);
  const mGroups = new Map<string, OfficialPr[]>();
  for (const pr of aPrs) {
    const sKey = `${pr.sEvent}|${pr.sStart}|${pr.sCompetition}`;
    mGroups.set(sKey, [...(mGroups.get(sKey) ?? []), pr]);
  }
  return [...mGroups.values()]
    .flatMap((aGroup) => {
      const event = A_EVENT_IDS.find((id) => id === aGroup[0]?.sEvent);
      return event ? (newsOf(event, aGroup, aSorted.filter((s) => s.event === event), nDayStartHour) ?? []) : [];
    })
    .sort((a, b) => (a.sEnd === b.sEnd ? b.nSolves - a.nSolves : a.sEnd < b.sEnd ? 1 : -1));
}
