import type { Solve } from "@/lib/db/schema";
import { ao5, bo3, DNF, mo3 } from "./average";

const A_THREE_SOLVE_EVENTS: readonly string[] = ["666", "777", "444bf", "555bf", "333fm"];
const A_BLD_EVENTS: readonly string[] = ["444bf", "555bf"];
/**
 * 3BLD rounds are an Ao5 (user request, as the WCA counts 3BLD averages now). Rounds started before this
 * change keep their old best-of-3 shape, so finished rounds stay finished.
 */
const N_333BF_AO5_SINCE = Date.UTC(2026, 11, 6, 8, 58);
const bLegacyBld = (sEvent: string, nStartedAt: number | undefined) => sEvent === "333bf" && nStartedAt !== undefined && nStartedAt < N_333BF_AO5_SINCE;

/** Solves per round; nStartedAt = the round's first solve (undefined for a new round). */
export function roundSize(sEvent: string, nStartedAt?: number): number {
  return A_THREE_SOLVE_EVENTS.includes(sEvent) || bLegacyBld(sEvent, nStartedAt) ? 3 : 5;
}

export type RoundFormat = "ao5" | "mo3" | "bo3";

export function roundFormat(sEvent: string, nStartedAt?: number): RoundFormat {
  if (A_BLD_EVENTS.includes(sEvent) || bLegacyBld(sEvent, nStartedAt)) return "bo3";
  return roundSize(sEvent) === 3 ? "mo3" : "ao5";
}

export interface Round {
  roundId: string;
  nNumber: number;
  event: string;
  format: RoundFormat;
  /** Oldest first. */
  solves: Solve[];
  nSize: number;
  /** Result in ms (Infinity = DNF); null while incomplete. */
  nResultMs: number | null;
  /** Mean of 3 for BLD rounds, shown next to the best. */
  nMeanMs: number | null;
  bCurrent: boolean;
}

/**
 * Groups comp sim solves into rounds by roundId. Rounds never shift: a round
 * with a removed solve stays incomplete. Input: non-deleted solves, newest first.
 * Output: newest round first.
 */
export function buildRounds(aSolvesNewestFirst: readonly Solve[]): Round[] {
  const mRounds = new Map<string, Solve[]>();
  for (let i = aSolvesNewestFirst.length - 1; i >= 0; i--) {
    const solve = aSolvesNewestFirst[i];
    if (!solve?.roundId) continue;
    const aRound = mRounds.get(solve.roundId);
    if (aRound) aRound.push(solve);
    else mRounds.set(solve.roundId, [solve]);
  }
  const sCurrentId = aSolvesNewestFirst.find((s) => s.roundId)?.roundId;
  const aRounds: Round[] = [];
  let nNumber = 0;
  for (const [roundId, solves] of mRounds) {
    nNumber++;
    const first = solves[0] as Solve; // rounds are never empty
    const sEvent = first.event;
    const format = roundFormat(sEvent, first.createdAt);
    const nSize = roundSize(sEvent, first.createdAt);
    const bComplete = solves.length === nSize;
    let nResultMs: number | null = null;
    let nMeanMs: number | null = null;
    if (bComplete) {
      if (format === "ao5") nResultMs = ao5(solves);
      else if (format === "mo3") nResultMs = mo3(solves);
      else {
        nResultMs = bo3(solves);
        nMeanMs = mo3(solves);
      }
    }
    aRounds.push({ roundId, nNumber, event: sEvent, format, solves, nSize, nResultMs, nMeanMs, bCurrent: roundId === sCurrentId });
  }
  return aRounds.reverse();
}

/**
 * Round for the next solve: the newest solve's round while it has room and the
 * same event, otherwise a new one. Old rounds are never refilled.
 */
export function nextRoundId(aSolvesNewestFirst: readonly Solve[], sEvent: string, createId: () => string): string {
  const newest = aSolvesNewestFirst[0];
  const sCurrentId = newest?.event === sEvent ? newest.roundId : undefined;
  if (sCurrentId) {
    const aRound = aSolvesNewestFirst.filter((s) => s.roundId === sCurrentId);
    if (aRound.length < roundSize(sEvent, aRound[aRound.length - 1]?.createdAt)) return sCurrentId;
  }
  return createId();
}

/** The Stats tab of a comp sim session (CubeTime): numbers over the completed rounds. */
export interface CompsimStats {
  /** Results of the completed rounds, oldest first (DNF = Infinity). */
  aResults: number[];
  nCount: number;
  /** Newest completed round and the best one (lowest result; ties: the later round). */
  current: Round | null;
  best: Round | null;
  /** Completed rounds at or below the target (null without a target). */
  nReached: number | null;
  /** Mean of the last 10 round results and the best such mean (DNF if one of them is DNF). */
  nCurrentMo10: number | null;
  nBestMo10: number | null;
}

export function compsimStats(aRoundsNewestFirst: readonly Round[], nTargetMs: number | undefined): CompsimStats {
  const aComplete = aRoundsNewestFirst.filter((r) => r.nResultMs !== null).reverse();
  const aResults = aComplete.map((r) => r.nResultMs as number);
  let best: Round | null = null;
  for (const round of aComplete) {
    if (best === null || (round.nResultMs as number) <= (best.nResultMs as number)) best = round;
  }
  const aMo10: number[] = [];
  for (let i = 9; i < aResults.length; i++) {
    const aWindow = aResults.slice(i - 9, i + 1);
    aMo10.push(aWindow.includes(DNF) ? DNF : aWindow.reduce((a, b) => a + b, 0) / 10);
  }
  return {
    aResults,
    nCount: aResults.length,
    current: aComplete[aComplete.length - 1] ?? null,
    best,
    nReached: nTargetMs === undefined ? null : aResults.filter((n) => n <= nTargetMs).length,
    nCurrentMo10: aMo10[aMo10.length - 1] ?? null,
    nBestMo10: aMo10.length === 0 ? null : Math.min(...aMo10),
  };
}
