import { desc, eq, sql } from "drizzle-orm";
import type { AdminStats } from "@/lib/admin/stats";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";
import { N_SYNC_RECORD_LIMIT } from "@/lib/sync/protocol";
import { vitalsStats } from "@/lib/server/vitals";

const N_DAY_MS = 86_400_000;
/** Storage shown against this size on the admin page (Hostpoint: the database shares the hosting plan's space). */
const N_DB_LIMIT_BYTES = 1e9;
/** last_sync_at is written at most this often per user (one small update, not one per sync round). */
export const N_LAST_SYNC_STEP_MS = 10 * 60_000;

/** WCA IDs allowed on the admin page: Vercel variable ADMIN_WCA_IDS, separated by commas or spaces. */
export function adminWcaIds(sValue: string | undefined = process.env.ADMIN_WCA_IDS): string[] {
  return (sValue ?? "")
    .split(/[\s,;]+/)
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^\d{4}[A-Z]{4}\d{2}$/.test(s));
}

export function isAdmin(sWcaId: string | null | undefined, aAdmins: readonly string[] = adminWcaIds()): boolean {
  return Boolean(sWcaId) && aAdmins.includes((sWcaId as string).toUpperCase());
}

/** Notes a sync request of the user (admin page: active accounts). */
export async function touchLastSync(db: Db, sUserId: string, nNow: number): Promise<void> {
  await db
    .update(schema.users)
    .set({ lastSyncAt: nNow })
    .where(sql`${schema.users.id} = ${sUserId} and (${schema.users.lastSyncAt} is null or ${schema.users.lastSyncAt} < ${nNow - N_LAST_SYNC_STEP_MS})`);
}

const num = (value: unknown): number => Number(value ?? 0);

/** Accounts listed on the admin page from this share of the sync record limit. */
const N_LIMIT_WARN_SHARE = 0.9;

/**
 * Counts over the whole database: accounts, synced data, storage and the rooms of the tools, plus the
 * accounts at or near the sync record limit (WCA ID and name, so the admin can judge each case).
 */
export async function adminStats(db: Db, nNow: number, nRecordLimit: number = N_SYNC_RECORD_LIMIT): Promise<AdminStats> {
  const u = schema.users;
  const r = schema.syncRecords;
  const [accounts] = await db
    .select({
      nTotal: sql<number>`count(*)`,
      nNew7: sql<number>`count(case when ${u.createdAt} >= ${nNow - 7 * N_DAY_MS} then 1 end)`,
      nNew30: sql<number>`count(case when ${u.createdAt} >= ${nNow - 30 * N_DAY_MS} then 1 end)`,
      nActive1: sql<number>`count(case when ${u.lastSyncAt} >= ${nNow - N_DAY_MS} then 1 end)`,
      nActive7: sql<number>`count(case when ${u.lastSyncAt} >= ${nNow - 7 * N_DAY_MS} then 1 end)`,
      nActive30: sql<number>`count(case when ${u.lastSyncAt} >= ${nNow - 30 * N_DAY_MS} then 1 end)`,
    })
    .from(u);
  const [data] = await db
    .select({
      nWithData: sql<number>`count(distinct ${r.userId})`,
      nSolves: sql<number>`count(case when ${r.kind} = 'solve' and not ${r.deleted} then 1 end)`,
      nDeletedSolves: sql<number>`count(case when ${r.kind} = 'solve' and ${r.deleted} then 1 end)`,
      nSessions: sql<number>`count(case when ${r.kind} = 'session' and not ${r.deleted} then 1 end)`,
      nSolvesChanged7: sql<number>`count(case when ${r.kind} = 'solve' and ${r.updatedAt} >= ${nNow - 7 * N_DAY_MS} then 1 end)`,
    })
    .from(r);
  const [storage] = await db
    .select({
      nDatabaseBytes: sql<number>`sum(data_length + index_length)`,
      nSyncBytes: sql<number>`sum(case when table_name = 'sync_records' then data_length + index_length else 0 end)`,
    })
    .from(sql`information_schema.tables`)
    .where(sql`table_schema = database()`);
  const [prestige] = await db
    .select({ nRooms: sql<number>`count(distinct ${schema.mpMembers.room})`, nPlayers: sql<number>`count(*)` })
    .from(schema.mpMembers)
    .where(eq(schema.mpMembers.active, true));
  const [battle] = await db
    .select({ nRooms: sql<number>`count(distinct ${schema.cbMembers.room})`, nPlayers: sql<number>`count(*)` })
    .from(schema.cbMembers)
    .where(eq(schema.cbMembers.active, true));
  const nRecords = sql<number>`count(*)`;
  const aNearLimit = await db
    .select({ sWcaId: u.wcaId, sName: u.name, nRecords })
    .from(r)
    .innerJoin(u, eq(u.id, r.userId))
    .groupBy(u.id, u.wcaId, u.name)
    .having(sql`count(*) >= ${Math.ceil(nRecordLimit * N_LIMIT_WARN_SHARE)}`)
    .orderBy(desc(nRecords));
  return {
    nGeneratedAt: nNow,
    accounts: {
      nTotal: num(accounts?.nTotal),
      nWithData: num(data?.nWithData),
      nNew7: num(accounts?.nNew7),
      nNew30: num(accounts?.nNew30),
      nActive1: num(accounts?.nActive1),
      nActive7: num(accounts?.nActive7),
      nActive30: num(accounts?.nActive30),
    },
    data: { nSolves: num(data?.nSolves), nDeletedSolves: num(data?.nDeletedSolves), nSessions: num(data?.nSessions), nSolvesChanged7: num(data?.nSolvesChanged7) },
    storage: { nDatabaseBytes: num(storage?.nDatabaseBytes), nSyncBytes: num(storage?.nSyncBytes), nLimitBytes: N_DB_LIMIT_BYTES },
    rooms: { nPrestigeRooms: num(prestige?.nRooms), nPrestigePlayers: num(prestige?.nPlayers), nBattleRooms: num(battle?.nRooms), nBattlePlayers: num(battle?.nPlayers) },
    vitals: await vitalsStats(db, nNow),
    limit: { nRecordLimit, aAccounts: aNearLimit.map((row) => ({ sWcaId: row.sWcaId, sName: row.sName, nRecords: num(row.nRecords) })) },
  };
}
