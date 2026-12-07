import type { Solve } from "@/lib/db/schema";
import { appendSolve, computeStats, type SessionStats } from "./summary";

/*
 * Statistics of the active session's solves, shared by the timer's card, the Stats tab and the Times tab.
 * Keyed by the data store's solves array (a new array after every change), so a tab opened again computes
 * nothing; after one new solve the result is extended instead of recomputed (speed proposals V3 / V4).
 */

export interface SessionData {
  /** The solves oldest first (the data store keeps newest first). */
  aOldestFirst: readonly Solve[];
  stats: SessionStats;
}

const M_CACHE = new WeakMap<readonly Solve[], SessionData>();
let last: { aNewestFirst: readonly Solve[]; data: SessionData } | null = null;

/** True when aNext is aPrev with exactly one solve in front (the same objects otherwise). */
function oneAdded(aPrev: readonly Solve[], aNext: readonly Solve[]): boolean {
  if (aNext.length !== aPrev.length + 1) return false;
  for (let i = 0; i < aPrev.length; i++) if (aNext[i + 1] !== aPrev[i]) return false;
  return true;
}

/** Statistics of a newest-first solves array (as in the data snapshot). */
export function sessionData(aNewestFirst: readonly Solve[]): SessionData {
  const cached = M_CACHE.get(aNewestFirst);
  if (cached) return cached;
  const newest = aNewestFirst[0];
  let data: SessionData;
  if (last && newest && oneAdded(last.aNewestFirst, aNewestFirst)) {
    data = { aOldestFirst: [...last.data.aOldestFirst, newest], stats: appendSolve(last.data.stats, newest) };
  } else {
    const aOldestFirst = [...aNewestFirst].reverse();
    data = { aOldestFirst, stats: computeStats(aOldestFirst) };
  }
  M_CACHE.set(aNewestFirst, data);
  last = { aNewestFirst, data };
  return data;
}
