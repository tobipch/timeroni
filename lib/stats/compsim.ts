import type { Solve } from "@/lib/db/schema";
import { ao5, bo3, mo3 } from "./average";

const A_THREE_SOLVE_EVENTS: readonly string[] = ["666", "777", "333bf", "444bf", "555bf", "333fm"];
const A_BLD_EVENTS: readonly string[] = ["333bf", "444bf", "555bf"];

export function roundSize(sEvent: string): number {
  return A_THREE_SOLVE_EVENTS.includes(sEvent) ? 3 : 5;
}

export type RoundFormat = "ao5" | "mo3" | "bo3";

export function roundFormat(sEvent: string): RoundFormat {
  if (A_BLD_EVENTS.includes(sEvent)) return "bo3";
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
    const sEvent = (solves[0] as Solve).event; // rounds are never empty
    const format = roundFormat(sEvent);
    const nSize = roundSize(sEvent);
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
    const nCount = aSolvesNewestFirst.filter((s) => s.roundId === sCurrentId).length;
    if (nCount < roundSize(sEvent)) return sCurrentId;
  }
  return createId();
}
