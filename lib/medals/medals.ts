import type { Session, Solve } from "@/lib/db/schema";
import type { PastRecord, RecordLevel } from "@/lib/records/past";
import { averageSize, centis, formatRecord, isOfficialScramble, singleValue, type RecordKind, type RegionRecords } from "@/lib/records/records";
import { getEvent, type EventId } from "@/lib/scramble/events";
import { DNF, effectiveMs } from "@/lib/stats/average";
import { longestPracticeStreak, type DaySummary } from "@/lib/stats/daily";
import { rollingAverage, rollingMean } from "@/lib/stats/rolling";
import { isLuckyEvent } from "@/lib/stats/misstart";
import { longestSuccessStreak } from "@/lib/stats/streak";
import type { MedalWeek } from "@/lib/weekly/protocol";
import { A_WEEKLY_EVENTS, N_MEDAL_PEOPLE } from "@/lib/weekly/rules";

/*
 * Medals (user request 2026-12-27, approved prototype): 14 quest lines on the account page. Each one is a single
 * medal that turns into the next metal, bronze to diamond as the flames; hard ones start higher (null steps).
 * Everything is computed from the stored solves, so nothing is lost and a deleted solve takes its medal along.
 */

export const A_MEDAL_TIERS = ["Bronze", "Silver", "Gold", "Platinum", "Emerald", "Ruby", "Diamond"] as const;
const N_TIERS = A_MEDAL_TIERS.length;

export type MedalId = "rec" | "avg" | "x2" | "rival" | "all" | "k" | "bld" | "fmc" | "n" | "h" | "d" | "f" | "alg" | "week";

export interface MedalStep {
  sText: string;
  nGoal: number;
  nCount: number;
  /** 0..1 */
  nProgress: number;
  /** Shown instead of "3 of 10". */
  sNote?: string;
}

interface MedalRow {
  event: EventId;
  sYou: string;
  aCells: { sValue: string; bDone: boolean }[];
}

export interface Medal {
  id: MedalId;
  sName: string;
  sText: string;
  /** One per metal; null = this medal has no such step. */
  aSteps: readonly (MedalStep | null)[];
  /** Metal won, -1 = none yet. */
  nTier: number;
  /** The next metal, -1 = complete. */
  nNext: number;
  table: { aHeads: readonly string[]; aRows: MedalRow[] } | null;
  /** What is missing before this medal can count anything. */
  sHint: string | null;
}

export interface MedalGroup {
  sName: string;
  aMedals: Medal[];
}

export interface MedalInput {
  /** Every stored solve, any order. */
  aSolves: readonly Solve[];
  aSessions: readonly Pick<Session, "id" | "type">[];
  mDays: ReadonlyMap<string, DaySummary>;
  records: RegionRecords | null;
  aPast: readonly PastRecord[];
  bSignedIn: boolean;
  /** Cases learned in the Alg Trainer. */
  nAlgs: number;
  aWeeks: readonly MedalWeek[];
}

interface Result {
  /** WCA units (lib/records). */
  nValue: number;
  nAt: number;
}

interface EventResults {
  event: EventId;
  nCount: number;
  nFinished: number;
  /** Results with a competition scramble that can be real, best first. */
  aSingles: Result[];
  aAverages: Result[];
}

const A_MEDAL_EVENTS: readonly EventId[] = A_WEEKLY_EVENTS;
const A_WCA_EVENTS = A_MEDAL_EVENTS.filter((e) => e !== "fto");
/** "On fire" compares with the ao100, which says little before so many solves. */
const N_FIRE_SOLVES = 500;

function push<K, V>(m: Map<K, V[]>, key: K, value: V): void {
  const a = m.get(key);
  if (a) a.push(value);
  else m.set(key, [value]);
}

const N_AROUND = 12;
const N_MIN_AROUND = 5;
/** Under 10 s a tap by accident is a possible time. */
const N_FAST_EVENT = 1000;

/**
 * A slip of the finger is no world record (as `isLikelyMisstart`, but it also looks at the solves after it, and
 * the first solves of an event have to wait for others to compare with). In short events (`isLuckyEvent`) only a time
 * under half the world record is one.
 */
