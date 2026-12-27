import type { Solve } from "@/lib/db/schema";
import type { EventId } from "@/lib/scramble/events";
import { DNF, effectiveMs } from "./average";

/** Solves of the event needed before a time can look impossible. */
const N_MIN_EARLIER = 5;
const N_RECENT = 12;

/** Events where a lucky scramble gives a real single far below the usual time. */
const A_SHORT_EVENTS: readonly EventId[] = ["222", "skewb", "pyram"];
const N_SHORT_MS = 5000;

/** No time is too fast in 2x2, Skewb and Pyraminx for people who usually take under 5 s (user request 2026-12-27). */
export const isLuckyEvent = (event: EventId, nUsualMs: number): boolean => A_SHORT_EVENTS.includes(event) && nUsualMs < N_SHORT_MS;

/**
 * Whether the newest solve looks like a false start (user request 2026-12-23: 1.2 s in a 12 s session got the
 * crown and confetti): under a third of the median of the last 12 and under 60 % of the best single before it.
 * Not in short events (`isLuckyEvent`), never for entered results (FMC moves, MultiBLD) or a DNF.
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
  if (isLuckyEvent(solve.event, nMedian)) return false;
  return solve.timeMs < nMedian / 3 && solve.timeMs < nBest * 0.6;
}
