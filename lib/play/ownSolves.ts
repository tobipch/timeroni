import type { Solve } from "@/lib/db/schema";
import type { EventId } from "@/lib/scramble/events";
import { effectiveMs } from "@/lib/stats/average";
import { isLikelyMisstart } from "@/lib/stats/misstart";
import type { Penalty } from "@/lib/timer/time";
import { pbClaims, withSolve, type EventHistory, type PbClaim } from "./history";

/* What a new solve of this device means to the room: is it a PB, or too fast to be real? */

export interface OwnHistory {
  event: EventId;
  history: EventHistory;
  /** Values of the session the solves go to, oldest first (the running ao5 and ao12). */
  aTail: number[];
}

/** Enough of a solve for the false start check. */
const asSolve = (event: EventId, nMs: number, i: number): Solve => ({ id: String(i), sessionId: "", timeMs: Number.isFinite(nMs) ? nMs : 0, penalty: Number.isFinite(nMs) ? "none" : "dnf", scramble: "", event, createdAt: 0, updatedAt: 0, deleted: false });

/** Far too fast compared with the solves before it (a false start): not told to the others as a PB. */
export const isMisstart = (before: OwnHistory, nTimeMs: number, penalty: Penalty): boolean =>
  isLikelyMisstart([{ ...asSolve(before.event, nTimeMs, 0), penalty }, ...before.aTail.map((n, i) => asSolve(before.event, n, i + 1)).reverse()]);

/** The PBs it sets against what was known before it (unknown: none). */
export const claimsOf = (before: OwnHistory | null, nTimeMs: number, penalty: Penalty, bMisstart: boolean): PbClaim[] =>
  before && !bMisstart ? pbClaims(before.history.bests, before.history.nSolves, before.aTail, effectiveMs({ timeMs: nTimeMs, penalty })) : [];

/** What is known after it. */
export function withOwnSolve(before: OwnHistory, nTimeMs: number, penalty: Penalty, bMisstart: boolean): OwnHistory {
  const nValue = effectiveMs({ timeMs: nTimeMs, penalty });
  return { ...before, history: bMisstart ? before.history : withSolve(before.history, before.aTail, nValue), aTail: [...before.aTail, nValue].slice(-12) };
}