function isBelievable(event: EventId, aValues: readonly (number | null)[], i: number, nWorld: number | undefined): boolean {
  const nValue = aValues[i] as number;
  if (nWorld !== undefined && nValue < nWorld / 2) return false;
  // Nearly every solve: at least three neighbours are not much slower, so it cannot be a slip (no sorting needed).
  let nAround = 0;
  let nNear = 0;
  for (let j = Math.max(0, i - N_AROUND); j <= i + N_AROUND && j < aValues.length; j++) {
    const n = aValues[j];
    if (j === i || n === null || n === undefined) continue;
    nAround++;
    if (n * 0.6 <= nValue) nNear++;
  }
  if (nAround >= N_MIN_AROUND && nNear >= 3) return true;
  const aAround = [...aValues.slice(Math.max(0, i - N_AROUND), i), ...aValues.slice(i + 1, i + 1 + N_AROUND)].filter((n) => n !== null).sort((a, b) => a - b);
  const nMedian = aAround[aAround.length >> 1];
  // Values are hundredths.
  if (nMedian !== undefined && isLuckyEvent(event, nMedian * 10)) return true;
  if (nMedian === undefined || aAround.length < N_MIN_AROUND) return nWorld !== undefined && nWorld >= N_FAST_EVENT;
  return !(nValue < nMedian / 3 && nValue < (aAround[2] as number) * 0.6);
}

function eventResults(event: EventId, aSolves: readonly Solve[], records: RegionRecords | null): EventResults {
  const aOfficial = aSolves.filter(isOfficialScramble);
  const world = records?.events[event]?.wr;
  const aValues = aOfficial.map(singleValue);
  const bEntered = event === "333fm" || event === "333mbf";
  const aSingles: Result[] = [];
  aValues.forEach((nValue, i) => {
    if (nValue !== null && (bEntered || isBelievable(event, aValues, i, world?.single))) aSingles.push({ nValue, nAt: (aOfficial[i] as Solve).createdAt });
  });
  const aAverages: Result[] = [];
  const size = averageSize(event);
  if (size) {
    // As at competitions: solves of one session, comp sim within one round; a practice scramble breaks the row.
    const mGroups = new Map<string, Solve[]>();
    for (const s of aSolves) push(mGroups, `${s.sessionId}|${s.roundId ?? ""}`, s);
    for (const a of mGroups.values()) {
      const aMs = a.map((s) => (isOfficialScramble(s) ? effectiveMs(s) : NaN));
      const aWindows = aMs.some(Number.isNaN) ? splitWindows(aMs, size) : windows(aMs, size);
      aWindows.forEach((nMs, i) => {
        if (nMs === null || nMs === DNF) return;
        const nValue = centis(nMs, true);
        if (!bEntered && world?.average !== undefined && nValue < world.average / 2) return;
        aAverages.push({ nValue, nAt: (a[i] as Solve).createdAt });
      });
    }
  }
  const byValue = (a: Result, b: Result) => a.nValue - b.nValue;
  return { event, nCount: aSolves.length, nFinished: aSolves.filter((s) => s.penalty !== "dnf").length, aSingles: aSingles.sort(byValue), aAverages: aAverages.sort(byValue) };
}

type Size = NonNullable<ReturnType<typeof averageSize>>;
const windows = (aMs: readonly number[], { nSize, bMean }: Size): (number | null)[] => (bMean ? rollingMean(aMs, nSize) : rollingAverage(aMs, nSize));

/** Windows of a list with gaps (NaN): every part on its own. */
function splitWindows(aMs: readonly number[], size: Size): (number | null)[] {
  const aOut: (number | null)[] = [];
  let nFrom = 0;
  for (let i = 0; i <= aMs.length; i++) {
    if (i < aMs.length && !Number.isNaN(aMs[i])) continue;
    aOut.push(...windows(aMs.slice(nFrom, i), size));
    if (i < aMs.length) aOut.push(null);
    nFrom = i + 1;
  }
  return aOut;
}

const pointsOf = (nValue: number) => 99 - Math.floor(nValue / 10_000_000);
const formatNumber = (n: number) => n.toLocaleString("en-US");

