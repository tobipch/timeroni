import { A_VITALS_ROUTES, solveBucket, type VitalsReport } from "./protocol";

/*
 * Real-user speed (speed proposal V7): LCP, FCP, TTFB, INP, CLS and the time to the first scramble,
 * measured with the browser's PerformanceObserver (no library) and sent once when the page is hidden.
 * LCP / FCP / TTFB / scramble belong to the page the visit started on; INP and CLS cover the whole visit.
 */

/** The timer sets this mark when the first scramble of the visit is on screen. */
export const S_SCRAMBLE_MARK = "timeroni:first-scramble";

export interface LayoutShift {
  value: number;
  startTime: number;
  hadRecentInput: boolean;
}

/** CLS as the browsers define it: the largest session window (gaps under 1 s, at most 5 s long). */
export function clsOf(aShifts: readonly LayoutShift[]): number {
  let nMax = 0;
  let nWindow = 0;
  let nWindowStart = 0;
  let nLast = -Infinity;
  for (const shift of aShifts) {
    if (shift.hadRecentInput) continue;
    if (shift.startTime - nLast > 1000 || shift.startTime - nWindowStart > 5000) {
      nWindow = 0;
      nWindowStart = shift.startTime;
    }
    nWindow += shift.value;
    nLast = shift.startTime;
    nMax = Math.max(nMax, nWindow);
  }
  return nMax;
}

/** INP: the longest interaction, ignoring one of every 50 (the 98th percentile for long visits). */
export function inpOf(mInteractions: ReadonlyMap<number, number>): number | null {
  if (mInteractions.size === 0) return null;
  const aSorted = [...mInteractions.values()].sort((a, b) => b - a);
  return aSorted[Math.min(aSorted.length - 1, Math.floor(aSorted.length / 50))] ?? null;
}

export function routeOf(sPath: string): VitalsReport["route"] {
  const sClean = sPath.length > 1 ? sPath.replace(/\/+$/, "") : sPath;
  return (A_VITALS_ROUTES as readonly string[]).includes(sClean) ? (sClean as VitalsReport["route"]) : "other";
}

const round = (n: number | null | undefined): number | null => (n === null || n === undefined || !Number.isFinite(n) ? null : Math.min(120_000, Math.max(0, Math.round(n))));

/** Starts measuring; the report is sent once, the first time the page is hidden. */
let bStarted = false;

export function startVitals(solveCount: () => number | null, sUrl = "/api/vitals"): void {
  // Once per page load (React's strict mode runs effects twice in development).
  if (bStarted) return;
  bStarted = true;
  if (typeof PerformanceObserver === "undefined" || !PerformanceObserver.supportedEntryTypes) return;
  const aTypes = PerformanceObserver.supportedEntryTypes;
  const sRoute = routeOf(location.pathname);
  let nLcp: number | null = null;
  let bLcpFinal = false;
  const aShifts: LayoutShift[] = [];
  const mInteractions = new Map<number, number>();
  const observe = (sType: string, onEntry: (entry: PerformanceEntry) => void, options: Record<string, unknown> = {}) => {
    if (!aTypes.includes(sType)) return;
    new PerformanceObserver((list) => list.getEntries().forEach(onEntry)).observe({ type: sType, buffered: true, ...options });
  };
  observe("largest-contentful-paint", (entry) => {
    if (!bLcpFinal) nLcp = entry.startTime;
  });
  // LCP stops at the first input, as in the browsers' own reporting.
  const stopLcp = () => {
    bLcpFinal = true;
  };
  addEventListener("pointerdown", stopLcp, { once: true, capture: true });
  addEventListener("keydown", stopLcp, { once: true, capture: true });
  observe("layout-shift", (entry) => aShifts.push(entry as unknown as LayoutShift));
  observe(
    "event",
    (entry) => {
      const nId = (entry as PerformanceEntry & { interactionId?: number }).interactionId ?? 0;
      if (nId > 0) mInteractions.set(nId, Math.max(mInteractions.get(nId) ?? 0, entry.duration));
    },
    { durationThreshold: 16 },
  );

  let bSent = false;
  const send = (event: Event) => {
    if (bSent || (event.type === "visibilitychange" && document.visibilityState !== "hidden")) return;
    bSent = true;
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const fcp = performance.getEntriesByName("first-contentful-paint")[0];
    const scramble = performance.getEntriesByName(S_SCRAMBLE_MARK)[0];
    const report: VitalsReport = {
      route: sRoute,
      device: matchMedia("(pointer: coarse)").matches ? "mobile" : "desktop",
      solves: solveBucket(solveCount()),
      lcp: round(nLcp),
      fcp: round(fcp?.startTime),
      ttfb: round(navigation?.responseStart),
      inp: round(inpOf(mInteractions)),
      cls: Math.round(clsOf(aShifts) * 1000) / 1000,
      // Only when the visit started on the timer (a later visit to it would count the time on other pages).
      scramble: sRoute === "/" ? round(scramble?.startTime) : null,
    };
    const sBody = JSON.stringify(report);
    if (!navigator.sendBeacon?.(sUrl, sBody)) {
      // No beacon (or refused): a keepalive request survives the page going away too.
      fetch(sUrl, { method: "POST", body: sBody, keepalive: true }).catch(() => undefined);
    }
  };
  addEventListener("visibilitychange", send);
  addEventListener("pagehide", send);
}
