import type { Session, Solve } from "@/lib/db/schema";
import { averageSize, isOfficialScramble, singleValue } from "@/lib/records/records";
import { countKindOf, type EventId } from "@/lib/scramble/events";
import { DNF, effectiveMs } from "./average";
import { longestPracticeStreak, practiceStreak, dayKey, summarizeDays, type DaySummary } from "./daily";
import { compareMulti, isMultiDnf } from "./multi";
import { rollingAverage, rollingMean } from "./rolling";
import { longestSubMeanStreak, longestSuccessStreak, type LongestStreak } from "./streak";

/*
 * Numbers of the account overview (Settings, account row): everything over all sessions, computed on the
 * device from the stored solves. Bests, barriers and the trend take competition scrambles only (no practice
 * types); sessions without scrambles (Timer Only) count in the totals but belong to no event.
 */

export type OverviewSession = Pick<Session, "id" | "name" | "type">;

interface TimePoint {
  nAt: number;
  nMs: number;
}

interface Barrier {
  nMs: number;
  /** When it was broken for the first time. */
  nFirstAt: number;
  /** 0..1 of the last nRecent solves under it. */
  nShare: number;
}

export interface EventOverview {
  event: EventId;
  nCount: number;
  nFirstAt: number;
  /** Best result with a competition scramble; null = none (only DNFs or practice scrambles). */
  best: Solve | null;
  aAverages: { sLabel: string; nMs: number | null }[];
  /** Steps of the best single, oldest first. */
  aPbs: TimePoint[];
  aMonthMeans: TimePoint[];
  aBarriers: Barrier[];
  nRecent: number;
  /** Singles in WCA units (lib/records), to compare with the official PR. */
  aWcaSingles: number[];
}

export interface HourStat {
  nCount: number;
  /** Difference to the usual time in % (negative = faster); null = too few solves. */
  nSpeed: number | null;
}

export interface StreakRecord {
  nLength: number;
  nAt: number;
  sSession: string;
  event: EventId;
}

export interface OddFacts {
  favourite: { nMs: number; nTimes: number; event: EventId } | null;
  biggestDay: { sKey: string; nCount: number } | null;
  nNearMisses: number;
  longestWait: { nSolves: number; nMs: number; event: EventId } | null;
  nPlus2: number;
  /** 0 = Sunday; nFaster in %. */
  weekday: { nDay: number; nFaster: number } | null;
}

export interface AccountOverview {
  nCount: number;
  nSolvingMs: number;
  nMoves: number;
  nThisYear: number;
  nFirstAt: number | null;
  sToday: string;
  mDays: Map<string, DaySummary>;
  nStreakDays: number;
  longestDays: { nDays: number; sEnd: string };
  aHours: HourStat[];
  aEvents: EventOverview[];
  /** The badge above the timer: most solves in a row faster than the session mean; BLD: successes. */
  flames: StreakRecord | null;
  bldFlames: StreakRecord | null;
  facts: OddFacts;
}

/** Barriers in seconds. */
const A_BARRIERS_S = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180, 240, 300, 360, 420, 480, 600, 900, 1200, 1800];
const N_BARRIERS = 5;
const N_RECENT = 500;
/** Solves an hour or weekday needs before its speed says anything. */
const N_MIN_SPEED_SOLVES = 30;
/** A weekday that is less than 1 % faster is chance. */
const N_MIN_FASTER = 1;
const N_NEAR_MS = 100;
const N_MIN_WAIT = 10;

const isSpace = (nCode: number): boolean => nCode === 32 || (nCode >= 9 && nCode <= 13) || nCode === 160;

