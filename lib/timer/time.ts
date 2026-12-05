export type Penalty = "none" | "plus2" | "dnf";

/** Decimal places shown for times (setting "Times Displayed To", as in CubeTime). */
export type TimePrecision = 2 | 3;
/**
 * How values are shown: a time precision, or "moves" for FMC, whose results are move counts stored as
 * moves * 1000 (so every average works unchanged): singles "28", averages and means "28.33" (WCA).
 */
export type Precision = TimePrecision | "moves";
export const N_DEFAULT_PRECISION: Precision = 3;
export const N_MS_PER_MOVE = 1000;

/** Raw times are stored in whole milliseconds (display precision is a separate setting). */
export function truncateSingle(nMs: number): number {
  if (!Number.isFinite(nMs) || nMs <= 0) return 0;
  return Math.floor(nMs);
}

/** Decimal places the running timer shows ("Timer Update" in CubeTime); -1 = no live time ("..."). */
export type TimerUpdate = -1 | 0 | 1 | 2 | 3;

function unitOf(nDp: 0 | 1 | 2 | 3): number {
  return 10 ** (3 - nDp);
}

function pad(n: number, nWidth: number): string {
  return String(n).padStart(nWidth, "0");
}

function formatTruncated(nMs: number, nDp: 0 | 1 | 2 | 3): string {
  const nUnit = unitOf(nDp);
  const nSafe = Math.floor(Math.max(0, nMs) / nUnit) * nUnit;
  const nMinutes = Math.floor(nSafe / 60000);
  const nSeconds = Math.floor((nSafe % 60000) / 1000);
  const sFraction = nDp === 0 ? "" : `.${pad(Math.floor((nSafe % 1000) / nUnit), nDp)}`;
  if (nMinutes > 0) return `${nMinutes}:${pad(nSeconds, 2)}${sFraction}`;
  return `${nSeconds}${sFraction}`;
}

/** Formats milliseconds as "9.876" / "1:02.345" (3 d.p.) or "9.87" / "1:02.34" (2 d.p.), truncating. */
export function formatMs(nMs: number, nDp: Precision = N_DEFAULT_PRECISION): string {
  if (nDp === "moves") {
    const nMoves = Math.max(0, nMs) / N_MS_PER_MOVE;
    return Number.isInteger(nMoves) ? String(nMoves) : (Math.floor(nMoves * 100 + 1e-9) / 100).toFixed(2);
  }
  return formatTruncated(nMs, nDp);
}

/** Live time while running: "Timer Update" decimals (truncated), or "..." for none (as in CubeTime). */
export function formatRunning(nMs: number, nUpdate: TimerUpdate): string {
  return nUpdate === -1 ? "..." : formatTruncated(nMs, nUpdate);
}

/** Formats a single including its penalty ("DNF", "12.345+"); singles are truncated. */
export function formatResult(nTimeMs: number, penalty: Penalty, nDp: Precision = N_DEFAULT_PRECISION): string {
  if (penalty === "dnf") return "DNF";
  if (penalty === "plus2") return `${formatMs(nTimeMs + 2000, nDp)}+`;
  return formatMs(nTimeMs, nDp);
}

/** Averages and means are rounded (half up) to the shown precision. */
export function roundToPrecision(nMs: number, nDp: Precision = N_DEFAULT_PRECISION): number {
  if (!Number.isFinite(nMs)) return nMs;
  const nUnit = nDp === "moves" ? N_MS_PER_MOVE / 100 : unitOf(nDp);
  // The small epsilon keeps exact halves (e.g. 12345 / 10) from rounding down through float error.
  return Math.round(nMs / nUnit + 1e-9) * nUnit;
}

export function formatAverageMs(nMs: number, nDp: Precision = N_DEFAULT_PRECISION): string {
  if (nDp === "moves") return (roundToPrecision(nMs, nDp) / N_MS_PER_MOVE).toFixed(2);
  return formatMs(roundToPrecision(nMs, nDp), nDp);
}
