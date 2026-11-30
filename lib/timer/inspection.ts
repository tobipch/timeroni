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

/**
 * Number shown during inspection: elapsed whole seconds, or (counting down) 15 ... 0 and "-" once
 * the 15 s are over, as in CubeTime.
 */
export function formatInspection(nElapsedMs: number, bCountdown: boolean): string {
  const nSecondsUp = Math.floor(Math.max(0, nElapsedMs) / 1000);
  if (!bCountdown) return String(nSecondsUp);
  const nLeft = 15 - nSecondsUp;
  return nLeft < 0 ? "-" : String(nLeft);
}

/** Penalty marker shown next to the inspection time ("[+2]" / "[DNF]"), empty without penalty. */
export function inspectionSuffix(nElapsedMs: number): string {
  const penalty = inspectionPenalty(nElapsedMs);
  return penalty === "plus2" ? "[+2]" : penalty === "dnf" ? "[DNF]" : "";
}

/** Colour stage of the inspection time: yellow from 8 s, orange from 12 s, red from 15 s. */
export function inspectionStage(nElapsedMs: number): "8" | "12" | "15" | null {
  if (nElapsedMs >= 15000) return "15";
  if (nElapsedMs >= 12000) return "12";
  if (nElapsedMs >= 8000) return "8";
  return null;
}