/** Face turns, rotations, clock and Square-1 moves of a scramble text. */
export function countMoves(sScramble: string): number {
  // Line by line: a relay has a labelled line ("2x2: R U") per puzzle, "3x3 #1: F" for repeated ones.
  return sScramble.split("\n").reduce((nSum, sLine) => {
    const nFrom = sLine.indexOf(":") + 1;
    // Square-1: "(1,0)/ (3,-3)/" = one move per pair and per slash.
    const bSquare1 = sLine.includes("(", nFrom);
    // Character by character: the account page counts every stored scramble, a regular expression takes several times longer.
    let n = 0;
    let bInMove = false;
    for (let i = nFrom; i < sLine.length; i++) {
      const nCode = sLine.charCodeAt(i);
      if (bSquare1) {
        if (nCode === 40 || nCode === 47) n++;
      } else {
        const bMove = !isSpace(nCode);
        if (bMove && !bInMove) n++;
        bInMove = bMove;
      }
    }
    return nSum + n;
  }, 0);
}

function push<K, V>(m: Map<K, V[]>, key: K, value: V): void {
  const a = m.get(key);
  if (a) a.push(value);
  else m.set(key, [value]);
}

const monthOf = (nAt: number) => {
  const date = new Date(nAt);
  return date.getFullYear() * 12 + date.getMonth();
};
const isTimed = (solve: Solve) => countKindOf(solve.event) === null;

/** Best window over the sessions (comp sim: within one round); DNF averages do not count. */
function bestAverage(aGroups: readonly number[][], nSize: number, bMean: boolean): number | null {
  let nBest = DNF;
  for (const aValues of aGroups) for (const n of bMean ? rollingMean(aValues, nSize) : rollingAverage(aValues, nSize)) if (n !== null && n < nBest) nBest = n;
  return nBest === DNF ? null : nBest;
}

function pbSteps(aSolves: readonly Solve[]): (TimePoint & { nIndex: number })[] {
  const aOut: (TimePoint & { nIndex: number })[] = [];
  let nBest = DNF;
  aSolves.forEach((solve, nIndex) => {
    const nMs = effectiveMs(solve);
    if (nMs >= nBest) return;
    nBest = nMs;
    aOut.push({ nAt: solve.createdAt, nMs, nIndex });
  });
  return aOut;
}

function monthMeans(aSolves: readonly Solve[], nNow: number): TimePoint[] {
  const mMonths = new Map<number, number[]>();
  for (const solve of aSolves) if (solve.penalty !== "dnf") push(mMonths, monthOf(solve.createdAt), effectiveMs(solve));
  return [...mMonths].map(([nMonth, a]) => ({
    // Drawn at the middle of its month.
    nAt: Math.min(nNow, new Date(Math.floor(nMonth / 12), nMonth % 12, 15).getTime()),
    nMs: a.reduce((x, y) => x + y, 0) / a.length,
  }));
}

/** The hardest barriers that fell after the first solve, hardest first. */
function barriers(aSolves: readonly Solve[], aPbs: readonly TimePoint[]): Barrier[] {
  const nBest = aPbs[aPbs.length - 1]?.nMs ?? DNF;
  const nFirst = aPbs[0]?.nMs ?? 0;
  const aRecent = aSolves.slice(-N_RECENT);
  return A_BARRIERS_S.map((n) => n * 1000)
    .filter((nMs) => nBest < nMs && nFirst >= nMs)
    .slice(0, N_BARRIERS)
    .map((nMs) => ({
      nMs,
      nFirstAt: (aPbs.find((pb) => pb.nMs < nMs) as TimePoint).nAt,
      nShare: aRecent.filter((s) => effectiveMs(s) < nMs).length / aRecent.length,
    }));
}

function eventOverview(event: EventId, aAll: readonly Solve[], nNow: number): EventOverview {
  const aSolves = aAll.filter(isOfficialScramble);
  const aWcaSingles = aSolves.map(singleValue).filter((n) => n !== null);
  const base = { event, nCount: aAll.length, nFirstAt: (aAll[0] as Solve).createdAt, aWcaSingles, nRecent: Math.min(N_RECENT, aSolves.length) };
  if (event === "333mbf") {
    const best = [...aSolves].sort(compareMulti)[0];
    return { ...base, best: best?.multi && !isMultiDnf(best.multi) ? best : null, aAverages: [], aPbs: [], aMonthMeans: [], aBarriers: [] };
  }
  const aPbs = pbSteps(aSolves);
  const mGroups = new Map<string, number[]>();
  for (const s of aSolves) push(mGroups, `${s.sessionId}|${s.roundId ?? ""}`, effectiveMs(s));
  const aGroups = [...mGroups.values()];
  const aSizes = averageSize(event)?.bMean ? [3, 5, 12] : [5, 12, 100];
  return {
    ...base,
    best: aSolves[aPbs[aPbs.length - 1]?.nIndex ?? -1] ?? null,
    aAverages: aSizes.map((nSize) => ({ sLabel: `${nSize === 3 ? "mo" : "ao"}${nSize}`, nMs: bestAverage(aGroups, nSize, nSize === 3) })),
    aPbs,
    aMonthMeans: monthMeans(aSolves, nNow),
    aBarriers: event === "333fm" ? [] : barriers(aSolves, aPbs),
  };
}

