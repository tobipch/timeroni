import { describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import type { Session, Solve } from "@/lib/db/schema";
import * as schema from "@/lib/server/db/schema";
import { ensureUser, handleSync, upsertUser, type Db } from "@/lib/server/sync";
import { packUuid } from "@/lib/sync/compactSolve";
import { expandRecord, type WireRecord } from "@/lib/sync/protocol";
import { sampleSolves } from "./support/syncSamples";
import { testDb } from "./testDb";

const S_SESSION = "11111111-1111-4111-8111-111111111111";
const session: Session = { id: S_SESSION, name: "S", event: "333bf", type: "multiphase", nPhases: 2, settings: { nHoldMs: 500, bInspection: false, bManualEntry: false }, sortOrder: 1, createdAt: 1, updatedAt: 5, deleted: false };

/** Edge cases on top of the realistic sample: plain scrambles, phases, odd text. */
function legacySolves(): Solve[] {
  const aEdge: Solve[] = [
    { id: "22222222-2222-4222-8222-222222222222", sessionId: S_SESSION, timeMs: 1234, penalty: "plus2", scramble: "R  U", event: "333", comment: 'quote " backslash \\ line\nbreak, emoji \u{1F600}', createdAt: 5, updatedAt: 99, deleted: false },
    { id: "33333333-3333-4333-8333-333333333333", sessionId: S_SESSION, timeMs: 5000, penalty: "dnf", scramble: "(1,0) / (-3,0) /", event: "sq1", phasesMs: [2000, 4000], roundId: "44444444-4444-4444-8444-444444444444", createdAt: 7, updatedAt: 7, deleted: false },
    { id: "55555555-5555-4555-8555-555555555555", sessionId: S_SESSION, timeMs: 0, penalty: "dnf", scramble: "", event: "333bf", phasesMs: [0], createdAt: 9, updatedAt: 3, deleted: true },
  ];
  return [...aEdge, ...sampleSolves(100, 11)];
}

/**
 * Rows with full objects as data (the format before compact solves; ids packed as the Neon migration 0001 left
 * them). The move from Neon copies rows unchanged, so any such row that is left must stay readable.
 */
async function legacyDb(aSolves: Solve[]): Promise<{ db: Db; pool: Pool }> {
  const { db, pool } = await testDb();
  await upsertUser(db, { id: "1", wcaId: null, name: "A", avatarUrl: null }, 0);
  const aRows: [string, string, string, number, boolean][] = [
    ["session", packUuid(session.id), JSON.stringify(session), session.updatedAt, session.deleted],
    ["settings", "settings", JSON.stringify({ nHoldMs: 300 }), 50, false],
    ...aSolves.map((s): [string, string, string, number, boolean] => ["solve", packUuid(s.id), JSON.stringify(s), s.updatedAt, s.deleted]),
  ];
  for (const [sKind, sId, sData, nUpdated, bDeleted] of aRows) {
    await pool.query("insert into sync_records (user_id, kind, id, data, updated_at, deleted) values ('1', ?, ?, ?, ?, ?)", [sKind, sId, sData, nUpdated, bDeleted]);
  }
  return { db, pool };
}

const byId = (a: WireRecord[]) => [...a].sort((x, y) => (x.id < y.id ? -1 : 1));

describe("legacy sync rows", () => {
  it("are read by both client versions as the original records", async () => {
    const aSolves = legacySolves();
    const { db } = await legacyDb(aSolves);
    const old = await handleSync(db, "1", { lastRev: 0, records: [] });
    const aExpected: WireRecord[] = [
      { kind: "session", id: session.id, updatedAt: 5, deleted: false, data: session },
      { kind: "settings", id: "settings", updatedAt: 50, deleted: false, data: { nHoldMs: 300 } },
      ...aSolves.map((s): WireRecord => ({ kind: "solve", id: s.id, updatedAt: s.updatedAt, deleted: s.deleted, data: s })),
    ];
    expect(byId(old.records)).toEqual(byId(aExpected));
    const compact = await handleSync(db, "1", { v: 2, lastRev: 0, records: [] });
    expect(byId(compact.records.map(expandRecord))).toEqual(byId(aExpected));
  });

  it("keep syncing with both client versions (push, tombstone, merge rule)", async () => {
    const { db } = await legacyDb(legacySolves().slice(0, 5));
    const [first] = legacySolves();
    if (!first) throw new Error("no solve");
    // An older device deletes a solve; a newer device's newer edit restores it.
    const tomb = { ...first, deleted: true, updatedAt: 200 };
    await handleSync(db, "1", { lastRev: 0, records: [{ kind: "solve", id: tomb.id, updatedAt: 200, deleted: true, data: tomb }] });
    const edit = { ...first, comment: "later", updatedAt: 300 };
    const res = await handleSync(db, "1", { v: 2, lastRev: 0, records: [{ kind: "solve", id: edit.id, updatedAt: 300, deleted: false, data: edit }] });
    expect(res.rejected.map(expandRecord)).toEqual([]);
    expect(res.records.map(expandRecord).find((r) => r.id === first.id)?.data).toEqual(edit);
    const old = await handleSync(db, "1", { lastRev: 0, records: [] });
    expect(old.records.find((r) => r.id === first.id)?.data).toEqual(edit);
  });
});

describe("MariaDB specifics", () => {
  it("keeps ids that differ only in upper / lower case apart (utf8mb4_bin)", async () => {
    const { db } = await testDb();
    await upsertUser(db, { id: "1", wcaId: null, name: "A", avatarUrl: null }, 0);
    const row = { userId: "1", kind: "solve", updatedAt: 1, deleted: false, data: {} };
    await db.insert(schema.syncRecords).values([
      { ...row, id: "aAaAaAaAaAaAaAaAaAaAaA" },
      { ...row, id: "AaAaAaAaAaAaAaAaAaAaAa" },
    ]);
    expect(await db.select().from(schema.syncRecords)).toHaveLength(2);
  });

  it("refuses values that do not fit instead of cutting them (strict mode on every connection)", async () => {
    const { db } = await testDb();
    await expect(ensureUser(db, { id: "9".repeat(65), wcaId: null, name: "A", avatarUrl: null }, 0)).rejects.toThrow();
    expect(await db.select().from(schema.users)).toHaveLength(0);
  });

  it("matches pushed records against stored ones by kind and packed id (no || operator)", async () => {
    const { db } = await testDb();
    await upsertUser(db, { id: "1", wcaId: null, name: "A", avatarUrl: null }, 0);
    const [solve] = sampleSolves(1);
    if (!solve) throw new Error("no solve");
    const record = (n: number): WireRecord => ({ kind: "solve", id: solve.id, updatedAt: n, deleted: false, data: { ...solve, updatedAt: n } });
    await handleSync(db, "1", { lastRev: 0, records: [record(20)] });
    // An older version is rejected: only possible when the stored row was found.
    const res = await handleSync(db, "1", { lastRev: 0, records: [record(10)] });
    expect(res.rejected.map((r) => r.updatedAt)).toEqual([20]);
    expect((await db.select().from(schema.syncRecords))[0]?.id).toBe(packUuid(solve.id));
  });
});
