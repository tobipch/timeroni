import * as z from "zod/mini";
import { sessionSchema, solveSchema } from "@/lib/db/schema";
import { A_SYNCED_KEYS, settingsSchema } from "@/lib/settings/schema";
import { decodeSolve, isCompactSolve } from "./compactSolve";

/**
 * Sync protocol shared by client and server (spec, Phase 6): records carry id, updatedAt and deleted;
 * the server numbers every write with a global revision (rev) and the client pulls everything after
 * the highest rev it has seen, so clock differences between devices lose nothing.
 */

/**
 * Wire format version. 1 (or no "v"): every record carries its full data. 2: the client also reads
 * solves in the server's compact storage format (lib/sync/compactSolve.ts) and says so with "v": 2;
 * the server then returns stored solves as they are. Pushes always carry full data (validated by the
 * server), so older app versions keep working against a newer server and the other way round.
 */
export const N_PROTOCOL_VERSION = 2;

export const N_PUSH_MAX = 500;
export const N_PULL_MAX = 1000;
/** Request bodies above this are rejected before parsing (500 records of at most ~6 KB each). */
export const N_BODY_MAX_BYTES = 4 * 1024 * 1024;
/**
 * Records (sessions, solves incl. delete markers, settings) one account may store on the server (user
 * decision 2026-12-07). Beyond it new records are not taken (changes to stored ones still are); the admin
 * page lists the accounts near it, so the limit can be raised case by case.
 */
export const N_SYNC_RECORD_LIMIT = 500_000;

const recordKindSchema = z.enum(["session", "solve", "settings"]);
export type RecordKind = z.infer<typeof recordKindSchema>;

/** Settings that follow the user to other devices (not device state such as the active session). */
export const A_SYNCED_SETTING_KEYS = A_SYNCED_KEYS;
export const syncedSettingsSchema = z.pick(settingsSchema, Object.fromEntries(A_SYNCED_SETTING_KEYS.map((k) => [k, true])) as { [K in (typeof A_SYNCED_SETTING_KEYS)[number]]: true });
export const S_SETTINGS_ID = "settings";

const wireRecordSchema = z.object({
  kind: recordKindSchema,
  id: z.string().check(z.minLength(1), z.maxLength(64)),
  updatedAt: z.number().check(z.int(), z.gte(0)),
  deleted: z.boolean(),
  data: z.unknown(),
});
export type WireRecord = z.infer<typeof wireRecordSchema>;

/** Checks the payload of a record against its kind; null if it is invalid or does not match the envelope. */
export function validRecord(record: WireRecord): WireRecord | null {
  switch (record.kind) {
    case "session": {
      const parsed = sessionSchema.safeParse(record.data);
      return parsed.success && parsed.data.id === record.id && parsed.data.updatedAt === record.updatedAt && parsed.data.deleted === record.deleted ? { ...record, data: parsed.data } : null;
    }
    case "solve": {
      const parsed = solveSchema.safeParse(record.data);
      return parsed.success && parsed.data.id === record.id && parsed.data.updatedAt === record.updatedAt && parsed.data.deleted === record.deleted ? { ...record, data: parsed.data } : null;
    }
    case "settings": {
      if (record.id !== S_SETTINGS_ID || record.deleted || typeof record.data !== "object" || record.data === null) return null;
      return { ...record, data: syncedSettingsSchema.parse(record.data) };
    }
  }
}

/** A received record with full data: compact solves (wire version 2) are expanded with their envelope. */
export function expandRecord(record: WireRecord): WireRecord {
  if (record.kind !== "solve" || !isCompactSolve(record.data)) return record;
  return { ...record, data: decodeSolve(record.data, record) };
}

export const syncRequestSchema = z.object({
  v: z.optional(z.number().check(z.int(), z.gte(1))),
  lastRev: z.number().check(z.int(), z.gte(0)),
  records: z.array(wireRecordSchema).check(z.maxLength(N_PUSH_MAX)),
});
export type SyncRequest = z.infer<typeof syncRequestSchema>;

export const syncResponseSchema = z.object({
  /** Format of the returned records (missing = 1, full data). */
  v: z.optional(z.number().check(z.int(), z.gte(1))),
  /** Pushed records the server did not take: its own (winning) versions. */
  rejected: z.array(wireRecordSchema),
  /** Everything after lastRev (including what this push wrote), oldest first. */
  records: z.array(wireRecordSchema),
  nRev: z.number().check(z.int(), z.gte(0)),
  bMore: z.boolean(),
  /** Number of pushed records that were invalid and skipped. */
  nInvalid: z.number().check(z.int(), z.gte(0)),
  /** Pushed new records the server did not take because the account is at N_SYNC_RECORD_LIMIT ("kind:id"). */
  aOverLimit: z.optional(z.array(z.string())),
});
export type SyncResponse = z.infer<typeof syncResponseSchema>;

/**
 * Conflict rule (spec): a delete wins against a concurrent change; otherwise last write wins by
 * updatedAt, and on a tie the stored (server) version stays. A restore therefore has to be newer
 * than the delete it undoes.
 */
export function incomingWins(existing: { updatedAt: number; deleted: boolean } | null, incoming: { updatedAt: number; deleted: boolean }): boolean {
  if (!existing) return true;
  if (incoming.deleted && !existing.deleted) return true;
  return incoming.updatedAt > existing.updatedAt;
}
