import { averageOfValues, DNF, meanOfValues } from "@/lib/stats/average";

/**
 * Cube Battle (Tools, user request, approved prototype): everyone in a room solves the same scramble on
 * their own device, the fastest time wins the round. Pure rules, shared by the server and the client.
 */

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
}

/** Sort value of a result: a DNF is slower than any time. */
export const sortValue = (nMs: number): number => (nMs === N_CB_DNF ? DNF : nMs);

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

/** Scrambles from cubing.js and its other generators: moves, brackets, slashes, signs and line breaks only. */
export const N_SCRAMBLE_MAX = 4000;
export const RE_SCRAMBLE = /^[A-Za-z0-9'(),/+\- \n]+$/;
