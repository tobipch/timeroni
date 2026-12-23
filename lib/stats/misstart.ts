import type { Solve } from "@/lib/db/schema";
import { DNF, effectiveMs } from "./average";

/** Solves of the event needed before a time can look impossible. */
const N_MIN_EARLIER = 5;
const N_RECENT = 12;

/**
 * Whether the newest solve looks like a false start (user request 2026-12-23: 1.2 s in a 12 s session got the
 * crown and confetti): under a third of the median of the last 12 and under 60 % of the best single before it.
 * Lucky 2x2 solves stay below neither. Never for entered results (FMC moves, MultiBLD) or a DNF.
 */
export function isLikelyMisstart(aNewestFirst: readonly Solve[]): boolean {
  const solve = aNewestFirst[0];
  if (!solve || solve.penalty === "dnf" || solve.multi || solve.event === "333fm") return false;
  const aEarlier: number[] = [];
  let nBest = DNF;
  for (let i = 1; i < aNewestFirst.length; i++) {
    const other = aNewestFirst[i] as Solve;
    const nMs = effectiveMs(other);
    if (other.event !== solve.event || nMs === DNF) continue;
    if (aEarlier.length < N_RECENT) aEarlier.push(nMs);
    nBest = Math.min(nBest, nMs);
  }
  if (aEarlier.length < N_MIN_EARLIER) return false;
  const nMedian = aEarlier.sort((a, b) => a - b)[Math.floor(aEarlier.length / 2)] as number;
  return solve.timeMs < nMedian / 3 && solve.timeMs < nBest * 0.6;
}
