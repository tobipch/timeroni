import type { Solve } from "@/lib/db/schema";
import { appendSolve, computeStats, truncateStats, type SessionStats } from "./summary";

/*
 * Statistics of the active session's solves, shared by the timer's card, the Stats tab and the Times tab.
 * Keyed by the data store's solves array (a new array after every change), so a tab opened again computes
 * nothing; after a change among the newest solves (a new one, +2, DNF, delete) the result is taken back to the
 * unchanged older solves and extended instead of recomputed (speed proposals V3 / V4).
 */

export interface SessionData {
  /** The solves oldest first (the data store keeps newest first). */
  aOldestFirst: readonly Solve[];
  stats: SessionStats;
}

const M_CACHE = new WeakMap<readonly Solve[], SessionData>();
let last: { aNewestFirst: readonly Solve[]; data: SessionData } | null = null;

/** With more changed solves than this at the newest end, everything is computed afresh. */
const N_MAX_EXTEND = 3;

/** How many of the oldest solves both newest-first lists share (the same objects), or null when more than the newest few differ. */
function sharedOldest(aPrev: readonly Solve[], aNext: readonly Solve[]): number | null {
  const nMin = Math.min(aPrev.length, aNext.length);
  let nShared = 0;
  while (nShared < nMin && aPrev[aPrev.length - 1 - nShared] === aNext[aNext.length - 1 - nShared]) nShared++;
  return nShared > 0 && Math.max(aPrev.length, aNext.length) - nShared <= N_MAX_EXTEND ? nShared : null;
}

/** Statistics of a newest-first solves array (as in the data snapshot). */
export function sessionData(aNewestFirst: readonly Solve[]): SessionData {
  const cached = M_CACHE.get(aNewestFirst);
  if (cached) return cached;
  const aOldestFirst = [...aNewestFirst].reverse();
  const nShared = last ? sharedOldest(last.aNewestFirst, aNewestFirst) : null;
  const stats =
    last && nShared !== null ? aOldestFirst.slice(nShared).reduce(appendSolve, truncateStats(last.data.stats, nShared)) : computeStats(aOldestFirst);
  const data: SessionData = { aOldestFirst, stats };
  M_CACHE.set(aNewestFirst, data);
  last = { aNewestFirst, data };
  return data;
}
