import { desc, eq, sql } from "drizzle-orm";
import { N_RELEASE_MS, type AdminStats } from "@/lib/admin/stats";
import * as schema from "@/lib/server/db/schema";
import type { Db } from "@/lib/server/sync";
import { N_SYNC_RECORD_LIMIT } from "@/lib/sync/protocol";
import { signalsStats } from "@/lib/server/signals";
import { vitalsStats } from "@/lib/server/vitals";

const N_DAY_MS = 86_400_000;
/** Storage shown against this size on the admin page (Hostpoint: 100 GB, user decision 2026-12-22). */
const N_DB_LIMIT_BYTES = 100e9;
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

/** Running totals per day since the release from counts per day (days since the release; outside ones go to the first / last day). */
function runningTotals(aRows: readonly { nDay: number; nCount: number }[], nDays: number): number[] {
  const aTotals = new Array<number>(nDays).fill(0);
  for (const row of aRows) {
    const nDay = Math.min(nDays - 1, Math.max(0, row.nDay));
    aTotals[nDay] = (aTotals[nDay] ?? 0) + row.nCount;
  }
  let nSum = 0;
  return aTotals.map((n) => (nSum += n));
}

/**
 * Accounts and solves over time since the release, and the solves of the last 24 hours, 7 and 30 days. A solve counts
 * at the time it was done: updated_at minus the compact format's `d` (or createdAt in old full-object rows).
 */
async function activity(db: Db, nNow: number): Promise<{ trend: AdminStats["trend"]; nSolves1: number; nSolves7: number; nSolves30: number }> {
  const u = schema.users;
  const r = schema.syncRecords;
  const nDays = Math.max(1, Math.floor((nNow - N_RELEASE_MS) / N_DAY_MS) + 1);
  const accountDay = sql<number>`floor((${u.createdAt} - ${N_RELEASE_MS}) / ${N_DAY_MS})`.as("n_day");
  const aAccountDays = await db.select({ nDay: accountDay, nCount: sql<number>`count(*)` }).from(u).groupBy(accountDay);
  const solves = db
    .select({
      at: sql<number>`coalesce(cast(json_value(${r.data}, '$.createdAt') as signed), ${r.updatedAt} - coalesce(cast(json_value(${r.data}, '$.d') as signed), 0))`.as("at"),
    })
    .from(r)
    .where(sql`${r.kind} = 'solve' and not ${r.deleted}`)
    .as("solves");
  const solveDay = sql<number>`floor((${solves.at} - ${N_RELEASE_MS}) / ${N_DAY_MS})`.as("n_day");
  const aSolveDays = (
    await db
      .select({
        nDay: solveDay,
        nCount: sql<number>`count(*)`,
        nLast1: sql<number>`count(case when ${solves.at} between ${nNow - N_DAY_MS} and ${nNow} then 1 end)`,
        nLast7: sql<number>`count(case when ${solves.at} between ${nNow - 7 * N_DAY_MS} and ${nNow} then 1 end)`,
        nLast30: sql<number>`count(case when ${solves.at} between ${nNow - 30 * N_DAY_MS} and ${nNow} then 1 end)`,
      })
      .from(solves)
      .groupBy(solveDay)
  ).map((row) => ({ nDay: num(row.nDay), nCount: num(row.nCount), nLast1: num(row.nLast1), nLast7: num(row.nLast7), nLast30: num(row.nLast30) }));
  return {
    trend: {
      nStart: N_RELEASE_MS,
      aAccounts: runningTotals(aAccountDays.map((row) => ({ nDay: num(row.nDay), nCount: num(row.nCount) })), nDays),
      aSolves: runningTotals(aSolveDays.filter((row) => row.nDay >= 0), nDays),
      nSolvesBefore: aSolveDays.reduce((n, row) => n + (row.nDay < 0 ? row.nCount : 0), 0),
    },
    nSolves1: aSolveDays.reduce((n, row) => n + row.nLast1, 0),
    nSolves7: aSolveDays.reduce((n, row) => n + row.nLast7, 0),
    nSolves30: aSolveDays.reduce((n, row) => n + row.nLast30, 0),
  };
}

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
      nNew1: sql<number>`count(case when ${u.createdAt} >= ${nNow - N_DAY_MS} then 1 end)`,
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
  const { trend, nSolves1, nSolves7, nSolves30 } = await activity(db, nNow);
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
      nNew1: num(accounts?.nNew1),
      nNew7: num(accounts?.nNew7),
      nNew30: num(accounts?.nNew30),
      nActive1: num(accounts?.nActive1),
      nActive7: num(accounts?.nActive7),
      nActive30: num(accounts?.nActive30),
    },
    data: { nSolves: num(data?.nSolves), nDeletedSolves: num(data?.nDeletedSolves), nSessions: num(data?.nSessions), nSolves1, nSolves7, nSolves30 },
    trend,
    storage: { nDatabaseBytes: num(storage?.nDatabaseBytes), nSyncBytes: num(storage?.nSyncBytes), nLimitBytes: N_DB_LIMIT_BYTES },
    rooms: { nPrestigeRooms: num(prestige?.nRooms), nPrestigePlayers: num(prestige?.nPlayers), nBattleRooms: num(battle?.nRooms), nBattlePlayers: num(battle?.nPlayers) },
    vitals: await vitalsStats(db, nNow),
    signals: await signalsStats(db, nNow),
    limit: { nRecordLimit, aAccounts: aNearLimit.map((row) => ({ sWcaId: row.sWcaId, sName: row.sName, nRecords: num(row.nRecords) })) },
  };
}
