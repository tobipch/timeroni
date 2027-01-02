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

const S_DNF_END = /d(nf?)?$/;
const normalize = (sInput: string): string => sInput.trim().toLowerCase().replace(/\s+/g, "").replace(/,/g, ".");

/** "1287" -> "12.87" while typing; what has a point or colon already stays. */
function withPoint(sTime: string): string {
  if (!/^\d{1,7}$/.test(sTime)) return sTime;
  const sPadded = String(Number(sTime)).padStart(3, "0");
  const sSeconds = sPadded.slice(0, -2);
  const sClock = sSeconds.length > 2 ? `${sSeconds.slice(0, -2)}:${sSeconds.slice(-2)}` : sSeconds;
  return `${sClock}.${sPadded.slice(-2)}`;
}

/** How a time looks while it is typed. `sDnfTime`: the time of a typed DNF, shown below it. */
export function typedView(sInput: string): { sText: string; penalty: Penalty; sDnfTime: string } {
  const sText = normalize(sInput);
  const dnf = S_DNF_END.exec(sText);
  if (dnf) return { sText: "DNF", penalty: "dnf", sDnfTime: dnf.index > 0 ? withPoint(sText.slice(0, dnf.index)) : "" };
  const bPlus2 = sText.endsWith("+");
  return { sText: bPlus2 ? `${withPoint(sText.slice(0, -1))}+` : withPoint(sText), penalty: bPlus2 ? "plus2" : "none", sDnfTime: "" };
}

const N_TYPED_MAX = 9;
const splitTyped = (sInput: string): [string, string] => {
  const sEnd = /(\+|d(nf?)?)$/i.exec(sInput)?.[0] ?? "";
  return [sInput.slice(0, sInput.length - sEnd.length), sEnd];
};

/** A key of the app's keypad: goes before a "+" or "d" that is there already. */
export function addTyped(sInput: string, sKey: string): string {
  const [sTime, sEnd] = splitTyped(sInput);
  return sTime.length >= N_TYPED_MAX ? sInput : sTime + sKey + sEnd;
}

/** The +2 / DNF keys on a typed time: on, or off again. */
export function togglePenalty(sInput: string, penalty: "plus2" | "dnf"): string {
  const [sTime] = splitTyped(sInput);
  if (typedView(sInput).penalty === penalty) return sTime;
  if (penalty === "dnf") return `${sTime}d`;
  return sTime === "" ? sInput : `${sTime}+`;
}

/**
 * Parses typed times: "1234" -> 12.34, "12345" -> 1:23.45, "12.34", "1:23.45",
 * "1:23" (also with a decimal comma), a trailing "+" for +2, "DNF" (or just "d"),
 * also after a time ("1234d"). Returns null for invalid input.
 */
export function parseManualTime(sInput: string): ManualTime | null {
  // A decimal comma ("12,50", the decimal key of many keyboards) is read as a point.
  let sText = normalize(sInput);
  let penalty: Penalty = "none";
  const dnf = S_DNF_END.exec(sText);
  if (dnf) {
    penalty = "dnf";
    sText = sText.slice(0, dnf.index);
    // No time, or "0": a DNF without one.
    if (/^0*$/.test(sText)) return { nTimeMs: 0, penalty };
  } else if (sText.endsWith("+")) {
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
