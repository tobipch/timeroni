/**
 * Manchester Prestige (user request, approved prototype): several players solve the same event at the same time,
 * each time is rounded half up to whole seconds and the group's times are added up. Pure rules, shared
 * by the server (round finalize) and the client (result cards, story).
 */

/** A DNF result (stored as -1 ms). */
export const N_MP_DNF = -1;

export interface MpEntry {
  pid: string;
  name: string;
  /** Effective time in ms (+2 already added) or N_MP_DNF. */
  ms: number;
}

export interface MpRound {
  n: number;
  /** Sorted player ids of the round (a different roster starts Root and PB over). */
  roster: string;
  entries: MpEntry[];
  /** Missing in rounds from before events could be switched: 3x3. */
  event?: string | undefined;
}

/** A new room's event. */
export const S_MP_EVENT = "333";
export const eventOf = (round: Pick<MpRound, "event">): string => round.event ?? S_MP_EVENT;

/** Whole seconds, half up (9.49 -> 9, 9.50 -> 10); null for a DNF. */
export function roundedSeconds(nMs: number): number | null {
  return nMs === N_MP_DNF ? null : Math.floor((nMs + 500) / 1000);
}

/** The hundredths of a time (9.52 -> 52). */
const hundredths = (nMs: number): number => Math.floor(nMs / 10) % 100;

/**
 * The name of a time: x.50 "the wiisest Wiise", x.51-x.59 "a Wiise", x.49 "the marokannest Marokanner",
 * x.40-x.48 "Marokanner", DNF "West Sahara" (for every second, not only 9.xx).
 */
export type MpKind = "ws" | "w0" | "w" | "m0" | "m";

export function kindOf(nMs: number): MpKind | null {
  if (nMs === N_MP_DNF) return "ws";
  const nH = hundredths(nMs);
  if (nH === 50) return "w0";
  if (nH > 50 && nH < 60) return "w";
  if (nH === 49) return "m0";
  if (nH >= 40 && nH < 49) return "m";
  return null;
}

export const isWiise = (nMs: number): boolean => nMs !== N_MP_DNF && hundredths(nMs) >= 50 && hundredths(nMs) < 60;
export const isMarokanner = (nMs: number): boolean => nMs !== N_MP_DNF && hundredths(nMs) >= 40 && hundredths(nMs) < 50;

/** The group's sum of rounded seconds; null (West Sahara) as soon as one result is a DNF. */
export function sumOf(aEntries: readonly MpEntry[]): number | null {
  let nSum = 0;
  for (const entry of aEntries) {
    const nSeconds = roundedSeconds(entry.ms);
    if (nSeconds === null) return null;
    nSum += nSeconds;
  }
  return nSum;
}

/** Average = sum / players (null for West Sahara or an empty round). */
export function averageOf(aEntries: readonly MpEntry[]): number | null {
  const nSum = sumOf(aEntries);
  return nSum === null || aEntries.length === 0 ? null : nSum / aEntries.length;
}

/** How many results of the round are under nT seconds (raw time). */
export const countUnder = (round: Pick<MpRound, "entries">, nT: number): number => round.entries.filter((e) => e.ms !== N_MP_DNF && e.ms < nT * 1000).length;

/** The round's fastest result (null if every one is a DNF). */
export function fastestMs(round: Pick<MpRound, "entries">): number | null {
  const a = round.entries.filter((e) => e.ms !== N_MP_DNF).map((e) => e.ms);
  return a.length ? Math.min(...a) : null;
}

export const rosterKey = (aPids: readonly string[]): string => [...aPids].sort().join(",");

/**
 * Root and PB live in the trailing run of rounds with the same players and event, from round nFrom on: a join, a
 * leave, another event and a new story (nFrom = its first round, user request) start over.
 */
export function segment<T extends Pick<MpRound, "roster" | "n" | "event">>(aRounds: readonly T[], sRoster: string, nFrom = 0, sEvent: string = S_MP_EVENT): T[] {
  let i = aRounds.length;
  for (; i > 0; i--) {
    const round = aRounds[i - 1];
    if (round?.roster !== sRoster || eventOf(round) !== sEvent || round.n < nFrom) break;
  }
  return aRounds.slice(i);
}

/** The first round of the story stretch that round n belongs to (0 before any story). */
export const stretchStart = (aStarts: readonly number[], n: number): number => Math.max(0, ...aStarts.filter((nStart) => nStart <= n));

export interface SegmentStats {
  /** The first sum of the segment that is not West Sahara. */
  nRoot: number | null;
  /** The lowest sum. */
  nPb: number | null;
}

export function segmentStats(aSegment: readonly Pick<MpRound, "entries">[]): SegmentStats {
  let nRoot: number | null = null;
  let nPb: number | null = null;
  for (const round of aSegment) {
    const nSum = sumOf(round.entries);
    if (nSum === null) continue;
    if (nRoot === null) nRoot = nSum;
    if (nPb === null || nSum < nPb) nPb = nSum;
  }
  return { nRoot, nPb };
}

/** What a finished round means: West Sahara, the Root planted, the Root hit again, a new PB, or nothing. */
type RoundEvent = "ws" | "rootPlanted" | "root" | "pb" | null;

export interface RoundInfo {
  event: RoundEvent;
  nSum: number | null;
  /** Root and PB before and after this round (within its segment). */
  before: SegmentStats;
  after: SegmentStats;
}

/** The meaning of aRounds[nIndex] (rounds oldest first; aStarts = the first rounds of the room's stories). */
export function roundInfo(aRounds: readonly MpRound[], nIndex: number, aStarts: readonly number[] = []): RoundInfo | null {
  const round = aRounds[nIndex];
  if (!round) return null;
  const aSegment = segment(aRounds.slice(0, nIndex + 1), round.roster, stretchStart(aStarts, round.n), eventOf(round));
  const before = segmentStats(aSegment.slice(0, -1));
  const after = segmentStats(aSegment);
  const nSum = sumOf(round.entries);
  let event: RoundEvent = null;
  if (nSum === null) event = "ws";
  else if (before.nRoot === null) event = "rootPlanted";
  else if (nSum === before.nRoot) event = "root";
  else if (before.nPb !== null && nSum < before.nPb) event = "pb";
  return { event, nSum, before, after };
}

/** Time with two decimals, truncated (the game is about the hundredths). */
export function formatMpTime(nMs: number): string {
  if (nMs === N_MP_DNF) return "DNF";
  const nCentis = Math.floor(nMs / 10);
  const nMinutes = Math.floor(nCentis / 6000);
  const sSeconds = ((nCentis % 6000) / 100).toFixed(2);
  return nMinutes > 0 ? `${nMinutes}:${sSeconds.padStart(5, "0")}` : sSeconds;
}