/** Each time as a share of the mean of its event, scramble type and month (progress over the years cancels out). */
function speedRatios(aSolves: readonly Solve[]): Map<Solve, number> {
  const mGroups = new Map<string, Solve[]>();
  for (const s of aSolves) if (isTimed(s) && s.penalty !== "dnf") push(mGroups, `${s.event}|${s.scrambleType ?? ""}|${monthOf(s.createdAt)}`, s);
  const mOut = new Map<Solve, number>();
  for (const a of mGroups.values()) {
    const nMean = a.reduce((n, s) => n + effectiveMs(s), 0) / a.length;
    if (nMean > 0) for (const s of a) mOut.set(s, effectiveMs(s) / nMean);
  }
  return mOut;
}

function speedBy(mRatios: ReadonlyMap<Solve, number>, nBuckets: number, bucket: (s: Solve) => number): (number | null)[] {
  const aSums = Array.from({ length: nBuckets }, () => ({ nSum: 0, n: 0 }));
  for (const [solve, nRatio] of mRatios) {
    const sum = aSums[bucket(solve)] as { nSum: number; n: number };
    sum.nSum += nRatio;
    sum.n++;
  }
  return aSums.map(({ nSum, n }) => (n < N_MIN_SPEED_SOLVES ? null : (nSum / n - 1) * 100));
}

/** Longest flames of any session, as its badge showed them (none in comp sim and MultiBLD). */
function flames(mSessions: ReadonlyMap<string, OverviewSession>, mBySession: ReadonlyMap<string, Solve[]>, bBld: boolean, longest: (a: readonly Solve[]) => LongestStreak): StreakRecord | null {
  let best: StreakRecord | null = null;
  for (const [sId, aAll] of mBySession) {
    const session = mSessions.get(sId);
    const aSolves = aAll.filter((s) => s.event !== "333mbf");
    if (session?.type === "compsim" || /^\d{3}bf$/.test(aSolves[0]?.event ?? "") !== bBld) continue;
    const { nLength, nIndex } = longest(aSolves);
    const solve = aSolves[nIndex];
    if (solve && nLength > (best?.nLength ?? 0)) best = { nLength, nAt: solve.createdAt, sSession: session?.name ?? "", event: solve.event };
  }
  return best;
}

function oddFacts(aSolves: readonly Solve[], mTimed: ReadonlyMap<EventId, Solve[]>, mDays: ReadonlyMap<string, DaySummary>, aWeekdays: readonly (number | null)[]): OddFacts {
  const facts: OddFacts = { favourite: null, biggestDay: null, nNearMisses: 0, longestWait: null, nPlus2: aSolves.filter((s) => s.penalty === "plus2").length, weekday: null };
  for (const day of mDays.values()) if (day.nCount > (facts.biggestDay?.nCount ?? 0)) facts.biggestDay = { sKey: day.sKey, nCount: day.nCount };

  for (const [event, a] of mTimed) {
    const mTimes = new Map<number, number>();
    let nBest = DNF;
    a.forEach((solve, i) => {
      const nMs = effectiveMs(solve);
      if (nMs === DNF) return;
      const nCentis = Math.floor(nMs / 10);
      const nTimes = (mTimes.get(nCentis) ?? 0) + 1;
      mTimes.set(nCentis, nTimes);
      if (nTimes >= 3 && nTimes > (facts.favourite?.nTimes ?? 0)) facts.favourite = { nMs: nCentis * 10, nTimes, event };
      if (i >= 5 && nMs > nBest && nMs - nBest < N_NEAR_MS) facts.nNearMisses++;
      nBest = Math.min(nBest, nMs);
    });
    pbSteps(a).forEach((pb, i, aPbs) => {
      const nSolves = pb.nIndex - (aPbs[i - 1]?.nIndex ?? pb.nIndex);
      if (nSolves >= N_MIN_WAIT && nSolves > (facts.longestWait?.nSolves ?? 0)) facts.longestWait = { nSolves, nMs: pb.nMs, event };
    });
  }

  if (aWeekdays.filter((n) => n !== null).length >= 2) {
    aWeekdays.forEach((n, nDay) => {
      if (n !== null && -n >= N_MIN_FASTER && -n > (facts.weekday?.nFaster ?? 0)) facts.weekday = { nDay, nFaster: -n };
    });
  }
  return facts;
}

