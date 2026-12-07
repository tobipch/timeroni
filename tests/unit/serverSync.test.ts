import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { describe, expect, it } from "vitest";
import type { Session, Solve } from "@/lib/db/schema";
import * as schema from "@/lib/server/db/schema";
import { ensureUser, handleSync, N_RATE_KEEP_MS, N_RATE_MAX, N_RATE_WINDOW_MS, pruneRateLimits, takeRateLimit, upsertUser, type Db } from "@/lib/server/sync";
import { N_PULL_MAX, type WireRecord } from "@/lib/sync/protocol";

async function serverDb(): Promise<Db> {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  await upsertUser(db, { id: "1", wcaId: "2020TEST01", name: "A", avatarUrl: null }, 0);
  await upsertUser(db, { id: "2", wcaId: null, name: "B", avatarUrl: null }, 0);
  return db as unknown as Db;
}

const S_SESSION = "11111111-1111-4111-8111-111111111111";

function solve(sId: string, patch: Partial<Solve> = {}): Solve {
  return { id: sId, sessionId: S_SESSION, timeMs: 1000, penalty: "none", scramble: "R", event: "333", createdAt: 1, updatedAt: 10, deleted: false, ...patch };
}
function wire(s: Solve): WireRecord {
  return { kind: "solve", id: s.id, updatedAt: s.updatedAt, deleted: s.deleted, data: s };
}
const session: Session = { id: S_SESSION, name: "S", event: "333", type: "standard", settings: { nHoldMs: 500, bInspection: false, bManualEntry: false }, sortOrder: 1, createdAt: 1, updatedAt: 5, deleted: false };
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("handleSync", () => {
  it("stores pushed records and returns them after lastRev; users never see each other's data", async () => {
    const db = await serverDb();
    const res = await handleSync(db, "1", { lastRev: 0, records: [wire(solve(A)), { kind: "session", id: S_SESSION, updatedAt: 5, deleted: false, data: session }] });
    expect(res.rejected).toEqual([]);
    expect(res.records.map((r) => r.id).sort()).toEqual([A, S_SESSION].sort());
    expect(res.nRev).toBeGreaterThan(0);
    const other = await handleSync(db, "2", { lastRev: 0, records: [] });
    expect(other.records).toEqual([]);
    const again = await handleSync(db, "1", { lastRev: res.nRev, records: [] });
    expect(again.records).toEqual([]);
    expect(again.nRev).toBe(res.nRev);
  });

  it("the same push twice adds nothing and changes no revision", async () => {
    const db = await serverDb();
    const first = await handleSync(db, "1", { lastRev: 0, records: [wire(solve(A))] });
    const second = await handleSync(db, "1", { lastRev: first.nRev, records: [wire(solve(A))] });
    expect(second.records).toEqual([]);
    expect(second.rejected.map((r) => r.id)).toEqual([A]);
    const all = await handleSync(db, "1", { lastRev: 0, records: [] });
    expect(all.records).toHaveLength(1);
  });

  it("last write wins by updatedAt; on a tie the server stays; a delete wins and becomes the newest", async () => {
    const db = await serverDb();
    await handleSync(db, "1", { lastRev: 0, records: [wire(solve(A, { updatedAt: 10 }))] });
    const older = await handleSync(db, "1", { lastRev: 0, records: [wire(solve(A, { updatedAt: 5, penalty: "dnf" }))] });
    expect(older.rejected[0]?.data).toMatchObject({ penalty: "none" });
    const tie = await handleSync(db, "1", { lastRev: 0, records: [wire(solve(A, { updatedAt: 10, penalty: "plus2" }))] });
    expect(tie.rejected[0]?.data).toMatchObject({ penalty: "none" });
    await handleSync(db, "1", { lastRev: 0, records: [wire(solve(A, { updatedAt: 20, penalty: "plus2" }))] });
    // A delete made earlier on another device still wins, with the newest updatedAt.
    const del = await handleSync(db, "1", { lastRev: 0, records: [wire(solve(A, { updatedAt: 15, deleted: true }))] });
    expect(del.rejected).toEqual([]);
    expect(del.records[0]).toMatchObject({ deleted: true, updatedAt: 20, data: { deleted: true, updatedAt: 20, penalty: "none" } });
    // An older restore loses, a newer one wins.
    expect((await handleSync(db, "1", { lastRev: 0, records: [wire(solve(A, { updatedAt: 19 }))] })).rejected).toHaveLength(1);
    expect((await handleSync(db, "1", { lastRev: 0, records: [wire(solve(A, { updatedAt: 30 }))] })).records[0]).toMatchObject({ deleted: false, updatedAt: 30 });
  });

  it("skips invalid records and keeps the newest of duplicates within one push", async () => {
    const db = await serverDb();
    const res = await handleSync(db, "1", {
      lastRev: 0,
      records: [
        wire(solve(A, { updatedAt: 3 })),
        wire(solve(A, { updatedAt: 7, penalty: "dnf" })),
        { kind: "solve", id: "x", updatedAt: 1, deleted: false, data: { id: "x" } },
        { ...wire(solve(A)), id: "mismatch" },
        { kind: "settings", id: "settings", updatedAt: 3, deleted: true, data: {} },
        { kind: "settings", id: "other", updatedAt: 3, deleted: false, data: {} },
        { kind: "settings", id: "settings", updatedAt: 3, deleted: false, data: null },
        { kind: "session", id: S_SESSION, updatedAt: 1, deleted: false, data: session },
      ],
    });
    expect(res.nInvalid).toBe(6);
    expect(res.records.map((r) => [r.id, r.updatedAt])).toEqual([[A, 7]]);
  });

  it("settings are stored clamped and synced like any record", async () => {
    const db = await serverDb();
    const res = await handleSync(db, "1", { lastRev: 0, records: [{ kind: "settings", id: "settings", updatedAt: 4, deleted: false, data: { nHoldMs: 5000, bInspection: true, activeSessionId: "x" } }] });
    expect(res.records[0]?.data).toMatchObject({ nHoldMs: 1000, bInspection: true });
    expect(res.records[0]?.data).not.toHaveProperty("activeSessionId");
  });

  it("pulls in pages of N_PULL_MAX", async () => {
    const db = await serverDb();
    const aSolves = Array.from({ length: N_PULL_MAX + 5 }, (_, i) => solve(`aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, "0")}`));
    await handleSync(db, "1", { lastRev: 0, records: aSolves.slice(0, 500).map(wire) });
    await handleSync(db, "1", { lastRev: 0, records: aSolves.slice(500, 1000).map(wire) });
    await handleSync(db, "1", { lastRev: 0, records: aSolves.slice(1000).map(wire) });
    const page1 = await handleSync(db, "1", { lastRev: 0, records: [] });
    expect(page1.records).toHaveLength(N_PULL_MAX);
    expect(page1.bMore).toBe(true);
    const page2 = await handleSync(db, "1", { lastRev: page1.nRev, records: [] });
    expect(page2.records).toHaveLength(5);
    expect(page2.bMore).toBe(false);
  });
});

