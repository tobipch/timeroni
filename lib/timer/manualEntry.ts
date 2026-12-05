import { truncateSingle, type Penalty } from "./time";

export interface ManualTime {
  nTimeMs: number;
  penalty: Penalty;
}

const N_MAX_MS = 10 * 60 * 60 * 1000;

function fromParts(nMinutes: number, nSeconds: number, nFractionMs: number): number | null {
  if (nSeconds >= 60 && nMinutes > 0) return null;
  const nMs = nMinutes * 60000 + nSeconds * 1000 + nFractionMs;
  return nMs > 0 && nMs <= N_MAX_MS ? truncateSingle(nMs) : null;
}

/**
 * Parses typed times: "1234" -> 12.34, "12345" -> 1:23.45, "12.34", "1:23.45",
 * "1:23" (also with a decimal comma), a trailing "+" for +2, or "DNF". Returns null for invalid input.
 */
export function parseManualTime(sInput: string): ManualTime | null {
  // A decimal comma ("12,50", the decimal key of many keyboards) is read as a point.
  let sText = sInput.trim().toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");
  if (sText === "dnf") return { nTimeMs: 0, penalty: "dnf" };
  let penalty: Penalty = "none";
  if (sText.endsWith("+")) {
    penalty = "plus2";
    sText = sText.slice(0, -1);
  }

  let nMs: number | null = null;
  const digitsOnly = /^\d{1,7}$/.exec(sText);
  if (digitsOnly) {
    const sPadded = sText.padStart(5, "0");
    const nCentis = Number(sPadded.slice(-2));
    const nSeconds = Number(sPadded.slice(-4, -2));
    const nMinutes = Number(sPadded.slice(0, -4));
    nMs = fromParts(nMinutes, nSeconds, nCentis * 10);
  } else {
    const match = /^(?:(\d{1,3}):)?(\d{1,5})(?:\.(\d{1,3}))?$/.exec(sText);
    if (match) {
      const nMinutes = match[1] ? Number(match[1]) : 0;
      if (match[1] && (match[2] as string).length > 2) return null;
      const nFractionMs = match[3] ? Number(match[3].padEnd(3, "0")) : 0;
      nMs = fromParts(nMinutes, Number(match[2]), nFractionMs);
    }
  }
  return nMs === null ? null : { nTimeMs: nMs, penalty };
}
