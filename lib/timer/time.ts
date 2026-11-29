export type Penalty = "none" | "plus2" | "dnf";

const N_TEN_MINUTES_MS = 10 * 60 * 1000;

/** WCA: singles are truncated to 1/100 s, from 10 minutes on to whole seconds. */
export function truncateSingle(nMs: number): number {
  if (!Number.isFinite(nMs) || nMs <= 0) return 0;
  const nWhole = Math.floor(nMs);
  if (nWhole >= N_TEN_MINUTES_MS) return Math.floor(nWhole / 1000) * 1000;
  return Math.floor(nWhole / 10) * 10;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** Formats a non-negative millisecond value as e.g. "9.87", "1:02.34", "10:02". */
export function formatMs(nMs: number): string {
  const nSafe = Math.max(0, Math.floor(nMs));
  const nMinutes = Math.floor(nSafe / 60000);
  const nSeconds = Math.floor((nSafe % 60000) / 1000);
  const nCentis = Math.floor((nSafe % 1000) / 10);
  if (nMinutes >= 10) return `${nMinutes}:${pad2(nSeconds)}`;
  if (nMinutes > 0) return `${nMinutes}:${pad2(nSeconds)}.${pad2(nCentis)}`;
  return `${nSeconds}.${pad2(nCentis)}`;
}

/** Formats a solve result including its penalty ("DNF", "12.34+"). */
export function formatResult(nTimeMs: number, penalty: Penalty): string {
  if (penalty === "dnf") return "DNF";
  if (penalty === "plus2") return `${formatMs(nTimeMs + 2000)}+`;
  return formatMs(nTimeMs);
}
