import { testDb } from "./testDb";
import { describe, expect, it } from "vitest";
import { adminStatsSchema, countTicks, formatBytes, N_RELEASE_MS } from "@/lib/admin/stats";
import { adminStats, adminWcaIds, isAdmin, N_LAST_SYNC_STEP_MS, touchLastSync } from "@/lib/server/admin";
import * as schema from "@/lib/server/db/schema";
import { handleSync, upsertUser, type Db } from "@/lib/server/sync";

const N_DAY = 86_400_000;
const N_NOW = N_RELEASE_MS + 30 * N_DAY + N_DAY / 2;

async function serverDb(): Promise<Db> {
  const { db } = await testDb();
  return db as unknown as Db;
}

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const S_SESSION = "11111111-1111-4111-8111-111111111111";

describe("admin access", () => {
  it("reads WCA IDs from the variable (commas or spaces, any case); others are refused", () => {
    expect(adminWcaIds(" 2016abcd01, 2019WXYZ02 ;junk")).toEqual(["2016ABCD01", "2019WXYZ02"]);
    expect(adminWcaIds(undefined)).toEqual([]);
    expect(isAdmin("2016abcd01", ["2016ABCD01"])).toBe(true);
    expect(isAdmin("2016ABCD02", ["2016ABCD01"])).toBe(false);
    expect(isAdmin(null, ["2016ABCD01"])).toBe(false);
  });

  it("axis values are whole numbers from 0 to at least the maximum", () => {
    expect(countTicks(0)).toEqual([0, 1]);
    expect(countTicks(3)).toEqual([0, 1, 2, 3]);
    expect(countTicks(16)).toEqual([0, 5, 10, 15, 20]);
    expect(countTicks(55_000)).toEqual([0, 20_000, 40_000, 60_000]);
  });

  it("formats sizes in decimal units", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(34_000)).toBe("34 kB");
    expect(formatBytes(1_234_567)).toBe("1.2 MB");
    expect(formatBytes(1e9)).toBe("1.00 GB");
    expect(formatBytes(100e9)).toBe("100 GB");
  });
});

describe("admin stats", () => {
  it("counts accounts, activity, synced data, storage and active room players", async () => {
    const db = await serverDb();
    await upsertUser(db, { id: "1", wcaId: "2020TEST01", name: "A", avatarUrl: null }, N_NOW - 2 * N_DAY);
    await upsertUser(db, { id: "2", wcaId: null, name: "B", avatarUrl: null }, N_NOW - 20 * N_DAY);
    await upsertUser(db, { id: "3", wcaId: null, name: "C", avatarUrl: null }, N_NOW - 60 * N_DAY);
    await touchLastSync(db, "1", N_NOW - 1000);
    await touchLastSync(db, "2", N_NOW - 10 * N_DAY);
    const solve = (n: number, nUpdatedAt: number, bDeleted = false, nCreatedAt = nUpdatedAt) => ({
      kind: "solve" as const,
      id: uuid(n),
      updatedAt: nUpdatedAt,
      deleted: bDeleted,
      data: { id: uuid(n), sessionId: S_SESSION, timeMs: 1000 + n, penalty: "none", scramble: "R U", event: "333", createdAt: nCreatedAt, updatedAt: nUpdatedAt, deleted: bDeleted },
    });
    const session = { kind: "session" as const, id: S_SESSION, updatedAt: 5, deleted: false, data: { id: S_SESSION, name: "S", event: "333", type: "standard", settings: { nHoldMs: 500, bInspection: false, bManualEntry: false }, sortOrder: 1, createdAt: 1, updatedAt: 5, deleted: false } };
    await handleSync(db, "1", { lastRev: 0, records: [session, solve(1, N_NOW - 1000), solve(2, N_NOW - 30 * N_DAY), solve(3, N_NOW - N_DAY, true)] });
    // Edited just now but done 3 days ago; imported just now but done before the release.
    await handleSync(db, "1", { lastRev: 0, records: [solve(4, N_NOW - 1000, false, N_NOW - 3 * N_DAY), solve(5, N_NOW - 1000, false, N_RELEASE_MS - 1)] });
    // A row in the old full-object format (day 10).
    const nLegacy = N_RELEASE_MS + 10 * N_DAY;
    await db.insert(schema.syncRecords).values({ userId: "1", kind: "solve", id: "legacy", updatedAt: N_NOW, deleted: false, data: { timeMs: 1, createdAt: nLegacy } });
    await db.insert(schema.mpRooms).values({ code: "ABCD", round: 1, version: 1, createdAt: N_NOW, updatedAt: N_NOW });
    await db.insert(schema.mpMembers).values([
      { room: "ABCD", pid: "p1", name: "P1", tokenHash: "x", since: 1, active: true, lastSeen: N_NOW, joinedAt: N_NOW },
      { room: "ABCD", pid: "p2", name: "P2", tokenHash: "x", since: 1, active: false, lastSeen: N_NOW, joinedAt: N_NOW },
    ]);

    const stats = adminStatsSchema.parse(await adminStats(db, N_NOW));
    expect(stats.accounts).toEqual({ nTotal: 3, nWithData: 1, nNew1: 0, nNew7: 1, nNew30: 2, nActive1: 1, nActive7: 1, nActive30: 2 });
    expect(stats.data).toEqual({ nSolves: 5, nDeletedSolves: 1, nSessions: 1, nSolves1: 1, nSolves7: 2, nSolves30: 4 });
    // Day 0 is the release, day 30 today; account C signed up earlier (test data) and counts from day 0.
    const { trend } = stats;
    expect(trend.nStart).toBe(N_RELEASE_MS);
    expect(trend.nSolvesBefore).toBe(1);
    expect(trend.aAccounts).toHaveLength(31);
    expect([0, 9, 10, 27, 28, 30].map((n) => trend.aAccounts[n])).toEqual([1, 1, 2, 2, 3, 3]);
    expect([0, 9, 10, 26, 27, 29, 30].map((n) => trend.aSolves[n])).toEqual([1, 1, 2, 2, 3, 3, 4]);
    expect(stats.storage.nDatabaseBytes).toBeGreaterThan(stats.storage.nSyncBytes);
    expect(stats.storage.nSyncBytes).toBeGreaterThan(0);
    expect(stats.rooms).toEqual({ nPrestigeRooms: 1, nPrestigePlayers: 1, nBattleRooms: 0, nBattlePlayers: 0 });    expect(stats.limit).toEqual({ nRecordLimit: 500_000, aAccounts: [] });
    // With a limit of 7 records, account 1 (7 records) is listed by WCA ID and name.
    expect((await adminStats(db, N_NOW, 7)).limit).toEqual({ nRecordLimit: 7, aAccounts: [{ sWcaId: "2020TEST01", sName: "A", nRecords: 7 }] });
    expect((await adminStats(db, N_NOW, 8)).limit.aAccounts).toHaveLength(0);
  });

  it("last sync is written at most every 10 minutes", async () => {
    const db = await serverDb();
    await upsertUser(db, { id: "1", wcaId: null, name: "A", avatarUrl: null }, 0);
    await touchLastSync(db, "1", N_NOW);
    await touchLastSync(db, "1", N_NOW + N_LAST_SYNC_STEP_MS - 1);
    expect((await db.select().from(schema.users))[0]?.lastSyncAt).toBe(N_NOW);
    await touchLastSync(db, "1", N_NOW + N_LAST_SYNC_STEP_MS + 1);
    expect((await db.select().from(schema.users))[0]?.lastSyncAt).toBe(N_NOW + N_LAST_SYNC_STEP_MS + 1);
  });
});
