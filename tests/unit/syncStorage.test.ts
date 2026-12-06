import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { describe, expect, it } from "vitest";
import * as schema from "@/lib/server/db/schema";
import { handleSync, upsertUser, type Db } from "@/lib/server/sync";
import { initOnlyFolder, sampleSolves } from "./support/syncSamples";

const N_SOLVES = 3000;
const N_HALF_GB = 0.5 * 1024 ** 3;

/** Bytes per stored solve: whole table incl. indexes (pages), and the row and data parts. */
async function measure(pg: PGlite): Promise<{ nTotal: number; nRow: number; nData: number }> {
  const res = await pg.query<{ total: number; row: number; data: number }>(
    "select pg_total_relation_size('sync_records')::float / count(*) as total, avg(pg_column_size(t.*))::float as row, avg(pg_column_size(data))::float as data from sync_records t",
  );
  const row = res.rows[0];
  if (!row) throw new Error("no measurement");
  return { nTotal: Math.round(row.total), nRow: Math.round(row.row), nData: Math.round(row.data) };
}

async function pushAll(db: Db): Promise<void> {
  const aSolves = sampleSolves(N_SOLVES);
  for (let i = 0; i < aSolves.length; i += 499) {
    await handleSync(db, "123456", { lastRev: 0, records: aSolves.slice(i, i + 499).map((s) => ({ kind: "solve", id: s.id, updatedAt: s.updatedAt, deleted: s.deleted, data: s })) });
  }
}

describe("sync storage size (user goal: at least factor 2 less per solve)", () => {
  it("compact storage needs at most half the bytes per solve of the old format", async () => {
    // Old format: the database before migration 0001, filled the way the old server did (full jsonb).
    const pgOld = new PGlite();
    const dbOld = drizzle(pgOld, { schema });
    await migrate(dbOld, { migrationsFolder: initOnlyFolder() });
    // Raw SQL: the users table of migration 0000 (upsertUser names later columns too).
    await pgOld.query("insert into users (id, name, created_at, updated_at) values ('123456', 'A', 0, 0)");
    for (const s of sampleSolves(N_SOLVES)) {
      await pgOld.query("insert into sync_records (user_id, kind, id, data, updated_at, deleted) values ('123456', 'solve', $1, $2::jsonb, $3, $4)", [s.id, JSON.stringify(s), s.updatedAt, s.deleted]);
    }
    const old = await measure(pgOld);

    const pgNew = new PGlite();
    const dbNew = drizzle(pgNew, { schema });
    await migrate(dbNew, { migrationsFolder: "drizzle" });
    await upsertUser(dbNew as unknown as Db, { id: "123456", wcaId: null, name: "A", avatarUrl: null }, 0);
    await pushAll(dbNew as unknown as Db);
    const compact = await measure(pgNew);

    console.log(
      `per solve: old ${old.nTotal} B (row ${old.nRow}, data ${old.nData}) -> compact ${compact.nTotal} B (row ${compact.nRow}, data ${compact.nData}); ` +
        `factor ${(old.nTotal / compact.nTotal).toFixed(2)}; 0.5 GB: ${Math.round(N_HALF_GB / old.nTotal)} -> ${Math.round(N_HALF_GB / compact.nTotal)} solves`,
    );
    expect(old.nTotal / compact.nTotal).toBeGreaterThanOrEqual(2);
  }, 120_000);
});
