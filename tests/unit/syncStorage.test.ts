import type { Pool } from "mysql2/promise";
import { describe, expect, it } from "vitest";
import { handleSync, upsertUser, type Db } from "@/lib/server/sync";
import { sampleSolves } from "./support/syncSamples";
import { testDb } from "./testDb";

// Enough rows that InnoDB's page and extent allocation no longer dominates the size of the table.
const N_SOLVES = 20_000;
const N_GB = 1024 ** 3;

/** Bytes per stored solve: the whole table incl. indexes (InnoDB pages, rebuilt and with fresh statistics). */
async function measure(pool: Pool): Promise<number> {
  await pool.query("optimize table sync_records");
  await pool.query("analyze table sync_records");
  // Divided by the exact row count: information_schema's table_rows is only an estimate.
  const [aRows] = await pool.query(
    "select (t.data_length + t.index_length) / (select count(*) from sync_records) as n from information_schema.tables t where t.table_schema = database() and t.table_name = 'sync_records'",
  );
  return Math.round(Number((aRows as { n: unknown }[])[0]?.n));
}

async function pushAll(db: Db): Promise<void> {
  const aSolves = sampleSolves(N_SOLVES);
  for (let i = 0; i < aSolves.length; i += 499) {
    await handleSync(db, "123456", { lastRev: 0, records: aSolves.slice(i, i + 499).map((s) => ({ kind: "solve", id: s.id, updatedAt: s.updatedAt, deleted: s.deleted, data: s })) });
  }
}

/** Half of what a solve needed in the first (full object) format on Neon Postgres: 688 B (docs/sync.md). */
const N_MAX_BYTES_PER_SOLVE = 344;

describe("sync storage size (user goal: at least factor 2 less per solve)", () => {
  it("a compact solve needs at most half the bytes of the first full format", async () => {
    // Full format: every solve as its whole object, the uuid as id (how the first server stored them).
    const old = await testDb();
    await upsertUser(old.db, { id: "123456", wcaId: null, name: "A", avatarUrl: null }, 0);
    const aSolves = sampleSolves(N_SOLVES);
    for (let i = 0; i < aSolves.length; i += 500) {
      const aChunk = aSolves.slice(i, i + 500);
      await old.pool.query(
        `insert into sync_records (user_id, kind, id, data, updated_at, deleted) values ${aChunk.map(() => "('123456', 'solve', ?, ?, ?, ?)").join(", ")}`,
        aChunk.flatMap((s) => [s.id, JSON.stringify(s), s.updatedAt, s.deleted]),
      );
    }
    const nOld = await measure(old.pool);

    const compact = await testDb();
    await upsertUser(compact.db, { id: "123456", wcaId: null, name: "A", avatarUrl: null }, 0);
    await pushAll(compact.db);
    const nCompact = await measure(compact.pool);

    console.log(`per solve (MariaDB): full ${nOld} B -> compact ${nCompact} B; factor ${(nOld / nCompact).toFixed(2)}; 1 GB: ${Math.round(N_GB / nOld)} -> ${Math.round(N_GB / nCompact)} solves`);
    // Against the original 688 B: the full format's size on MariaDB varies between builds (581-707 B seen).
    expect(nCompact).toBeLessThanOrEqual(N_MAX_BYTES_PER_SOLVE);
  }, 120_000);
});
