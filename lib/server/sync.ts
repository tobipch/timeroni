import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "@/lib/server/db/schema";
import { decodeSolve, encodeSolve, isCompactSolve, packUuid, unpackUuid } from "@/lib/sync/compactSolve";
import { incomingWins, N_PROTOCOL_VERSION, N_PULL_MAX, validRecord, type RecordKind, type SyncRequest, type SyncResponse, type WireRecord } from "@/lib/sync/protocol";
import type { Solve } from "@/lib/db/schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

type Row = typeof schema.syncRecords.$inferSelect;

/**
 * A stored row as a wire record. Solves are stored compact (lib/sync/compactSolve.ts; rows from before
 * migration 0001 may still be full): version 2 clients get them as stored, version 1 clients full.
 */
function toWire(row: Pick<Row, "kind" | "id" | "updatedAt" | "deleted" | "data">, nVersion: number): WireRecord {
  // Ids are stored packed (uuid -> 22 characters, migration 0001); the wire always carries the uuid.
  const record: WireRecord = { kind: row.kind as RecordKind, id: unpackUuid(row.id), updatedAt: row.updatedAt, deleted: row.deleted, data: row.data };
  if (nVersion < 2 && record.kind === "solve" && isCompactSolve(record.data)) return { ...record, data: decodeSolve(record.data, record) };
  return record;
}

/** What goes into the data column: solves compact, sessions and settings unchanged. */
function storedData(record: WireRecord): object {
  return record.kind === "solve" ? encodeSolve(record.data as Solve) : (record.data as object);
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
  const nVersion = Math.min(request.v ?? 1, N_PROTOCOL_VERSION);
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
            aIncoming.map((r) => `${r.kind}:${packUuid(r.id)}`),
          ),
        ),
      );
    const mExisting = new Map(aExisting.map((row) => [`${row.kind}:${unpackUuid(row.id)}`, row]));
    const aWinners: WireRecord[] = [];
    for (const record of aIncoming) {
      const existing = mExisting.get(`${record.kind}:${record.id}`) ?? null;
      if (incomingWins(existing, record)) aWinners.push(withUpdatedAt(record, Math.max(record.updatedAt, existing?.updatedAt ?? 0)));
      else if (existing) rejected.push(toWire(existing, nVersion));
    }
    if (aWinners.length === 0) return;
    await tx
      .insert(schema.syncRecords)
      .values(aWinners.map((r) => ({ userId: sUserId, kind: r.kind, id: packUuid(r.id), data: storedData(r), updatedAt: r.updatedAt, deleted: r.deleted })))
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
  return { ...(nVersion >= 2 ? { v: nVersion } : {}), rejected, records: aRows.map((row) => toWire(row, nVersion)), nRev, bMore: aRows.length === N_PULL_MAX, nInvalid };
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
export async function takeRateLimit(db: Db, sUserId: string, nNow: number, nMax: number = N_RATE_MAX): Promise<boolean> {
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
  return (aRows[0]?.count ?? 1) <= nMax;
}
