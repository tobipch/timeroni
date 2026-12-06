import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { describe, expect, it } from "vitest";
import type { Session, Solve } from "@/lib/db/schema";
import * as schema from "@/lib/server/db/schema";
import { handleSync, type Db } from "@/lib/server/sync";
import { A_SCRAMBLE_TOKENS, decodeSolve, encodeSolve, isCompactSolve, S_TOKEN_CHARS, unpackUuid } from "@/lib/sync/compactSolve";
import { expandRecord, type WireRecord } from "@/lib/sync/protocol";
import { initOnlyFolder, sampleSolves } from "./support/syncSamples";

const S_SESSION = "11111111-1111-4111-8111-111111111111";
const session: Session = { id: S_SESSION, name: "S", event: "333bf", type: "multiphase", nPhases: 2, settings: { nHoldMs: 500, bInspection: false, bManualEntry: false }, sortOrder: 1, createdAt: 1, updatedAt: 5, deleted: false };

/** Edge cases on top of the realistic sample: plain scrambles, phases not ending at the time, odd text. */
function legacySolves(): Solve[] {
  const aEdge: Solve[] = [
    { id: "22222222-2222-4222-8222-222222222222", sessionId: S_SESSION, timeMs: 1234, penalty: "plus2", scramble: "R  U", event: "333", comment: 'quote " backslash \\ line\nbreak, emoji \u{1F600}', createdAt: 5, updatedAt: 99, deleted: false },
    { id: "33333333-3333-4333-8333-333333333333", sessionId: S_SESSION, timeMs: 5000, penalty: "dnf", scramble: "(1,0) / (-3,0) /", event: "sq1", phasesMs: [2000, 4000], roundId: "44444444-4444-4444-8444-444444444444", createdAt: 7, updatedAt: 7, deleted: false },
    { id: "55555555-5555-4555-8555-555555555555", sessionId: S_SESSION, timeMs: 0, penalty: "dnf", scramble: "", event: "333bf", phasesMs: [0], createdAt: 9, updatedAt: 3, deleted: true },
    { id: "66666666-6666-4666-8666-666666666666", sessionId: S_SESSION, timeMs: 61000, penalty: "none", scramble: "R++ D--\nU'", event: "minx", createdAt: 10, updatedAt: 10, deleted: false },
  ];
  return [...aEdge, ...sampleSolves(300, 11)];
}

async function legacyDb(aSolves: Solve[]): Promise<{ db: Db; pg: PGlite }> {
  const pg = new PGlite();
  const db = drizzle(pg, { schema });
  await migrate(db, { migrationsFolder: initOnlyFolder() });
  // Raw SQL: the users table of migration 0000 (upsertUser names later columns too).
  await pg.query("insert into users (id, name, created_at, updated_at) values ('1', 'A', 0, 0)");
  // Rows exactly as the old server wrote them: full objects in jsonb, uuids as ids.
  const aRows: [string, string, string, number, boolean][] = [
    ["session", session.id, JSON.stringify(session), session.updatedAt, session.deleted],
    ["settings", "settings", JSON.stringify({ nHoldMs: 300 }), 50, false],
    ...aSolves.map((s): [string, string, string, number, boolean] => ["solve", s.id, JSON.stringify(s), s.updatedAt, s.deleted]),
  ];
  for (const [sKind, sId, sData, nUpdated, bDeleted] of aRows) {
    await pg.query(`insert into sync_records (user_id, kind, id, data, updated_at, deleted) values ('1', $1, $2, $3::jsonb, $4, $5)`, [sKind, sId, sData, nUpdated, bDeleted]);
  }
  return { db: db as unknown as Db, pg };
}

const byId = (a: WireRecord[]) => [...a].sort((x, y) => (x.id < y.id ? -1 : 1));

describe("migration 0001 (compact sync storage)", () => {
  it("embeds exactly the token table of lib/sync/compactSolve.ts", () => {
    const sSql = readFileSync("drizzle/0001_compact_sync.sql", "utf8");
    const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
    expect(sSql).toContain(`ARRAY[${A_SCRAMBLE_TOKENS.map(q).join(",")}]`);
    expect(sSql).toContain(`s_chars text := ${q(S_TOKEN_CHARS.slice(0, A_SCRAMBLE_TOKENS.length))};`);
  });

  it("rewrites old rows losslessly: same records, same revisions, solves compact as the TS encoder writes them", async () => {
    const aSolves = legacySolves();
    const { db, pg } = await legacyDb(aSolves);
    const before = await handleSync(db, "1", { lastRev: 0, records: [] });

    await migrate(drizzle(pg, { schema }), { migrationsFolder: "drizzle" });

    // Old clients (no version): full records, identical to before, same revisions and cursor.
    const after = await handleSync(db, "1", { lastRev: 0, records: [] });
    expect(after.nRev).toBe(before.nRev);
    expect(byId(after.records)).toEqual(byId(before.records));
    // Stored compact, exactly as the server writes new solves.
    const stored = await pg.query<{ id: string; data: unknown; updated_at: number }>(`select id, data, updated_at from sync_records where kind = 'solve'`);
    const mOriginal = new Map(aSolves.map((s) => [s.id, s]));
    for (const row of stored.rows) {
      expect(row.id).toHaveLength(22);
      expect(isCompactSolve(row.data)).toBe(true);
      const original = mOriginal.get(unpackUuid(row.id));
      expect(original).toBeDefined();
      expect(decodeSolve(row.data as never, { id: unpackUuid(row.id), updatedAt: Number(row.updated_at), deleted: original?.deleted ?? false })).toEqual(original);
      expect(row.data).toEqual(JSON.parse(JSON.stringify(encodeSolve(original as Solve))));
    }
    // New clients (version 2) read the same data in compact form.
    const compact = await handleSync(db, "1", { v: 2, lastRev: 0, records: [] });
    expect(compact.v).toBe(2);
    expect(byId(compact.records.map(expandRecord))).toEqual(byId(before.records));
  }, 60_000);

  it("after the migration both client versions keep syncing (push, tombstone, merge rule)", async () => {
    const { db, pg } = await legacyDb(legacySolves().slice(0, 5));
    await migrate(drizzle(pg, { schema }), { migrationsFolder: "drizzle" });
    const [first] = legacySolves();
    if (!first) throw new Error("no solve");
    // An older device deletes a solve; a newer device's older edit loses against the tombstone.
    const tomb = { ...first, deleted: true, updatedAt: 200 };
    await handleSync(db, "1", { lastRev: 0, records: [{ kind: "solve", id: tomb.id, updatedAt: 200, deleted: true, data: tomb }] });
    const edit = { ...first, comment: "later", updatedAt: 300 };
    const res = await handleSync(db, "1", { v: 2, lastRev: 0, records: [{ kind: "solve", id: edit.id, updatedAt: 300, deleted: false, data: edit }] });
    expect(res.rejected.map(expandRecord)).toEqual([]);
    const pulled = res.records.map(expandRecord).find((r) => r.id === first.id);
    // Last write wins for a restore that is newer than the delete (unchanged merge rule).
    expect(pulled?.data).toEqual(edit);
    const old = await handleSync(db, "1", { lastRev: 0, records: [] });
    expect(old.records.find((r) => r.id === first.id)?.data).toEqual(edit);
  }, 60_000);
});
