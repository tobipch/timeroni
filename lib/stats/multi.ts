import type { Penalty } from "@/lib/timer/time";

/*
 * 3x3x3 Multi-Blind (WCA 9f12c, H1b): points = solved minus unsolved; DNF when the points are below 0 or
 * only 1 cube is solved. Better = more points, then less time, then fewer unsolved cubes. Time limit:
 * 10 minutes per cube; WCA stops at 60 minutes (6 cubes), here at N_MULTI_MAX_LIMIT_MIN (10 cubes, user request).
 * At the limit the attempt is scored with the limit as its time. Times are recorded in whole seconds.
 */

export const N_MULTI_MIN_CUBES = 2;
/** Most cubes per attempt here (the scrambles of an attempt must fit into one solve record). */
export const N_MULTI_MAX_CUBES = 60;
const N_MINUTE_MS = 60_000;
/** Longest time limit of an attempt in minutes (WCA: 60; raised on user request). */
export const N_MULTI_MAX_LIMIT_MIN = 100;

export interface MultiResult {
  solved: number;
  attempted: number;
}

export interface MultiSolve {
  timeMs: number;
  multi?: MultiResult;
}

export function multiPoints(result: MultiResult): number {
  return result.solved - (result.attempted - result.solved);
}

export function isMultiDnf(result: MultiResult): boolean {
  return multiPoints(result) < 0 || result.solved < 2;
}

export function multiPenalty(result: MultiResult): Penalty {
  return isMultiDnf(result) ? "dnf" : "none";
}

/** Time limit of an attempt (WCA H1b: 10 minutes per cube; capped at N_MULTI_MAX_LIMIT_MIN instead of 60). */
export function multiTimeLimitMs(nCubes: number): number {
  return Math.min(10 * Math.max(1, nCubes), N_MULTI_MAX_LIMIT_MIN) * N_MINUTE_MS;
}

/** Negative when a is better (sort ascending = best first); DNF results come last. */
export function compareMulti(a: MultiSolve, b: MultiSolve): number {
  const rank = (s: MultiSolve) => (s.multi && !isMultiDnf(s.multi) ? 0 : 1);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  // Two DNFs (or results without cubes) are equal.
  if (rank(a) === 1 || !a.multi || !b.multi) return 0;
  return multiPoints(b.multi) - multiPoints(a.multi) || a.timeMs - b.timeMs || a.multi.attempted - a.multi.solved - (b.multi.attempted - b.multi.solved);
}

/** "52:10" (whole seconds, truncated). */
export function formatMultiTime(nMs: number): string {
  const nSeconds = Math.floor(Math.max(0, nMs) / 1000);
  return `${Math.floor(nSeconds / 60)}:${String(nSeconds % 60).padStart(2, "0")}`;
}

/** "7/8 52:10", or "DNF" (with the count in brackets when bCount: "DNF (1/2)"). */
export function formatMulti(solve: MultiSolve, bCount = false): string {
  const m = solve.multi;
  if (!m) return "-";
  const sCount = `${m.solved}/${m.attempted}`;
  if (isMultiDnf(m)) return bCount ? `DNF (${sCount})` : "DNF";
  return `${sCount} ${formatMultiTime(solve.timeMs)}`;
}

/**
 * A typed time: "52:10", "5210" (csTimer style: the last two digits are seconds) or "45". Whole seconds in
 * ms, null when it is not a time.
 */
export function parseMultiTime(sText: string): number | null {
  const s = sText.trim();
  const colon = /^(\d{1,3}):(\d{2})$/.exec(s);
  const digits = /^\d{1,5}$/.exec(s);
  if (!colon && !digits) return null;
  const nMinutes = colon ? Number(colon[1]) : Math.floor(Number(s) / 100);
  const nSeconds = colon ? Number(colon[2]) : Number(s) % 100;
  if (nSeconds >= 60) return null;
  const nMs = (nMinutes * 60 + nSeconds) * 1000;
  return nMs > 0 ? nMs : null;
}

export interface MultiSummary {
  best: MultiSolve | null;
  last: MultiSolve | null;
  /** Mean of the points (a DNF counts as 0), null without attempts. */
  nMeanPoints: number | null;
  /** All solved cubes / all attempted cubes, 0 ... 1. */
  nAccuracy: number | null;
  nAttempts: number;
}

/** Statistics of a MultiBLD session (solves newest first, as the data store keeps them). */
export function multiSummary(aSolves: readonly MultiSolve[]): MultiSummary {
  const aWith = aSolves.filter((s): s is MultiSolve & { multi: MultiResult } => s.multi !== undefined);
  const aValid = aWith.filter((s) => !isMultiDnf(s.multi));
  const nAttempted = aWith.reduce((n, s) => n + s.multi.attempted, 0);
  return {
    best: aValid.length > 0 ? ([...aValid].sort(compareMulti)[0] ?? null) : null,
    last: aWith[0] ?? null,
    nMeanPoints: aWith.length > 0 ? aWith.reduce((n, s) => n + (isMultiDnf(s.multi) ? 0 : multiPoints(s.multi)), 0) / aWith.length : null,
    nAccuracy: nAttempted > 0 ? aWith.reduce((n, s) => n + s.multi.solved, 0) / nAttempted : null,
    nAttempts: aWith.length,
  };
}

/** Is this the session's best result (ties count, never a DNF)? For the confetti and the crown. */
export function isBestMulti(aSolves: readonly MultiSolve[], solve: MultiSolve): boolean {
  if (!solve.multi || isMultiDnf(solve.multi)) return false;
  return aSolves.every((other) => other === solve || compareMulti(solve, other) <= 0);
}
