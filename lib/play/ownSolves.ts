import type { Solve } from "@/lib/db/schema";
import type { EventId } from "@/lib/scramble/events";
import { DNF, effectiveMs } from "@/lib/stats/average";
import type { Penalty } from "@/lib/timer/time";
import { pbClaims, withSolve, type EventHistory, type PbClaim, type PbKind } from "./history";

/* What a new solve of this device means to the others: is it a PB, or too fast to be real? */

export interface OwnHistory {
  event: EventId;
  history: EventHistory;
  /** Values of the session the solves go to, oldest first (the running ao5 and ao12). */
  aTail: number[];
  /** How many of them came after the last one that was too fast to be real; Infinity = none was. */
  nSinceSlip: number;
}

const M_SIZE: Record<PbKind, number> = { single: 1, ao5: 5, ao12: 12 };
/** Up to this PB a lucky scramble can give a far better time (user request 2027-01-01). */
const N_SHORT_MS = 5000;
/** With fewer solves the best says little. */
const N_MIN_SOLVES = 5;

/** Too far below the best to be real: under half of it, in short events under a third. */
export const isTooFast = (nMs: number, nBest: number): boolean => nMs < nBest / (nBest <= N_SHORT_MS ? 3 : 2);

/** Too fast to be real compared with the best before it (a wrong stop): not told to the others as a PB. */
export const isMisstart = ({ history }: OwnHistory, nTimeMs: number, penalty: Penalty): boolean =>
  history.nSolves >= N_MIN_SOLVES && history.bests.single !== null && isTooFast(effectiveMs({ timeMs: nTimeMs, penalty }), history.bests.single);

/** `nSinceSlip` of stored solves: each of the session's newest ones (`aTail`) against all older ones of the event. */
export function sinceSlip(aTail: readonly Solve[], aAll: readonly Solve[]): number {
  for (let i = aTail.length - 1; i >= 0; i--) {
    const solve = aTail[i] as Solve;
    let nBest = DNF;
    let nOlder = 0;
    for (const other of aAll) {
      if (other.createdAt >= solve.createdAt) continue;
      nOlder++;
      nBest = Math.min(nBest, effectiveMs(other));
    }
    if (nOlder >= N_MIN_SOLVES && nBest !== DNF && isTooFast(effectiveMs(solve), nBest)) return aTail.length - 1 - i;
  }
  return Infinity;
}

/** The PBs it sets against what was known before it (unknown: none). None with a time that is too fast to be real in it. */
export function claimsOf(before: OwnHistory | null, nTimeMs: number, penalty: Penalty): PbClaim[] {
  if (!before || isMisstart(before, nTimeMs, penalty)) return [];
  return pbClaims(before.history.bests, before.history.nSolves, before.aTail, effectiveMs({ timeMs: nTimeMs, penalty })).filter((c) => before.nSinceSlip + 1 >= M_SIZE[c.kind] && !isTooFast(c.ms, c.before));
}

/** What is known after it. */
export function withOwnSolve(before: OwnHistory, nTimeMs: number, penalty: Penalty): OwnHistory {
  const nValue = effectiveMs({ timeMs: nTimeMs, penalty });
  const aTail = [...before.aTail, nValue].slice(-12);
  if (isMisstart(before, nTimeMs, penalty)) return { ...before, aTail, nSinceSlip: 0 };
  const nSinceSlip = before.nSinceSlip + 1;
  const history = withSolve(before.history, before.aTail, nValue);
  // An average with such a time in it is no best either.
  const keep = (kind: PbKind) => (nSinceSlip >= M_SIZE[kind] ? history : before.history).bests[kind];
  return { ...before, history: { ...history, bests: { single: keep("single"), ao5: keep("ao5"), ao12: keep("ao12") } }, aTail, nSinceSlip };
}