describe("record limit", () => {
  it("takes no new records beyond the limit but still takes changes to stored ones", async () => {
    const db = await serverDb();
    const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const first = await handleSync(db, "1", { lastRev: 0, records: [wire(solve(A)), wire(solve(B)), wire(solve(C))] }, 2);
    expect(first.aOverLimit).toEqual([`solve:${C}`]);
    expect(first.records.map((r) => r.id).sort()).toEqual([A, B]);
    const change = await handleSync(db, "1", { lastRev: first.nRev, records: [wire(solve(A, { updatedAt: 20, penalty: "dnf" })), wire(solve(C))] }, 2);
    expect(change.aOverLimit).toEqual([`solve:${C}`]);
    expect(change.records.map((r) => r.id)).toEqual([A]);
    // Other accounts have their own limit; below it nothing is reported.
    const other = await handleSync(db, "2", { lastRev: 0, records: [wire(solve(C))] }, 2);
    expect(other.aOverLimit).toBeUndefined();
  });
});

describe("takeRateLimit, pruneRateLimits and upsertUser", () => {
  it("counts in longer windows too and deletes rows older than two hours", async () => {
    const db = await serverDb();
    const nHour = 3_600_000;
    expect(await takeRateLimit(db, "new:x", 0, 2, nHour)).toBe(true);
    expect(await takeRateLimit(db, "new:x", 30 * 60_000, 2, nHour)).toBe(true);
    expect(await takeRateLimit(db, "new:x", 59 * 60_000, 2, nHour)).toBe(false);
    expect(await takeRateLimit(db, "new:x", nHour, 2, nHour)).toBe(true);
    await takeRateLimit(db, "old", 0);
    await pruneRateLimits(db, nHour + N_RATE_KEEP_MS);
    expect((await db.select().from(schema.rateLimits)).map((r) => r.userId)).toEqual(["new:x"]);
  });

  it("allows N_RATE_MAX requests per minute and user", async () => {
    const db = await serverDb();
    for (let i = 0; i < N_RATE_MAX; i++) expect(await takeRateLimit(db, "1", 1000)).toBe(true);
    expect(await takeRateLimit(db, "1", 2000)).toBe(false);
    expect(await takeRateLimit(db, "2", 2000)).toBe(true);
    expect(await takeRateLimit(db, "1", 1000 + N_RATE_WINDOW_MS)).toBe(true);
  });
  it("ensureUser adds a missing account row and leaves an existing one alone", async () => {
    const db = await serverDb();
    await ensureUser(db, { id: "3", wcaId: null, name: "C", avatarUrl: null }, 7);
    await ensureUser(db, { id: "1", wcaId: null, name: "changed", avatarUrl: null }, 7);
    const aRows = await db.select().from(schema.users);
    expect(aRows.find((u) => u.id === "3")?.name).toBe("C");
    expect(aRows.find((u) => u.id === "1")?.name).toBe("A");
  });
  it("updates name, WCA ID and avatar on the next sign-in", async () => {
    const db = await serverDb();
    await upsertUser(db, { id: "1", wcaId: "2021NEWW01", name: "A2", avatarUrl: "https://x/a.jpg" }, 50);
    const aRows = await db.select().from(schema.users);
    expect(aRows.find((u) => u.id === "1")).toEqual({ id: "1", wcaId: "2021NEWW01", name: "A2", avatarUrl: "https://x/a.jpg", createdAt: 0, updatedAt: 50, lastSyncAt: null });
  });
});
