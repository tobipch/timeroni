import type { Solve } from "@/lib/db/schema";
import { DNF, effectiveMs } from "@/lib/stats/average";

/**
 * Old scrambles (user request 2026-12-23): very rarely the next scramble is one the user solved long ago in the
 * same session. Nothing tells before the solve; afterwards the timer compares both times.
 */

/** About one solve in this many gets one. */
export const N_OLD_SCRAMBLE_ODDS = 200;
/** The old solve is at least this old, so nobody remembers the scramble. */
export const N_OLD_SCRAMBLE_MS = 60 * 24 * 60 * 60 * 1000;

/**
 * Events where the scramble decides a lot, with the fewest moves of a full scramble (imported sessions can hold
 * short practice scrambles). Not the big cubes, Megaminx and Clock, where every scramble is about the same.
 */
const M_MIN_MOVES: Partial<Record<Solve["event"], number>> = { "333": 15, "333oh": 15, "333bf": 15, "222": 9, pyram: 8, skewb: 8, sq1: 8, fto: 15 };

function isFullScramble(sEvent: Solve["event"], sScramble: string): boolean {
  const nMin = M_MIN_MOVES[sEvent];
  if (nMin === undefined) return false;
  // 2x2 turns R, U and F only here; older and imported ones may not.
  if (sEvent === "222" && !/^[RUF2' ]+$/.test(sScramble)) return false;
  const nMoves = sEvent === "sq1" ? sScramble.split("/").length - 1 : sScramble.trim().split(/\s+/).length;
  return nMoves >= nMin;
}

/**
 * The old scramble to show next, or null (nearly always). `random` gives 0 to 1. Each scramble comes back once:
 * one that is in the session twice already is out.
 */
export function pickOldScramble(aSolves: readonly Solve[], sEvent: Solve["event"], nNow: number, random: () => number = Math.random): string | null {
  if (M_MIN_MOVES[sEvent] === undefined || random() >= 1 / N_OLD_SCRAMBLE_ODDS) return null;
  const M_count = new Map<string, number>();
  for (const solve of aSolves) M_count.set(solve.scramble, (M_count.get(solve.scramble) ?? 0) + 1);
  const aOld = aSolves.filter(
    (s) => s.event === sEvent && !s.scrambleType && s.penalty !== "dnf" && nNow - s.createdAt >= N_OLD_SCRAMBLE_MS && M_count.get(s.scramble) === 1 && isFullScramble(sEvent, s.scramble),
  );
  return aOld[Math.floor(random() * aOld.length)]?.scramble ?? null;
}

export interface OldScramble {
  /** The time back then (with +2) and its day. */
  nOldMs: number;
  nOldAt: number;
  nNewMs: number;
  bImproved: boolean;
}

/**
 * The comparison for a solve on an old scramble, null for every other solve. Read from the solves, so it also
 * works after a reload. Only when the last solve with this scramble is long ago: not for a locked scramble.
 */
export function oldScrambleOf(aSolves: readonly Solve[], solve: Solve): OldScramble | null {
  if (M_MIN_MOVES[solve.event] === undefined || solve.scramble === "") return null;
  let old: Solve | null = null;
  for (const s of aSolves) {
    if (s.scramble === solve.scramble && s.id !== solve.id && s.event === solve.event && s.createdAt <= solve.createdAt && (!old || s.createdAt > old.createdAt)) old = s;
  }
  if (!old || solve.createdAt - old.createdAt < N_OLD_SCRAMBLE_MS) return null;
  const nOldMs = effectiveMs(old);
  const nNewMs = effectiveMs(solve);
  if (nOldMs === DNF) return null;
  return { nOldMs, nOldAt: old.createdAt, nNewMs, bImproved: nNewMs < nOldMs };
}