const step = (sText: string, nGoal: number, nCount: number, more?: Partial<MedalStep>): MedalStep => {
  const nDone = Math.min(nCount, nGoal);
  return { sText, nGoal, nCount: nDone, nProgress: nDone / nGoal, ...more };
};
/** One number against rising goals. */
const ladder = (nCount: number, aGoals: readonly number[], text: (n: number) => string): MedalStep[] => aGoals.map((nGoal) => step(text(nGoal), nGoal, nCount));

function medal(id: MedalId, sName: string, sText: string, aSteps: readonly (MedalStep | null)[], more?: Partial<Pick<Medal, "table" | "sHint">>): Medal {
  const aAll = Array.from({ length: N_TIERS }, (_, i) => aSteps[i] ?? null);
  const nTier = aAll.findLastIndex((s) => s !== null && s.nCount >= s.nGoal);
  return { id, sName, sText, aSteps: aAll, nTier, nNext: aAll.findIndex((s, i) => i > nTier && s !== null), table: null, sHint: null, ...more };
}

/** The values a level has or had, and whether results reach one of them. */
class Limits {
  constructor(
    private readonly records: RegionRecords | null,
    private readonly aPast: readonly PastRecord[],
  ) {}

  now(event: EventId, level: RecordLevel, kind: RecordKind): number | undefined {
    return (level === "pr" ? this.records?.personal?.[event] : this.records?.events[event]?.[level])?.[kind];
  }

  /** `reaches(result, record)`; an old record only counts for solves of its time. */
  reached(event: EventId, level: RecordLevel, kind: RecordKind, aBestFirst: readonly Result[], reaches: (nValue: number, nRecord: number) => boolean): boolean {
    const nNow = this.now(event, level, kind);
    if (nNow === undefined) return false;
    if (aBestFirst[0] && reaches(aBestFirst[0].nValue, nNow)) return true;
    return this.aPast.some((p) => p.sEvent === event && p.level === level && p.kind === kind && aBestFirst.some((r) => r.nAt <= p.nUntil && reaches(r.nValue, p.nValue)));
  }
}

const A_LEVELS = [
  { level: "nr", sHead: "NR", sName: "National Record" },
  { level: "cr", sHead: "CR", sName: "Continental Record" },
  { level: "wr", sHead: "WR", sName: "World Record" },
] as const;

const valueText = (nValue: number | undefined, kind: RecordKind, event: EventId) => (nValue === undefined ? "-" : event === "333mbf" ? `${pointsOf(nValue)} pts` : formatRecord(nValue, kind, event));
const isUnder = (nValue: number, nRecord: number) => nValue <= nRecord;

/** Records per event for one kind: rows of the table and the events that reach NR, CR and WR. */
function recordTable(kind: RecordKind, mResults: ReadonlyMap<EventId, EventResults>, limits: Limits) {
  const aRows = A_WCA_EVENTS.filter((e) => kind === "single" || averageSize(e)).map((event): MedalRow & { nYou?: number; aLimits: (number | undefined)[] } => {
    const results = mResults.get(event);
    const aBest = (kind === "single" ? results?.aSingles : results?.aAverages) ?? [];
    const aReached = A_LEVELS.map(({ level }) => limits.reached(event, level, kind, aBest, isUnder));
    const aLimits = A_LEVELS.map(({ level }) => limits.now(event, level, kind));
    return {
      event,
      nYou: aBest[0]?.nValue,
      aLimits,
      sYou: valueText(aBest[0]?.nValue, kind, event),
      // A world record is a continental and a national one too.
      aCells: aLimits.map((nLimit, i) => ({ sValue: valueText(nLimit, kind, event), bDone: aReached.slice(i).includes(true) })),
    };
  });
  const recordStep = (nLevel: number, nGoal: number, sText: string): MedalStep => {
    const nCount = aRows.filter((row) => row.aCells[nLevel]?.bDone).length;
    if (nCount > 0 || nGoal > 1) return step(sText, nGoal, nCount);
    // How far the closest event is; MultiBLD's encoded results have no ratio.
    let closest: { nShare: number; sNote: string } | null = null;
    for (const { event, nYou, aLimits, sYou, aCells } of aRows) {
      const nLimit = aLimits[nLevel];
      if (event === "333mbf" || nYou === undefined || nLimit === undefined) continue;
      const nShare = nLimit / nYou;
      if (nShare > (closest?.nShare ?? 0)) closest = { nShare, sNote: `Closest: ${getEvent(event).name}, ${sYou} vs ${aCells[nLevel]?.sValue ?? ""}` };
    }
    return step(sText, nGoal, 0, closest ? { nProgress: closest.nShare, sNote: closest.sNote } : undefined);
  };
  return { table: { aHeads: A_LEVELS.map((l) => l.sHead), aRows }, recordStep };
}

