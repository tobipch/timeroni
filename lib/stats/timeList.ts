/*
 * The Times tab's list as in CubeTime: search, "Sort by" Date / Time, "Order by" Ascending /
 * Descending (default: newest first), filters "Has Penalty" / "Has Comment", and for multiphase
 * sessions the time of one phase.
 */
import type { Solve } from "@/lib/db/schema";
import { DNF, effectiveMs } from "./average";

export interface TimeListOptions {
  sQuery: string;
  sortBy: "date" | "time";
  bAscending: boolean;
  bHasPenalty: boolean;
  bHasComment: boolean;
  /** 0 = whole solve, n = phase n (multiphase). */
  nPhase: number;
}

export const defaultTimeListOptions: TimeListOptions = {
  sQuery: "",
  sortBy: "date",
  bAscending: false,
  bHasPenalty: false,
  bHasComment: false,
  nPhase: 0,
};

/** Duration of phase n (1-based) or the effective time (0); DNF for a DNF solve or a missing phase. */
export function phaseValue(solve: Solve, nPhase: number): number {
  if (nPhase === 0) return effectiveMs(solve);
  if (solve.penalty === "dnf") return DNF;
  const nEnd = solve.phasesMs?.[nPhase - 1];
  if (nEnd === undefined) return DNF;
  return nEnd - (solve.phasesMs?.[nPhase - 2] ?? 0);
}

/**
 * Filters and sorts the solves (input newest first). The search matches the comment or the shown
 * time text (`formatTime` gives the text as displayed).
 */
export function timeList(aNewestFirst: readonly Solve[], options: TimeListOptions, formatTime: (solve: Solve) => string): Solve[] {
  const sNeedle = options.sQuery.trim().toLowerCase();
  // Times are shown as "DNF" and with a decimal point: "dnf" and "12,3" (decimal comma keyboards) match too.
  const sTimeNeedle = sNeedle.replace(/,/g, ".");
  const aFiltered = aNewestFirst.filter(
    (solve) =>
      (!options.bHasPenalty || solve.penalty !== "none") &&
      (!options.bHasComment || (solve.comment ?? "").trim() !== "") &&
      (sNeedle === "" || (solve.comment ?? "").toLowerCase().includes(sNeedle) || formatTime(solve).toLowerCase().includes(sTimeNeedle)),
  );
  if (options.sortBy === "date") return options.bAscending ? aFiltered.reverse() : aFiltered;
  // By time: fastest first when ascending; DNFs always at the slow end; ties keep the date order.
  const aKeyed = aFiltered.map((solve, nIndex) => ({ solve, nIndex, nValue: phaseValue(solve, options.nPhase) }));
  aKeyed.sort((a, b) => (a.nValue === b.nValue ? a.nIndex - b.nIndex : a.nValue - b.nValue));
  const aSorted = aKeyed.map((k) => k.solve);
  return options.bAscending ? aSorted : aSorted.reverse();
}
