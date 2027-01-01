import * as z from "zod/mini";

/*
 * Problems of real visits (user request 2026-12-23, "Probleme automatisch sehen"): counts of errors and of a
 * few signs of friction, shown on the admin page. Anonymous: no account, no device id, no times, never an
 * error text (it could contain a name); only where it happened (uncaught errors: kind and place in the code)
 * and a number per kind of error.
 */

/** What is counted besides errors. first_*: time from opening the app on the timer to the first solve. */
export const A_COUNTERS = [
  "visit",
  "save_failed",
  "scramble_failed",
  "sync_failed",
  "misstart",
  "deleted_fast",
  "penalty_undone",
  "switch_menu",
  "switch_list",
  "first_10s",
  "first_30s",
  "first_60s",
  "first_later",
] as const;
export type Counter = (typeof A_COUNTERS)[number];

/** Areas of the error log (the source given to logError); anything else is "other". */
const A_ERROR_AREAS = ["app", "ui", "storage", "data", "sync", "scramble", "pwa", "import", "export", "sessions", "records", "goals", "solver", "alg trainer", "daily", "feedback", "weekly", "other"] as const;
export type ErrorArea = (typeof A_ERROR_AREAS)[number];

export const A_BROWSERS = ["Chrome", "Safari", "Firefox", "Edge", "Samsung", "Other"] as const;
export const A_SYSTEMS = ["iOS", "Android", "Computer"] as const;

const count = z.number().check(z.int(), z.gte(1), z.lte(10_000));

export const signalsReportSchema = z.object({
  /** Build of the app: date and commit ("2026-12-23 397c3b5"), "dev" locally. */
  version: z.string().check(z.regex(/^(dev|\d{4}-\d{2}-\d{2} [0-9a-z]{1,8})$/)),
  browser: z.enum(A_BROWSERS),
  system: z.enum(A_SYSTEMS),
  counts: z.array(z.object({ counter: z.enum(A_COUNTERS), n: count })).check(z.maxLength(A_COUNTERS.length)),
  errors: z
    .array(
      z.object({
        area: z.enum(A_ERROR_AREAS),
        code: z.number().check(z.int(), z.gte(0), z.lte(9999)),
        n: count,
        /** Uncaught errors: kind and place in the code ("TypeError 1a2b.js:1:2345", see errorPlace). */
        place: z.optional(z.string().check(z.regex(/^[A-Za-z]{1,40}( [\w.~-]{1,63}:\d{1,7}:\d{1,7})?$/))),
      }),
    )
    .check(z.maxLength(20)),
});
export type SignalsReport = z.infer<typeof signalsReportSchema>;

export function errorArea(sSource: string): ErrorArea {
  const s = sSource.toLowerCase();
  return A_ERROR_AREAS.find((sArea) => s.startsWith(sArea)) ?? "other";
}

/**
 * A number (0-9999) per kind of error: the same for the same message, whatever ids, numbers and quoted names it
 * contains. The error log in Settings shows it too, so a number on the admin page can be matched to a text.
 */
export function errorCode(sMessage: string): number {
  const sKind = sMessage.replace(/"[^"]*"|'[^']*'/g, "").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "").replace(/\d+/g, "").slice(0, 300);
  // FNV-1a
  let nHash = 0x811c9dc5;
  for (let i = 0; i < sKind.length; i++) nHash = Math.imul(nHash ^ sKind.charCodeAt(i), 0x01000193) >>> 0;
  return nHash % 10_000;
}

/** Two periods next to each other: the last 7 days and the 7 days before. */
const weeks = { n7: z.number(), nBefore: z.number() };
export const signalsStatsSchema = z.object({
  aCounts: z.array(z.object({ sCounter: z.enum(A_COUNTERS), ...weeks })),
  /** Most frequent first (last 7 days, then the week before). */
  aErrors: z.array(
    z.object({
      sArea: z.string(),
      nCode: z.number(),
      ...weeks,
      /** Oldest version seen with it in the last 90 days, and where it happened in the two weeks. */
      sFirstVersion: z.string(),
      aWhere: z.array(z.string()),
      /** Kind and place in the code of the last one that said so. */
      sPlace: z.optional(z.string()),
    }),
  ),
});
export type SignalsStats = z.infer<typeof signalsStatsSchema>;

/** Worth a look (red on the admin page): new this week, or at least twice the week before and 5 more. */
export function isRising(nLast7: number, nBefore: number): boolean {
  return nBefore === 0 ? nLast7 > 0 : nLast7 >= 2 * nBefore && nLast7 >= nBefore + 5;
}
