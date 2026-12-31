import { DNF, effectiveMs, meanOfValues } from "@/lib/stats/average";
import { bestOf, lastAverage, rollingAverage } from "@/lib/stats/rolling";
import type { Solve } from "@/lib/db/schema";
import type { Base, Fair } from "./game";

/*
 * What the device knows about the player in one event, over all sessions: the bests (to tell a real PB, which everyone
 * in the room sees) and the numbers a fair race is measured against. Computed from the stored solves.
 */

const N_DAY_MS = 86_400_000;
const N_MONTH_DAYS = 30;
/** Fewer solves say nothing about the usual time. */
const N_MIN_SOLVES = 5;
/** Without solves in the last month: the newest ones, whenever they were. */
const N_RECENT = 50;
/** The largest average that can be a PB here (as on the timer's PB line). */
const N_LARGEST = 12;

export const A_PB_KINDS = ["single", "ao5", "ao12"] as const;
export type PbKind = (typeof A_PB_KINDS)[number];
/** A new best: its value and how much faster it is than the one before. */
export interface PbClaim {
  kind: PbKind;
  ms: number;
  before: number;
}

type Bests = Record<PbKind, number | null>;

export interface EventHistory {
  bests: Bests;
  nSolves: number;
  /** Mean of the last 30 days, else of the newest solves. */
  usual: Base | null;
  /** Best ao5 of the last 30 days: the nearest thing to an official average for who has none. */
  nMonthAo5: number | null;
}

const finite = (n: number | null | undefined): number | null => (n === null || n === undefined || n === DNF ? null : n);

/** `aSessions`: the solves of each session of the event, oldest first (averages never mix sessions). */
export function eventHistory(aSessions: readonly (readonly Solve[])[], nNow: number): EventHistory {
  const bests: Bests = { single: null, ao5: null, ao12: null };
  const better = (kind: PbKind, n: number | null) => {
    if (n !== null && (bests[kind] === null || n < bests[kind])) bests[kind] = n;
  };
  const nSince = nNow - N_MONTH_DAYS * N_DAY_MS;
  const aAll: { nAt: number; nMs: number }[] = [];
  let nMonthAo5: number | null = null;
  for (const aSolves of aSessions) {
    const aValues = aSolves.map(effectiveMs);
    aSolves.forEach((s, i) => aAll.push({ nAt: s.createdAt, nMs: aValues[i] as number }));
    better("single", finite(bestOf(aValues)?.nValue));
    const aAo5 = rollingAverage(aValues, 5);
    better("ao5", finite(bestOf(aAo5)?.nValue));
    better("ao12", finite(bestOf(rollingAverage(aValues, 12))?.nValue));
    const nRecentAo5 = finite(bestOf(aAo5.filter((_, i) => (aSolves[i - 4]?.createdAt ?? 0) >= nSince))?.nValue);
    if (nRecentAo5 !== null && (nMonthAo5 === null || nRecentAo5 < nMonthAo5)) nMonthAo5 = nRecentAo5;
  }
  const aOk = aAll.filter((s) => s.nMs !== DNF).sort((a, b) => b.nAt - a.nAt);
  const aMonth = aOk.filter((s) => s.nAt >= nSince);
  const mean = (a: typeof aOk): number => Math.round(meanOfValues(a.map((s) => s.nMs)) ?? 0);
  const usual: Base | null = aMonth.length >= N_MIN_SOLVES ? { ms: mean(aMonth), src: "month" } : aOk.length >= N_MIN_SOLVES ? { ms: mean(aOk.slice(0, N_RECENT)), src: "recent" } : null;
  return { bests, nSolves: aAll.length, usual, nMonthAo5 };
}

/** The player's number for a fair race; null = unknown (the player types it). `nOfficialCentis`: WCA average. */
export function baseFor(fair: Fair, history: EventHistory, nOfficialCentis: number | undefined): Base | null {
  if (fair === "official") {
    if (nOfficialCentis !== undefined) return { ms: nOfficialCentis * 10, src: "official" };
    if (history.nMonthAo5 !== null) return { ms: Math.round(history.nMonthAo5), src: "ao5" };
  }
  return history.usual;
}

/**
 * The bests a new solve sets: `aTail` = the session's values before it, oldest first. Only a real improvement of an
 * earlier value; a single needs a few earlier solves, else every solve of a beginner would be one.
 */
export function pbClaims(bests: Bests, nSolves: number, aTail: readonly number[], nValue: number): PbClaim[] {
  const aValues = [...aTail.slice(1 - N_LARGEST), nValue];
  const mNow: Bests = { single: nSolves >= N_MIN_SOLVES ? finite(nValue) : null, ao5: finite(lastAverage(aValues, 5)), ao12: finite(lastAverage(aValues, 12)) };
  return A_PB_KINDS.flatMap((kind) => {
    const nNow = mNow[kind];
    const nBefore = bests[kind];
    // Whole milliseconds on both sides: an average may differ behind the comma only.
    return nNow !== null && nBefore !== null && Math.round(nNow) < Math.round(nBefore) ? [{ kind, ms: Math.round(nNow), before: Math.round(nBefore) }] : [];
  });
}

/** The history with one more solve (the next PB is compared with it). */
export function withSolve(history: EventHistory, aTail: readonly number[], nValue: number): EventHistory {
  const aValues = [...aTail.slice(1 - N_LARGEST), nValue];
  const min = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));
  const { bests } = history;
  return {
    ...history,
    nSolves: history.nSolves + 1,
    bests: { single: min(bests.single, finite(nValue)), ao5: min(bests.ao5, finite(lastAverage(aValues, 5))), ao12: min(bests.ao12, finite(lastAverage(aValues, 12))) },
  };
}
