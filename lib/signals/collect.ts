import type { Penalty } from "@/lib/timer/time";
import { errorArea, errorCode, type A_BROWSERS, type A_SYSTEMS, type Counter, type ErrorArea, type SignalsReport } from "./protocol";

/*
 * Counts problems of this visit in memory and sends them when the page is hidden (see protocol.ts). Counting
 * never throws and never waits, so it can be called from the data layer and the timer.
 */

const N_QUICK_MS = 10_000;
const N_ERRORS_MAX = 20;

const mCounts = new Map<Counter, number>();
const mErrors = new Map<string, { area: ErrorArea; code: number; n: number; place?: string }>();
let lastPenalty: { sId: string; from: Penalty; nAt: number } | null = null;
let bFirstSolveNoted = false;

export function countSignal(counter: Counter): void {
  mCounts.set(counter, Math.min(10_000, (mCounts.get(counter) ?? 0) + 1));
}

/**
 * Kind of an uncaught error and where in the code it happened ("TypeError 1a2b.js:1:2345"), never its text.
 * Only names of script files: a page address could say more than the place.
 */
export function errorPlace(error: unknown, event?: { filename?: string; lineno?: number; colno?: number }): string {
  const sName = error instanceof Error ? error.name : "";
  const sKind = /^[A-Za-z]{1,40}$/.test(sName) ? sName : error === undefined || error === null ? "NoDetails" : "Other";
  const frame = /([\w.~-]{1,60}\.js)(?:\?[^\s:)]*)?:(\d{1,7}):(\d{1,7})/.exec(error instanceof Error ? (error.stack ?? "") : "");
  if (frame) return `${sKind} ${frame[1]}:${frame[2]}:${frame[3]}`;
  const sFile = /([\w.~-]{1,60}\.js)(?:\?.*)?$/.exec(event?.filename ?? "")?.[1];
  return sFile ? `${sKind} ${sFile}:${event?.lineno ?? 0}:${event?.colno ?? 0}` : sKind;
}

export function countError(sSource: string, sMessage: string, sPlace?: string): void {
  const area = errorArea(sSource);
  const code = errorCode(sMessage);
  const sKey = `${area}:${code}`;
  const entry = mErrors.get(sKey);
  if (entry) entry.n = Math.min(10_000, entry.n + 1);
  else if (mErrors.size < N_ERRORS_MAX) mErrors.set(sKey, { area, code, n: 1, ...(sPlace ? { place: sPlace } : {}) });
}

/** A solve deleted within 10 s after it ended: a false start or a wrong stop. */
export function noteDelete(solve: { createdAt: number }, nNow: number): void {
  if (nNow - solve.createdAt <= N_QUICK_MS) countSignal("deleted_fast");
}

/** A penalty taken back to what it was within 10 s: probably the wrong button. */
export function notePenalty(sId: string, from: Penalty, to: Penalty, nNow: number): void {
  if (from === to) return;
  if (lastPenalty?.sId === sId && lastPenalty.from === to && nNow - lastPenalty.nAt <= N_QUICK_MS) {
    countSignal("penalty_undone");
    lastPenalty = null;
    return;
  }
  lastPenalty = { sId, from, nAt: nNow };
}

/** The first solve of a visit that began on the timer; nSinceOpenMs = performance.now(). */
export function noteSolve(nSinceOpenMs: number): void {
  if (bFirstSolveNoted) return;
  bFirstSolveNoted = true;
  countSignal(nSinceOpenMs <= 10_000 ? "first_10s" : nSinceOpenMs <= 30_000 ? "first_30s" : nSinceOpenMs <= 60_000 ? "first_60s" : "first_later");
}

export function browserOf(sUserAgent: string): (typeof A_BROWSERS)[number] {
  if (/SamsungBrowser/.test(sUserAgent)) return "Samsung";
  if (/Edg(A|iOS)?\//.test(sUserAgent)) return "Edge";
  if (/Firefox|FxiOS/.test(sUserAgent)) return "Firefox";
  if (/Chrome|CriOS/.test(sUserAgent)) return "Chrome";
  return /Safari|iPhone|iPad/.test(sUserAgent) ? "Safari" : "Other";
}

export function systemOf(sUserAgent: string, bTouchMac: boolean): (typeof A_SYSTEMS)[number] {
  if (/iPhone|iPad|iPod/.test(sUserAgent) || (bTouchMac && /Macintosh/.test(sUserAgent))) return "iOS";
  return /Android/.test(sUserAgent) ? "Android" : "Computer";
}

/** Everything counted since the last call, or null when there is nothing; empties the counters. */
export function takeReport(): SignalsReport | null {
  if (mCounts.size === 0 && mErrors.size === 0) return null;
  const report: SignalsReport = {
    version: process.env.NEXT_PUBLIC_APP_VERSION ?? "dev",
    browser: browserOf(navigator.userAgent),
    system: systemOf(navigator.userAgent, navigator.maxTouchPoints > 1),
    counts: [...mCounts].map(([counter, n]) => ({ counter, n })),
    errors: [...mErrors.values()],
  };
  mCounts.clear();
  mErrors.clear();
  return report;
}

let bStarted = false;

export function startSignals(sUrl = "/api/signals"): void {
  if (bStarted) return;
  bStarted = true;
  countSignal("visit");
  // A visit that starts elsewhere says nothing about how fast the first solve comes.
  if (location.pathname !== "/") bFirstSolveNoted = true;
  const send = (event: Event) => {
    if (event.type === "visibilitychange" && document.visibilityState !== "hidden") return;
    const report = takeReport();
    if (!report) return;
    const sBody = JSON.stringify(report);
    // Refused beacon: a keepalive request survives the page going away too. Lost offline: only a count.
    if (!navigator.sendBeacon?.(sUrl, sBody)) fetch(sUrl, { method: "POST", body: sBody, keepalive: true }).catch(() => undefined);
  };
  addEventListener("visibilitychange", send);
  addEventListener("pagehide", send);
}
