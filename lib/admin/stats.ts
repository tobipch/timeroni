import * as z from "zod/mini";
import { vitalsStatsSchema } from "@/lib/vitals/protocol";

/** The admin page's numbers (GET /api/admin), shared by server and client. */
export const adminStatsSchema = z.object({
  nGeneratedAt: z.number(),
  accounts: z.object({
    nTotal: z.number(),
    nWithData: z.number(),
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
    nSolvesChanged7: z.number(),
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
  /** Accounts at or near the sync record limit (from 90 %), most records first: shown by name to judge them one by one. */
  /** Speed of real visits (speed proposal V7). */
  vitals: vitalsStatsSchema,
  limit: z.object({
    nRecordLimit: z.number(),
    aAccounts: z.array(z.object({ sWcaId: z.nullable(z.string()), sName: z.string(), nRecords: z.number() })),
  }),
});
export type AdminStats = z.infer<typeof adminStatsSchema>;

/** "1.2 MB", "340 kB", "512 B" (decimal units; no decimals from 100 GB). */
export function formatBytes(nBytes: number): string {
  if (nBytes >= 1e9) return `${(nBytes / 1e9).toFixed(nBytes >= 100e9 ? 0 : 2)} GB`;
  if (nBytes >= 1e6) return `${(nBytes / 1e6).toFixed(1)} MB`;
  if (nBytes >= 1e3) return `${(nBytes / 1e3).toFixed(0)} kB`;
  return `${nBytes} B`;
}