const A_NEEDS = [3, 2] as const;

/** World class: averages under three and two times the world record average. */
function worldClass(mResults: ReadonlyMap<EventId, EventResults>, limits: Limits): MedalRow[] {
  return A_WCA_EVENTS.map((event) => {
    const kind: RecordKind = event === "333mbf" || event === "333fm" ? "single" : "average";
    const results = mResults.get(event);
    const aBest = (kind === "single" ? results?.aSingles : results?.aAverages) ?? [];
    const nWorld = limits.now(event, "wr", kind);
    return {
      event,
      sYou: valueText(aBest[0]?.nValue, kind, event),
      aCells: A_NEEDS.map((n) => ({
        sValue: nWorld === undefined ? "-" : event === "333mbf" ? `${Math.ceil(pointsOf(nWorld) / n)} pts` : formatRecord(nWorld * n, kind, event),
        bDone: limits.reached(event, "wr", kind, aBest, (nValue, nRecord) => (event === "333mbf" ? pointsOf(nValue) >= pointsOf(nRecord) / n : nValue <= nRecord * n)),
      })),
    };
  });
}

/** Longest run of solves faster than the ao100 right before each of them. */
function longestFire(aSolves: readonly Solve[]): number {
  const aValues = aSolves.filter(isOfficialScramble).map(effectiveMs);
  const aAo100 = rollingAverage(aValues, 100);
  let nBest = 0;
  let n = 0;
  for (let i = N_FIRE_SOLVES; i < aValues.length; i++) {
    const nAverage = aAo100[i - 1];
    n = typeof nAverage === "number" && nAverage !== DNF && (aValues[i] as number) < nAverage ? n + 1 : 0;
    nBest = Math.max(nBest, n);
  }
  return nBest;
}

const eventsText = (n: number) => (n === 1 ? "1 event" : `${n} events`);
const allText = (nAll: number) => (n: number) => (n === nAll ? `All ${n} events` : eventsText(n));

