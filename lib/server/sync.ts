import { and, asc, eq, gt, inArray, or, sql } from "drizzle-orm";
import type { MySql2Database } from "drizzle-orm/mysql2";
import * as schema from "@/lib/server/db/schema";
import { nextRev } from "@/lib/server/db/schema";
import { decodeSolve, encodeSolve, isCompactSolve, packUuid, unpackUuid } from "@/lib/sync/compactSolve";
import { incomingWins, N_PROTOCOL_VERSION, N_PULL_MAX, N_SYNC_RECORD_LIMIT, validRecord, type RecordKind, type SyncRequest, type SyncResponse, type WireRecord } from "@/lib/sync/protocol";
import type { Solve } from "@/lib/db/schema";

export type Db = MySql2Database<typeof schema>;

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

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The new records that do not fit under the account's record limit (counted only when something is new). */
async function overLimit(tx: Tx, sUserId: string, aNew: readonly WireRecord[], nLimit: number): Promise<Set<WireRecord>> {
  if (aNew.length === 0) return new Set();
  const [stored] = await tx.select({ n: sql<number>`count(*)` }).from(schema.syncRecords).where(eq(schema.syncRecords.userId, sUserId));
  return new Set(aNew.slice(Math.max(0, nLimit - Number(stored?.n ?? 0))));
}

/**
 * One sync round for one user: validates and merges the pushed records in a transaction (with a
 * per-user lock, so revisions of a user grow in commit order), then returns everything after the
 * client's lastRev. Every query is restricted to the user. Idempotent: the same push twice changes
 * nothing the second time (equal updatedAt keeps the stored version). New records beyond nLimit stored
 * records are not taken and come back in aOverLimit.
 */
export async function handleSync(db: Db, sUserId: string, request: SyncRequest, nLimit: number = N_SYNC_RECORD_LIMIT): Promise<SyncResponse> {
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
  const aOverLimit: string[] = [];
  await db.transaction(async (tx) => {
    // The account row is the per-user lock (it exists: the route calls ensureUser first).
    await tx.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, sUserId)).for("update");
    const aIncoming = [...mIncoming.values()];
    if (aIncoming.length === 0) return;
    const aExisting = await tx
      .select()
      .from(schema.syncRecords)
      .where(
        and(
          eq(schema.syncRecords.userId, sUserId),
          // Per kind with plain columns, so the primary key is used (an expression would read every record of the user).
          or(...[...Map.groupBy(aIncoming, (r) => r.kind)].map(([sKind, aOfKind]) => and(eq(schema.syncRecords.kind, sKind), inArray(schema.syncRecords.id, aOfKind.map((r) => packUuid(r.id)))))),
        ),
      );
    const mExisting = new Map(aExisting.map((row) => [`${row.kind}:${unpackUuid(row.id)}`, row]));
    const aWinners: WireRecord[] = [];
    for (const record of aIncoming) {
      const existing = mExisting.get(`${record.kind}:${record.id}`) ?? null;
      if (incomingWins(existing, record)) aWinners.push(withUpdatedAt(record, Math.max(record.updatedAt, existing?.updatedAt ?? 0)));
      else if (existing) rejected.push(toWire(existing, nVersion));
    }
    const setDropped = await overLimit(tx, sUserId, aWinners.filter((r) => !mExisting.has(`${r.kind}:${r.id}`)), nLimit);
    for (const record of setDropped) aOverLimit.push(`${record.kind}:${record.id}`);
    const aStore = aWinners.filter((r) => !setDropped.has(r));
    if (aStore.length === 0) return;
    await tx
      .insert(schema.syncRecords)
      .values(aStore.map((r) => ({ userId: sUserId, kind: r.kind, id: packUuid(r.id), data: storedData(r), updatedAt: r.updatedAt, deleted: r.deleted })))
      .onDuplicateKeyUpdate({
        set: {
          data: sql.raw("values(`data`)"),
          updatedAt: sql.raw("values(`updated_at`)"),
          deleted: sql.raw("values(`deleted`)"),
          rev: nextRev,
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
  return { ...(nVersion >= 2 ? { v: nVersion } : {}), rejected, records: aRows.map((row) => toWire(row, nVersion)), nRev, bMore: aRows.length === N_PULL_MAX, nInvalid, ...(aOverLimit.length > 0 ? { aOverLimit } : {}) };
}

/** Creates or updates the WCA account row at sign-in (only WCA ID, name and avatar URL). */
export async function upsertUser(db: Db, user: { id: string; wcaId: string | null; name: string; avatarUrl: string | null }, nNow: number): Promise<void> {
  await db
    .insert(schema.users)
    .values({ ...user, createdAt: nNow, updatedAt: nNow })
    .onDuplicateKeyUpdate({ set: { wcaId: user.wcaId, name: user.name, avatarUrl: user.avatarUrl, updatedAt: nNow } });
}

/** Makes sure the account row exists (it is created at sign-in; this covers a database reset since). */
export async function ensureUser(db: Db, user: { id: string; wcaId: string | null; name: string; avatarUrl: string | null }, nNow: number): Promise<void> {
  // A no-op update instead of INSERT IGNORE, which would turn errors (a too long value) into warnings.
  await db
    .insert(schema.users)
    .values({ ...user, createdAt: nNow, updatedAt: nNow })
    .onDuplicateKeyUpdate({ set: { id: sql`${schema.users.id}` } });
}

export const N_RATE_WINDOW_MS = 60_000;
export const N_RATE_MAX = 60;

/**
 * Counts a request in the key's current window (default one minute); false when the limit is exceeded.
 * Keys: a user id (sync), `mp:` / `cb:` + player id, `ip...:` + hashed IP (lib/server/clientIp.ts).
 */
export async function takeRateLimit(db: Db, sKey: string, nNow: number, nMax: number = N_RATE_MAX, nWindowMs: number = N_RATE_WINDOW_MS): Promise<boolean> {
  const nWindow = nNow - (nNow % nWindowMs);
  // count is assigned before window_start (column order in the schema), so it compares against the stored window.
  await db
    .insert(schema.rateLimits)
    .values({ userId: sKey, windowStart: nWindow, count: 1 })
    .onDuplicateKeyUpdate({
      set: {
        count: sql`case when ${schema.rateLimits.windowStart} = ${nWindow} then ${schema.rateLimits.count} + 1 else 1 end`,
        windowStart: nWindow,
      },
    });
  const [row] = await db.select({ count: schema.rateLimits.count }).from(schema.rateLimits).where(eq(schema.rateLimits.userId, sKey));
  return (row?.count ?? 1) <= nMax;
}

/** Rate limit rows older than this are deleted (longest window: one hour, except the daily ones). */
export const N_RATE_KEEP_MS = 2 * 3_600_000;

/** Keys of daily limits (feedback) start with this; their rows are kept for a day. */
export const S_DAY_LIMIT_PREFIX = "day-";

/** Deletes old rate limit rows (made-up player ids would otherwise stay forever). Run when a room is created or feedback is sent. */
export async function pruneRateLimits(db: Db, nNow: number): Promise<void> {
  const { userId, windowStart } = schema.rateLimits;
  await db.delete(schema.rateLimits).where(sql`${windowStart} < ${nNow - N_RATE_KEEP_MS} and (${userId} not like ${`${S_DAY_LIMIT_PREFIX}%`} or ${windowStart} <= ${nNow - 86_400_000})`);
}
