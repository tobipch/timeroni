import { sql } from "drizzle-orm";
import { bigint, boolean, index, integer, json, pgSequence, pgTable, primaryKey, real, text } from "drizzle-orm/pg-core";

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
  /** Last sync request (admin page: active accounts); written at most every 10 minutes per user. */
  lastSyncAt: bigint("last_sync_at", { mode: "number" }),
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

/** Fixed-window request counter per user (rate limiting of /api/sync across server instances; Manchester Prestige devices as "mp:<pid>"). */
export const rateLimits = pgTable("rate_limits", {
  userId: text("user_id").primaryKey(),
  windowStart: bigint("window_start", { mode: "number" }).notNull(),
  count: integer("count").notNull(),
});

/**
 * Manchester Prestige rooms (Tools, user request): no account needed. A room has a 4-letter code, the
 * open round and the story settings; version grows with every change (polling clients skip unchanged
 * states). Empty rooms are deleted (with their members, results and rounds): see N_ROOM_IDLE_MS.
 */
export const mpRooms = pgTable("mp_rooms", {
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  code: text("code").primaryKey(),
  round: integer("round").notNull(),
  version: integer("version").notNull(),
  story: json("story"),
});

/** Players of a room: a device's random id, its name and sha256 of its secret token. */
export const mpMembers = pgTable(
  "mp_members",
  {
    lastSeen: bigint("last_seen", { mode: "number" }).notNull(),
    joinedAt: bigint("joined_at", { mode: "number" }).notNull(),
    room: text("room")
      .notNull()
      .references(() => mpRooms.code, { onDelete: "cascade" }),
    pid: text("pid").notNull(),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull(),
    since: integer("since").notNull(),
    active: boolean("active").notNull(),
  },
  (t) => [primaryKey({ columns: [t.room, t.pid] })],
);

/** Results of the open round (removed once the round is complete). */
export const mpResults = pgTable(
  "mp_results",
  {
    room: text("room")
      .notNull()
      .references(() => mpRooms.code, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    pid: text("pid").notNull(),
    ms: integer("ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.room, t.round, t.pid] })],
);

/** Finished rounds: the roster key and every player's name and time. */
export const mpRounds = pgTable(
  "mp_rounds",
  {
    room: text("room")
      .notNull()
      .references(() => mpRooms.code, { onDelete: "cascade" }),
    n: integer("n").notNull(),
    roster: text("roster").notNull(),
    entries: json("entries").notNull(),
  },
  (t) => [primaryKey({ columns: [t.room, t.n] })],
);

/**
 * Cube Battle rooms (Tools, user request): like Manchester Prestige rooms, plus the room's event, the open
 * round's scramble (the first device to send one sets it) and the last event switch (notice).
 */
export const cbRooms = pgTable("cb_rooms", {
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  code: text("code").primaryKey(),
  round: integer("round").notNull(),
  version: integer("version").notNull(),
  event: text("event").notNull(),
  scramble: text("scramble"),
  notice: json("notice"),
  /** "battle" (fastest wins) or "team" (everyone together: the sum of all times counts). */
  mode: text("mode").notNull().default("battle"),
});

export const cbMembers = pgTable(
  "cb_members",
  {
    lastSeen: bigint("last_seen", { mode: "number" }).notNull(),
    joinedAt: bigint("joined_at", { mode: "number" }).notNull(),
    room: text("room")
      .notNull()
      .references(() => cbRooms.code, { onDelete: "cascade" }),
    pid: text("pid").notNull(),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull(),
    since: integer("since").notNull(),
    active: boolean("active").notNull(),
  },
  (t) => [primaryKey({ columns: [t.room, t.pid] })],
);

/** Results of the open round (removed once the round is complete or the event changes). */
export const cbResults = pgTable(
  "cb_results",
  {
    room: text("room")
      .notNull()
      .references(() => cbRooms.code, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    pid: text("pid").notNull(),
    ms: integer("ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.room, t.round, t.pid] })],
);

/** Finished rounds: event, scramble and every player's name and time. */
export const cbRounds = pgTable(
  "cb_rounds",
  {
    room: text("room")
      .notNull()
      .references(() => cbRooms.code, { onDelete: "cascade" }),
    n: integer("n").notNull(),
    event: text("event").notNull(),
    scramble: text("scramble").notNull(),
    entries: json("entries").notNull(),
    /** The room's mode when the round closed. */
    mode: text("mode").notNull().default("battle"),
  },
  (t) => [primaryKey({ columns: [t.room, t.n] })],
);

/**
 * Speed of real page loads (speed proposal V7, user decision): one anonymous row per page visit, no
 * account, IP or device id. Rows older than N_VITALS_KEEP_MS are deleted (lib/server/vitals.ts).
 */
export const vitals = pgTable(
  "vitals",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    at: bigint("at", { mode: "number" }).notNull(),
    route: text("route").notNull(),
    device: text("device").notNull(),
    solves: text("solves").notNull(),
    lcp: integer("lcp"),
    fcp: integer("fcp"),
    ttfb: integer("ttfb"),
    inp: integer("inp"),
    cls: real("cls"),
    scramble: integer("scramble"),
  },
  (t) => [index("vitals_at").on(t.at)],
);
