import type { Penalty } from "./time";

export const N_INSPECTION_MS = 15000;
export const N_INSPECTION_DNF_MS = 17000;
export const A_WARNING_MS = [8000, 12000] as const;

export type InspectionWarning = (typeof A_WARNING_MS)[number];

/** WCA A3a1: up to 15 s no penalty, up to 17 s +2, beyond that DNF. */
export function inspectionPenalty(nElapsedMs: number): Penalty {
  if (nElapsedMs <= N_INSPECTION_MS) return "none";
  if (nElapsedMs <= N_INSPECTION_DNF_MS) return "plus2";
  return "dnf";
}

/** Returns the highest warning threshold crossed between two elapsed values, if any. */
export function crossedWarning(nPrevElapsedMs: number, nElapsedMs: number): InspectionWarning | null {
  let warning: InspectionWarning | null = null;
  for (const nWarning of A_WARNING_MS) {
    if (nPrevElapsedMs < nWarning && nElapsedMs >= nWarning) warning = nWarning;
  }
  return warning;
}

/** Text shown during inspection (count up or count down, then "+2" / "DNF"). */
export function formatInspection(nElapsedMs: number, bCountdown: boolean): string {
  const penalty = inspectionPenalty(nElapsedMs);
  if (penalty === "plus2") return "+2";
  if (penalty === "dnf") return "DNF";
  const nSecondsUp = Math.floor(Math.max(0, nElapsedMs) / 1000);
  return String(bCountdown ? 15 - nSecondsUp : nSecondsUp);
}
