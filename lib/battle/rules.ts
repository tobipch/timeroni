import { averageOfValues, DNF, meanOfValues } from "@/lib/stats/average";

/**
 * Cube Battle (Tools, user request, approved prototype): everyone in a room solves the same scramble on
 * their own device, the fastest time wins the round. Pure rules, shared by the server and the client.
 */

/** Battle: the fastest time wins. Team ("Together", user request): everyone's times add up to one sum. Cup: the
 * tournament (lib/battle/tournament.ts); the room's open round waits meanwhile. */
export const A_CB_MODES = ["battle", "team", "cup"] as const;
export type CbMode = (typeof A_CB_MODES)[number];

/** A DNF result (stored as -1 ms, as in Manchester Prestige). */
export const N_CB_DNF = -1;

export interface CbEntry {
  pid: string;
  name: string;
  /** Effective time in ms (+2 already added) or N_CB_DNF. */
  ms: number;
}

export interface CbRound {
  n: number;
  event: string;
  scramble: string;
  entries: CbEntry[];
  mode: CbMode;
}

/** Sort value of a result: a DNF is slower than any time. */
const sortValue = (nMs: number): number => (nMs === N_CB_DNF ? DNF : nMs);

/** The players with the fastest time (ties: all of them); nobody when every result is a DNF. */
export function winnersOf(aEntries: readonly CbEntry[]): string[] {
  const nBest = Math.min(...aEntries.map((e) => sortValue(e.ms)));
  return nBest === DNF ? [] : aEntries.filter((e) => e.ms === nBest).map((e) => e.pid);
}

export interface CbPlaced extends CbEntry {
  /** 1 for the fastest; equal times share a place; null for a DNF. */
  nPlace: number | null;
  bWinner: boolean;
  /** Distance to the fastest time (ms), null for the fastest and for DNFs. */
  nBehindMs: number | null;
}

/** The round's ranking, fastest first (DNFs last, in their order). */
export function ranking(aEntries: readonly CbEntry[]): CbPlaced[] {
  const aWinners = new Set(winnersOf(aEntries));
  const aSorted = [...aEntries].sort((a, b) => sortValue(a.ms) - sortValue(b.ms));
  const nBest = aSorted[0] ? sortValue(aSorted[0].ms) : DNF;
  let nPlace = 0;
  let nPrevious: number | null = null;
  return aSorted.map((entry, i) => {
    if (entry.ms !== nPrevious) nPlace = i + 1;
    nPrevious = entry.ms;
    const bDnf = entry.ms === N_CB_DNF;
    return { ...entry, nPlace: bDnf ? null : nPlace, bWinner: aWinners.has(entry.pid), nBehindMs: bDnf || entry.ms === nBest ? null : entry.ms - nBest };
  });
}

export interface CbStanding {
  pid: string;
  /** Rounds won over every event (ties count for each winner). */
  nWins: number;
  /** Rounds won in the given event. */
  nEventWins: number;
  /** Rounds played in the given event. */
  nEventRounds: number;
  /** Ao5 of the last five results in the event (exact ms, DNF = Infinity), null below five. */
  nAo5: number | null;
  /** Mean of the non-DNF results in the event (exact ms), null without one. */
  nMean: number | null;
}

/**
 * The table for the given players: wins over every event, then wins, ao5 and mean in the current event.
 * Sorted by wins, event wins, then the faster mean.
 */
export function standings(aRounds: readonly CbRound[], aPids: readonly string[], sEvent: string): CbStanding[] {
  const aRows = aPids.map((pid): CbStanding => {
    let nWins = 0;
    let nEventWins = 0;
    const aTimes: number[] = [];
    for (const round of aRounds) {
      const entry = round.entries.find((e) => e.pid === pid);
      if (!entry) continue;
      const bWon = winnersOf(round.entries).includes(pid);
      if (bWon) nWins++;
      if (round.event !== sEvent) continue;
      if (bWon) nEventWins++;
      aTimes.push(sortValue(entry.ms));
    }
    const aOk = aTimes.filter((n) => n !== DNF);
    return { pid, nWins, nEventWins, nEventRounds: aTimes.length, nAo5: aTimes.length >= 5 ? averageOfValues(aTimes.slice(-5)) : null, nMean: meanOfValues(aOk) };
  });
  return aRows.sort((a, b) => b.nWins - a.nWins || b.nEventWins - a.nEventWins || (a.nMean ?? DNF) - (b.nMean ?? DNF) || 0);
}

/** A team round's sum of everyone's times (ms); one DNF makes it a DNF (N_CB_DNF). */
export function teamSum(aEntries: readonly CbEntry[]): number {
  if (aEntries.length === 0 || aEntries.some((e) => e.ms === N_CB_DNF)) return N_CB_DNF;
  return aEntries.reduce((n, e) => n + e.ms, 0);
}

/** The players of a round in a fixed order: sums are only compared between rounds of the same line-up. */
const rosterOf = (aPids: readonly string[]): string => [...aPids].sort().join(",");

export interface CbTeamStats {
  /** Team rounds of this event and line-up. */
  nRounds: number;
  /** Best sum (ms), null without a finished one. */
  nBest: number | null;
  /** Ao5 of the last five sums (exact ms, DNF = Infinity), null below five. */
  nAo5: number | null;
  /** Mean of the non-DNF sums (exact ms), null without one. */
  nMean: number | null;
}

/** The team's numbers over the team rounds of the event played by exactly these players. */
export function teamStats(aRounds: readonly CbRound[], aPids: readonly string[], sEvent: string): CbTeamStats {
  const sRoster = rosterOf(aPids);
  const aSums = aRounds
    .filter((r) => r.mode === "team" && r.event === sEvent && rosterOf(r.entries.map((e) => e.pid)) === sRoster)
    .map((r) => sortValue(teamSum(r.entries)));
  const aOk = aSums.filter((n) => n !== DNF);
  return {
    nRounds: aSums.length,
    nBest: aOk.length > 0 ? Math.min(...aOk) : null,
    nAo5: aSums.length >= 5 ? averageOfValues(aSums.slice(-5)) : null,
    nMean: meanOfValues(aOk),
  };
}

/** The last round is a team round whose sum beats every earlier sum of its event and line-up (not the first one). */
export function isNewTeamBest(aRounds: readonly CbRound[]): boolean {
  const last = aRounds.at(-1);
  if (!last || last.mode !== "team") return false;
  const nSum = teamSum(last.entries);
  if (nSum === N_CB_DNF) return false;
  const before = teamStats(aRounds.slice(0, -1), last.entries.map((e) => e.pid), last.event);
  return before.nRounds > 0 && (before.nBest === null || nSum < before.nBest);
}

/** Scrambles from cubing.js and its other generators: moves, brackets, slashes, signs and line breaks only. */
export const N_SCRAMBLE_MAX = 4000;
export const RE_SCRAMBLE = /^[A-Za-z0-9'(),/+\- \n]+$/;