export function accountOverview(aAnyOrder: readonly Solve[], aSessions: readonly OverviewSession[], nDayStartHour: number, nNow: number): AccountOverview {
  const aSolves = [...aAnyOrder].sort((a, b) => a.createdAt - b.createdAt);
  const mSessions = new Map(aSessions.map((s) => [s.id, s]));
  const mDays = summarizeDays(aSolves, nDayStartHour);
  const sToday = dayKey(nNow, nDayStartHour);
  const aScrambled = aSolves.filter((s) => mSessions.get(s.sessionId)?.type !== "timeronly");

  const mByEvent = new Map<EventId, Solve[]>();
  const mTimed = new Map<EventId, Solve[]>();
  for (const s of aScrambled) {
    push(mByEvent, s.event, s);
    if (isTimed(s) && isOfficialScramble(s)) push(mTimed, s.event, s);
  }
  const mBySession = new Map<string, Solve[]>();
  for (const s of aSolves) push(mBySession, s.sessionId, s);

  const mRatios = speedRatios(aScrambled);
  const aSpeed = speedBy(mRatios, 24, (s) => new Date(s.createdAt).getHours());
  const aHours: HourStat[] = aSpeed.map((nSpeed) => ({ nCount: 0, nSpeed }));
  for (const s of aSolves) (aHours[new Date(s.createdAt).getHours()] as HourStat).nCount++;

  return {
    nCount: aSolves.length,
    nSolvingMs: [...mDays.values()].reduce((n, d) => n + d.nSolvingMs, 0),
    nMoves: aSolves.reduce((n, s) => n + countMoves(s.scramble), 0),
    nThisYear: [...mDays.values()].reduce((n, d) => n + (d.sKey.slice(0, 4) === sToday.slice(0, 4) ? d.nCount : 0), 0),
    nFirstAt: aSolves[0]?.createdAt ?? null,
    sToday,
    mDays,
    nStreakDays: practiceStreak(mDays, sToday),
    longestDays: longestPracticeStreak(mDays),
    aHours,
    aEvents: [...mByEvent].map(([event, a]) => eventOverview(event, a, nNow)).sort((a, b) => b.nCount - a.nCount),
    flames: flames(mSessions, mBySession, false, longestSubMeanStreak),
    bldFlames: flames(mSessions, mBySession, true, longestSuccessStreak),
    facts: oddFacts(aSolves, mTimed, mDays, speedBy(mRatios, 7, (s) => new Date(s.createdAt - nDayStartHour * 3_600_000).getDay())),
  };
}

/** A long time in two units: "4 d 18 h", "18 h 5 min", "42 min", "<1 min". */
export function formatLongTime(nMs: number): string {
  if (nMs > 0 && nMs < 60_000) return "<1 min";
  const nMinutes = Math.floor(nMs / 60_000);
  const nHours = Math.floor(nMinutes / 60);
  if (nHours >= 24) return `${Math.floor(nHours / 24)} d ${nHours % 24} h`;
  return nHours > 0 ? `${nHours} h ${nMinutes % 60} min` : `${nMinutes} min`;
}