export function medalGroups(input: MedalInput): MedalGroup[] {
  const { records, aSessions, bSignedIn } = input;
  const aSolves = [...input.aSolves].sort((a, b) => a.createdAt - b.createdAt);
  const mTypes = new Map(aSessions.map((s) => [s.id, s.type]));
  const mByEvent = new Map<EventId, Solve[]>();
  for (const s of aSolves) if (mTypes.get(s.sessionId) !== "timeronly") push(mByEvent, s.event, s);
  const mResults = new Map(A_MEDAL_EVENTS.flatMap((event) => (mByEvent.has(event) ? [[event, eventResults(event, mByEvent.get(event) as Solve[], records)] as const] : [])));
  const limits = new Limits(records, input.aPast);

  const singles = recordTable("single", mResults, limits);
  const averages = recordTable("average", mResults, limits);
  const aWorld = worldClass(mResults, limits);
  const nWorld = (i: number) => aWorld.filter((row) => row.aCells[i]?.bDone).length;
  const aRival: MedalRow[] = A_WCA_EVENTS.flatMap((event) => {
    const nOfficial = limits.now(event, "pr", "single");
    const aBest = mResults.get(event)?.aSingles ?? [];
    if (nOfficial === undefined || !aBest[0]) return [];
    return [{ event, sYou: valueText(aBest[0].nValue, "single", event), aCells: [{ sValue: valueText(nOfficial, "single", event), bDone: limits.reached(event, "pr", "single", aBest, (a, b) => a < b) }] }];
  });
  const sNoRecords = records ? null : "Choose your country under Record Crowns in Settings, or sign in with WCA.";

  const nDone = (event: EventId) => mResults.get(event)?.nFinished ?? 0;
  const nPoints = Math.max(0, ...(mResults.get("333mbf")?.aSingles ?? []).map((r) => pointsOf(r.nValue)));
  const nMoves = mResults.get("333fm")?.aSingles[0]?.nValue;
  const nRow = longestSuccessStreak(mByEvent.get("333bf") ?? []).nLength;
  const nHours = Math.floor([...input.mDays.values()].reduce((n, d) => n + d.nSolvingMs, 0) / 360_000) / 10;
  const aFire = [...mByEvent].filter(([event]) => A_MEDAL_EVENTS.includes(event) && !/bf$|^333fm$/.test(event)).map(([, a]) => a);
  const bFire = aFire.some((a) => a.length >= N_FIRE_SOLVES);
  const nWins = input.aWeeks.reduce((n, w) => n + w.nWins, 0);
  const nBestWeek = Math.max(0, ...input.aWeeks.map((w) => w.nWins));
  const nEvents = A_MEDAL_EVENTS.length;

  return [
    {
      sName: "Records",
      aMedals: [
        medal(
          "rec",
          "Record breaker",
          "Singles at or under a record, each in a different event.",
          [null, singles.recordStep(0, 1, "1 National Record"), singles.recordStep(0, 3, "3 National Records"), singles.recordStep(1, 1, "1 Continental Record"), singles.recordStep(1, 3, "3 Continental Records"), singles.recordStep(2, 1, "1 World Record"), singles.recordStep(2, 3, "3 World Records")],
          { table: records && singles.table, sHint: sNoRecords },
        ),
        medal(
          "avg",
          "No fluke",
          "The same with averages. Luck does not help, so it starts at Gold.",
          [null, null, averages.recordStep(0, 1, "1 NR average"), averages.recordStep(0, 3, "3 NR averages"), averages.recordStep(1, 1, "1 CR average"), averages.recordStep(2, 1, "1 WR average"), averages.recordStep(2, 3, "3 WR averages")],
          { table: records && averages.table, sHint: sNoRecords },
        ),
        medal(
          "x2",
          "World class",
          "Your best averages next to the World Record average. FMC and MultiBLD count with the single.",
          [null, step("3 events under 3x WR", 3, nWorld(0)), ...[1, 3, 6, 10, A_WCA_EVENTS.length].map((n) => step(`${allText(A_WCA_EVENTS.length)(n)} under 2x WR`, n, nWorld(1)))],
          { table: records && { aHeads: ["3x WR", "2x WR"], aRows: aWorld }, sHint: sNoRecords },
        ),
        medal("rival", "Your own rival", "Beat your official WCA single at home, in as many events as you can.", ladder(aRival.filter((row) => row.aCells[0]?.bDone).length, [1, 3, 6, 10, 14, A_WCA_EVENTS.length], (n) => `Beaten in ${allText(A_WCA_EVENTS.length)(n).replace("All", "all")}`), {
          table: aRival.length > 0 ? { aHeads: ["WCA"], aRows: aRival } : null,
          sHint: records?.personal ? null : bSignedIn && records ? "Needs an official WCA result." : "Sign in with WCA to compare with your official results.",
        }),
      ],
    },
    {
      sName: "Events",
      aMedals: [
        medal("all", "All-rounder", "Different events with at least one result. Ends at Platinum, there are no more events.", ladder(A_MEDAL_EVENTS.filter((e) => nDone(e) > 0).length, [5, 10, 15, nEvents], allText(nEvents))),
        medal("k", "Thousand club", "Events in which you have done 1,000 solves.", ladder([...mResults.values()].filter((r) => r.nCount >= 1000).length, [1, 3, 5, 8, 11, 14, 17], (n) => `1,000 solves in ${eventsText(n)}`)),
        medal("bld", "Eyes closed", "Blindfolded solving, from the first success to a table full of cubes.", [
          step("First 3BLD success", 1, nDone("333bf")),
          step("5 successes in a row", 5, nRow),
          step("A 4BLD success", 1, nDone("444bf")),
          step("A 5BLD success", 1, nDone("555bf")),
          ...ladder(nPoints, [10, 20, 40], (n) => `${n} points in MultiBLD`),
        ]),
        medal(
          "fmc",
          "Fewest moves",
          "Your shortest FMC solution.",
          [40, 32, 28, 25, 22, 20, 18].map((n) =>
            step(`${n} moves or less`, 1, nMoves !== undefined && nMoves <= n ? 1 : 0, { nProgress: nMoves === undefined ? 0 : Math.min(1, n / nMoves), sNote: nMoves === undefined ? "No FMC result yet" : `Best: ${nMoves} moves` }),
          ),
        ),
      ],
    },
    {
      sName: "Practice",
      aMedals: [
        medal("n", "Solves", "Every solve in every event.", ladder(aSolves.length, [1000, 10_000, 25_000, 50_000, 100_000, 150_000, 250_000], (n) => `${formatNumber(n)} solves`)),
        medal("h", "Hours", `Time with the timer running. Fair for Megaminx and 7x7, where 1,000 solves take far longer.`, ladder(nHours, [5, 40, 100, 200, 400, 600, 1000], (n) => `${formatNumber(n)} hours`)),
        medal("d", "Every day", "Days in a row with at least one solve.", ladder(longestPracticeStreak(input.mDays).nDays, [10, 30, 100, 200, 365, 730, 1000], (n) => `${formatNumber(n)} days`)),
        medal(
          "f",
          "On fire",
          "Solves in a row faster than your ao100 of that moment. Counts in every event after its first 500 solves.",
          ladder(Math.max(0, ...aFire.map(longestFire)), [8, 12, 14, 16, 17, 18, 20], (n) => `${n} in a row`),
          { sHint: bFire ? null : "Needs 500 solves in one event." },
        ),
      ],
    },
    {
      sName: "Learning and competing",
      aMedals: [
        medal(
          "alg",
          "Algorithms",
          "Cases you have learned in the Learn mode of the Alg Trainer, all puzzles together.",
          ladder(input.nAlgs, [21, 78, 150, 300, 500, 750, 1000], (n) => (n === 21 ? "21 cases, like full PLL" : n === 78 ? "78 cases, like PLL and OLL" : `${formatNumber(n)} cases`)),
        ),
        medal(
          "week",
          "Weekly Competition",
          `From joining in to winning everything. Finished weeks count; places need at least ${N_MEDAL_PEOPLE} people in the event.`,
          [
            step("Take part in 4 weeks", 4, input.aWeeks.length),
            step("A top 3 place", 1, input.aWeeks.reduce((n, w) => n + w.nTop3, 0)),
            step("Win an event", 1, nWins),
            step("Win 3 events in one week", 3, nBestWeek),
            step("25 wins", 25, nWins),
            step("100 wins", 100, nWins),
            step(`Win all ${nEvents} events in one week`, nEvents, nBestWeek),
          ],
          { sHint: bSignedIn || input.aWeeks.length > 0 ? null : "Sign in with WCA to take part." },
        ),
      ],
    },
  ];
}

/** "3 of 10", "Closest: ...", or what is missing. */
export function progressText(medal: Medal, step: MedalStep): string {
  if (medal.sHint) return medal.sHint;
  if (step.sNote) return step.sNote;
  return step.nGoal === 1 ? "Not yet" : `${formatNumber(step.nCount)} of ${formatNumber(step.nGoal)}`;
}

/** Medals that reached a higher metal, the highest first. */
export function upgradedMedals(aBefore: readonly MedalGroup[], aAfter: readonly MedalGroup[]): Medal[] {
  const mBefore = new Map(aBefore.flatMap((g) => g.aMedals).map((m) => [m.id, m.nTier]));
  return aAfter
    .flatMap((g) => g.aMedals)
    .filter((m) => m.nTier > (mBefore.get(m.id) ?? -1))
    .sort((a, b) => b.nTier - a.nTier);
}
