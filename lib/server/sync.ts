import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "@/lib/server/db/schema";
import { incomingWins, N_PULL_MAX, validRecord, type RecordKind, type SyncRequest, type SyncResponse, type WireRecord } from "@/lib/sync/protocol";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

type Row = typeof schema.syncRecords.$inferSelect;

function toWire(row: Pick<Row, "kind" | "id" | "updatedAt" | "deleted" | "data">): WireRecord {
  return { kind: row.kind as RecordKind, id: row.id, updatedAt: row.updatedAt, deleted: row.deleted, data: row.data };
}

/** The winner keeps the newest updatedAt (a delete that wins against a newer edit becomes the newest version). */
function withUpdatedAt(record: WireRecord, nUpdatedAt: number): WireRecord {
  if (record.updatedAt === nUpdatedAt) return record;
  return { ...record, updatedAt: nUpdatedAt, data: { ...(record.data as object), updatedAt: nUpdatedAt } };
}

/**
 * One sync round for one user: validates and merges the pushed records in a transaction (with a
 * per-user lock, so revisions of a user grow in commit order), then returns everything after the
 * client's lastRev. Every query is restricted to the user. Idempotent: the same push twice changes
 * nothing the second time (equal updatedAt keeps the stored version).
 */
export async function handleSync(db: Db, sUserId: string, request: SyncRequest): Promise<SyncResponse> {
  let nInvalid = 0;
  const mIncoming = new Map<string, WireRecord>();
  for (const raw of request.records) {
    const record = validRecord(raw);
    if (!record) {
      nInvalid++;
      continue;
    }
    // Within one push the newest version of a record counts.
    const sKey = `${record.kind}:${record.id}`;
    const previous = mIncoming.get(sKey);
    if (!previous || incomingWins(previous, record)) mIncoming.set(sKey, record);
  }

  const rejected: WireRecord[] = [];
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${sUserId}))`);
    const aIncoming = [...mIncoming.values()];
    if (aIncoming.length === 0) return;
    const aExisting = await tx
      .select()
      .from(schema.syncRecords)
      .where(
        and(
          eq(schema.syncRecords.userId, sUserId),
          inArray(
            sql`(${schema.syncRecords.kind} || ':' || ${schema.syncRecords.id})`,
            aIncoming.map((r) => `${r.kind}:${r.id}`),
          ),
        ),
      );
    const mExisting = new Map(aExisting.map((row) => [`${row.kind}:${row.id}`, row]));
    const aWinners: WireRecord[] = [];
    for (const record of aIncoming) {
      const existing = mExisting.get(`${record.kind}:${record.id}`) ?? null;
      if (incomingWins(existing, record)) aWinners.push(withUpdatedAt(record, Math.max(record.updatedAt, existing?.updatedAt ?? 0)));
      else if (existing) rejected.push(toWire(existing));
    }
    if (aWinners.length === 0) return;
    await tx
      .insert(schema.syncRecords)
      .values(aWinners.map((r) => ({ userId: sUserId, kind: r.kind, id: r.id, data: r.data as object, updatedAt: r.updatedAt, deleted: r.deleted })))
      .onConflictDoUpdate({
        target: [schema.syncRecords.userId, schema.syncRecords.kind, schema.syncRecords.id],
        set: {
          data: sql`excluded.data`,
          updatedAt: sql`excluded.updated_at`,
          deleted: sql`excluded.deleted`,
          rev: sql`nextval('sync_rev')`,
        },
      });
  });

  const aRows = await db
    .select()
    .from(schema.syncRecords)
    .where(and(eq(schema.syncRecords.userId, sUserId), gt(schema.syncRecords.rev, request.lastRev)))
    .orderBy(asc(schema.syncRecords.rev))
    .limit(N_PULL_MAX);
  const nRev = aRows.length > 0 ? (aRows[aRows.length - 1] as Row).rev : request.lastRev;
  return { rejected, records: aRows.map(toWire), nRev, bMore: aRows.length === N_PULL_MAX, nInvalid };
}

/** Creates or updates the WCA account row at sign-in (only WCA ID, name and avatar URL). */
export async function upsertUser(db: Db, user: { id: string; wcaId: string | null; name: string; avatarUrl: string | null }, nNow: number): Promise<void> {
  await db
    .insert(schema.users)
    .values({ ...user, createdAt: nNow, updatedAt: nNow })
    .onConflictDoUpdate({ target: schema.users.id, set: { wcaId: user.wcaId, name: user.name, avatarUrl: user.avatarUrl, updatedAt: nNow } });
}

/** Makes sure the account row exists (it is created at sign-in; this covers a database reset since). */
export async function ensureUser(db: Db, user: { id: string; wcaId: string | null; name: string; avatarUrl: string | null }, nNow: number): Promise<void> {
  await db
    .insert(schema.users)
    .values({ ...user, createdAt: nNow, updatedAt: nNow })
    .onConflictDoNothing({ target: schema.users.id });
}

export const N_RATE_WINDOW_MS = 60_000;
export const N_RATE_MAX = 60;

/** Counts a request in the user's current one-minute window; false when the limit is exceeded. */
export async function takeRateLimit(db: Db, sUserId: string, nNow: number): Promise<boolean> {
  const nWindow = nNow - (nNow % N_RATE_WINDOW_MS);
  const aRows = await db
    .insert(schema.rateLimits)
    .values({ userId: sUserId, windowStart: nWindow, count: 1 })
    .onConflictDoUpdate({
      target: schema.rateLimits.userId,
      set: {
        count: sql`case when ${schema.rateLimits.windowStart} = ${nWindow} then ${schema.rateLimits.count} + 1 else 1 end`,
        windowStart: nWindow,
      },
    })
    .returning({ count: schema.rateLimits.count });
  return (aRows[0]?.count ?? 1) <= N_RATE_MAX;
}
