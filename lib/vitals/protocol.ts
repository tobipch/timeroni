import * as z from "zod/mini";

/*
 * Speed of real page loads (speed proposal V7, user decision 2026-12-07): sent once per visit, anonymous
 * (no account, no device id), shown as p75 on the admin page.
 */

/** Pages a visit can start on (anything else is reported as "other"). */
export const A_VITALS_ROUTES = ["/", "/times", "/stats", "/sessions", "/settings", "/tools", "/export", "/import", "/admin", "other"] as const;
/** Solves in the active session, in steps (shows whether large sessions are common: proposal V5). */
export const A_SOLVE_BUCKETS = ["0", "1-999", "1k-9k", "10k-49k", "50k+", "unknown"] as const;
export type SolveBucket = (typeof A_SOLVE_BUCKETS)[number];

const ms = z.nullable(z.number().check(z.int(), z.gte(0), z.lte(120_000)));

export const vitalsReportSchema = z.object({
  route: z.enum(A_VITALS_ROUTES),
  device: z.enum(["mobile", "desktop"]),
  solves: z.enum(A_SOLVE_BUCKETS),
  lcp: ms,
  fcp: ms,
  ttfb: ms,
  inp: ms,
  cls: z.nullable(z.number().check(z.gte(0), z.lte(100))),
  /** Time from the start of the page load to the first scramble on the timer. */
  scramble: ms,
});
export type VitalsReport = z.infer<typeof vitalsReportSchema>;

export function solveBucket(nSolves: number | null): SolveBucket {
  if (nSolves === null) return "unknown";
  if (nSolves === 0) return "0";
  if (nSolves < 1000) return "1-999";
  if (nSolves < 10_000) return "1k-9k";
  if (nSolves < 50_000) return "10k-49k";
  return "50k+";
}

/** 75th percentiles of the reports in a period (null without values). */
const p75Schema = z.object({
  nVisits: z.number(),
  lcp: z.nullable(z.number()),
  fcp: z.nullable(z.number()),
  ttfb: z.nullable(z.number()),
  inp: z.nullable(z.number()),
  cls: z.nullable(z.number()),
  scramble: z.nullable(z.number()),
});
export type VitalsP75 = z.infer<typeof p75Schema>;

export const vitalsStatsSchema = z.object({
  last7: p75Schema,
  last28: p75Schema,
  /** Last 28 days, mobile and desktop apart. */
  aDevices: z.array(z.extend(p75Schema, { sDevice: z.string() })),
  /** Last 28 days per start page, most visits first. */
  aRoutes: z.array(z.extend(p75Schema, { sRoute: z.string() })),
  /** Last 28 days per size of the active session (start-up time to the first scramble). */
  aSolves: z.array(z.extend(p75Schema, { sSolves: z.string() })),
});
export type VitalsStats = z.infer<typeof vitalsStatsSchema>;
