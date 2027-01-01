import * as z from "zod/mini";
import { signalsStatsSchema } from "@/lib/signals/protocol";
import { vitalsStatsSchema } from "@/lib/vitals/protocol";

/** The admin page's numbers (GET /api/admin), shared by server and client. */
export const adminStatsSchema = z.object({
  nGeneratedAt: z.number(),
  accounts: z.object({
    nTotal: z.number(),
    nWithData: z.number(),
    nNew1: z.number(),
    nNew7: z.number(),
    nNew30: z.number(),
    nActive1: z.number(),
    nActive7: z.number(),
    nActive30: z.number(),
  }),
  data: z.object({
    nSolves: z.number(),
    nDeletedSolves: z.number(),
    nSessions: z.number(),
    /** By the time of the solve, not of its upload (imports of old solves do not count). */
    nSolves1: z.number(),
    nSolves7: z.number(),
    nSolves30: z.number(),
  }),
  /** Running totals at the end of each UTC day since the release; the last entry is today. */
  trend: z.object({
    nStart: z.number(),
    aAccounts: z.array(z.number()),
    aSolves: z.array(z.number()),
    /** Solves done before the release (imported from other timers), not part of aSolves. */
    nSolvesBefore: z.number(),
  }),
  storage: z.object({
    nDatabaseBytes: z.number(),
    nSyncBytes: z.number(),
    nLimitBytes: z.number(),
  }),
  rooms: z.object({
    nPrestigeRooms: z.number(),
    nPrestigePlayers: z.number(),
    nBattleRooms: z.number(),
    nBattlePlayers: z.number(),
  }),
  /** Speed of real visits (speed proposal V7). */
  vitals: vitalsStatsSchema,
  /** Errors and friction of real visits. */
  signals: signalsStatsSchema,
  /** Accounts at or near the sync record limit (from 90 %), most records first: shown by name to judge them one by one. */
  limit: z.object({
    nRecordLimit: z.number(),
    aAccounts: z.array(z.object({ sWcaId: z.nullable(z.string()), sName: z.string(), nRecords: z.number() })),
  }),
});
export type AdminStats = z.infer<typeof adminStatsSchema>;

/** First day the app was online (UTC): start of the trends on the admin page. */
export const N_RELEASE_MS = Date.UTC(2026, 10, 29);

/** Axis values from 0 to at least nMax in whole steps of 1, 2 or 5 times a power of ten (at most 5 values). */
export function countTicks(nMax: number): number[] {
  let nStep = 1;
  for (let i = 0; nStep * 4 < nMax; i++) nStep *= i % 3 === 1 ? 2.5 : 2;
  const nSteps = Math.max(1, Math.ceil(nMax / nStep));
  return Array.from({ length: nSteps + 1 }, (_, i) => i * nStep);
}

/** "1.2 MB", "340 kB", "512 B" (decimal units; no decimals from 100 GB). */
export function formatBytes(nBytes: number): string {
  if (nBytes >= 1e9) return `${(nBytes / 1e9).toFixed(nBytes >= 100e9 ? 0 : 2)} GB`;
  if (nBytes >= 1e6) return `${(nBytes / 1e6).toFixed(1)} MB`;
  if (nBytes >= 1e3) return `${(nBytes / 1e3).toFixed(0)} kB`;
  return `${nBytes} B`;
}
