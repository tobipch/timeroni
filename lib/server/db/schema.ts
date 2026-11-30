import { sql } from "drizzle-orm";
import { bigint, boolean, index, integer, json, pgSequence, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

/** Global revision counter: every write of a sync record takes the next value (pull cursor, spec). */
export const syncRev = pgSequence("sync_rev");

/** WCA account: only WCA user id, WCA ID, name and avatar URL are stored (spec). */
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  wcaId: text("wca_id"),
  name: text("name").notNull(),
  avatarUrl: text("avatar_url"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
});

/**
 * Sessions, solves and the settings of every user, one row per record. Stored compactly (migration 0001,
 * user request: more solves per GB): ids as packed uuids (22 characters, `packUuid`), solves in the
 * compact format of lib/sync/compactSolve.ts, data as json text (smaller than jsonb for short records;
 * nothing queries inside it), the 8-byte columns first so the row needs no alignment padding.
 */
export const syncRecords = pgTable(
  "sync_records",
  {
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    rev: bigint("rev", { mode: "number" })
      .notNull()
      .default(sql`nextval('sync_rev')`),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    id: text("id").notNull(),
    deleted: boolean("deleted").notNull(),
    data: json("data").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind, t.id] }), index("sync_records_user_rev").on(t.userId, t.rev)],
);

/** Fixed-window request counter per user (rate limiting of /api/sync across server instances). */
export const rateLimits = pgTable("rate_limits", {
  userId: text("user_id").primaryKey(),
  windowStart: bigint("window_start", { mode: "number" }).notNull(),
  count: integer("count").notNull(),
});
