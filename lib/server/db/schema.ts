import { sql } from "drizzle-orm";
import { bigint, boolean, customType, double, index, int, mysqlTable, primaryKey, text, uniqueIndex, varchar } from "drizzle-orm/mysql-core";

/**
 * MariaDB on Hostpoint (moved from Neon Postgres, user decision 2026-12-21; docs/sync.md). Every table uses
 * utf8mb4_bin (set in the migration): ids are case-sensitive (packed uuids are base64url), and the default
 * utf8mb4_general_ci would treat "aB" and "Ab" as the same key.
 */

/**
 * JSON stored as text. MariaDB's JSON type is LONGTEXT with a validity check and comes back from the driver as
 * a string, so it is parsed here (drizzle's own mysql json column expects MySQL to parse it).
 */
const json = customType<{ data: unknown; driverData: string }>({
  dataType: () => "json",
  toDriver: (value) => JSON.stringify(value),
  fromDriver: (value) => (typeof value === "string" ? JSON.parse(value) : value),
});

/** Revision of a sync record write: the global sequence sync_rev (created in the migration; pull cursor, spec). */
export const nextRev = sql`next value for sync_rev`;

/** WCA account: only WCA user id, WCA ID, name and avatar URL are stored (spec). */
export const users = mysqlTable("users", {
  id: varchar("id", { length: 64 }).primaryKey(),
  wcaId: varchar("wca_id", { length: 16 }),
  name: text("name").notNull(),
  avatarUrl: text("avatar_url"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  /** Last sync request (admin page: active accounts); written at most every 10 minutes per user. */
  lastSyncAt: bigint("last_sync_at", { mode: "number" }),
});

/**
 * Sessions, solves and the settings of every user, one row per record. Stored compactly (user request: more
 * solves per GB): ids as packed uuids (22 characters, `packUuid`), solves in the compact format of
 * lib/sync/compactSolve.ts, data as json text.
 */
export const syncRecords = mysqlTable(
  "sync_records",
  {
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 16 }).notNull(),
    id: varchar("id", { length: 64 }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    rev: bigint("rev", { mode: "number" }).notNull().default(nextRev),
    deleted: boolean("deleted").notNull(),
    data: json("data").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind, t.id] }), index("sync_records_user_rev").on(t.userId, t.rev)],
);

/** Fixed-window request counter per key (rate limiting across server instances; see takeRateLimit). */
export const rateLimits = mysqlTable("rate_limits", {
  userId: varchar("user_id", { length: 128 }).primaryKey(),
  // count before window_start: drizzle writes ON DUPLICATE KEY assignments in column order and MariaDB applies
  // them left to right, so takeRateLimit's count still compares against the stored window.
  count: int("count").notNull(),
  windowStart: bigint("window_start", { mode: "number" }).notNull(),
});

/**
 * Manchester Prestige rooms (Tools, user request): no account needed. A room has a 4-letter code, the
 * open round and the story settings; version grows with every change (polling clients skip unchanged
 * states). Empty rooms are deleted (with their members, results and rounds): see N_ROOM_IDLE_MS.
 */
export const mpRooms = mysqlTable("mp_rooms", {
  code: varchar("code", { length: 8 }).primaryKey(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  round: int("round").notNull(),
  version: int("version").notNull(),
  story: json("story"),
  /** The event everyone solves, and the last switch of it (who, to what, from which round on). */
  event: varchar("event", { length: 16 }).notNull().default("333"),
  notice: json("notice"),
});

/** Players of a room: a device's random id, its name and sha256 of its secret token. */
export const mpMembers = mysqlTable(
  "mp_members",
  {
    room: varchar("room", { length: 8 })
      .notNull()
      .references(() => mpRooms.code, { onDelete: "cascade" }),
    pid: varchar("pid", { length: 64 }).notNull(),
    lastSeen: bigint("last_seen", { mode: "number" }).notNull(),
    joinedAt: bigint("joined_at", { mode: "number" }).notNull(),
    name: text("name").notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    since: int("since").notNull(),
    active: boolean("active").notNull(),
  },
  (t) => [primaryKey({ columns: [t.room, t.pid] })],
);

/** Results of the open round (removed once the round is complete). */
export const mpResults = mysqlTable(
  "mp_results",
  {
    room: varchar("room", { length: 8 })
      .notNull()
      .references(() => mpRooms.code, { onDelete: "cascade" }),
    round: int("round").notNull(),
    pid: varchar("pid", { length: 64 }).notNull(),
    ms: int("ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.room, t.round, t.pid] })],
);

/** Finished rounds: the roster key and every player's name and time. */
export const mpRounds = mysqlTable(
  "mp_rounds",
  {
    room: varchar("room", { length: 8 })
      .notNull()
      .references(() => mpRooms.code, { onDelete: "cascade" }),
    n: int("n").notNull(),
    roster: text("roster").notNull(),
    entries: json("entries").notNull(),
    event: varchar("event", { length: 16 }).notNull().default("333"),
  },
  (t) => [primaryKey({ columns: [t.room, t.n] })],
);

/**
 * Cube Battle rooms (Tools, user request): like Manchester Prestige rooms, plus the room's event, the open
 * round's scramble (the first device to send one sets it) and the last event switch (notice).
 */
export const cbRooms = mysqlTable("cb_rooms", {
  code: varchar("code", { length: 8 }).primaryKey(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  round: int("round").notNull(),
  version: int("version").notNull(),
  event: varchar("event", { length: 16 }).notNull(),
  scramble: text("scramble"),
  notice: json("notice"),
  /** "battle" (fastest wins), "team" (everyone together: the sum of all times counts) or "cup" (tournament). */
  mode: varchar("mode", { length: 16 }).notNull().default("battle"),
  /** Tournament: the averages for the draw and the running or last one (lib/server/battle.ts, CupStore). */
  cup: json("cup"),
});

export const cbMembers = mysqlTable(
  "cb_members",
  {
    room: varchar("room", { length: 8 })
      .notNull()
      .references(() => cbRooms.code, { onDelete: "cascade" }),
    pid: varchar("pid", { length: 64 }).notNull(),
    lastSeen: bigint("last_seen", { mode: "number" }).notNull(),
    joinedAt: bigint("joined_at", { mode: "number" }).notNull(),
    name: text("name").notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    since: int("since").notNull(),
    active: boolean("active").notNull(),
  },
  (t) => [primaryKey({ columns: [t.room, t.pid] })],
);

/** Results of the open round (removed once the round is complete or the event changes). */
export const cbResults = mysqlTable(
  "cb_results",
  {
    room: varchar("room", { length: 8 })
      .notNull()
      .references(() => cbRooms.code, { onDelete: "cascade" }),
    round: int("round").notNull(),
    pid: varchar("pid", { length: 64 }).notNull(),
    ms: int("ms").notNull(),
  },
  (t) => [primaryKey({ columns: [t.room, t.round, t.pid] })],
);

/** Finished rounds: event, scramble and every player's name and time. */
export const cbRounds = mysqlTable(
  "cb_rounds",
  {
    room: varchar("room", { length: 8 })
      .notNull()
      .references(() => cbRooms.code, { onDelete: "cascade" }),
    n: int("n").notNull(),
    event: varchar("event", { length: 16 }).notNull(),
    scramble: text("scramble").notNull(),
    entries: json("entries").notNull(),
    /** The room's mode when the round closed. */
    mode: varchar("mode", { length: 16 }).notNull().default("battle"),
  },
  (t) => [primaryKey({ columns: [t.room, t.n] })],
);

/**
 * Rooms of races between friends and of Battle royale (user request 2026-12-31): the game (lib/play/game.ts) as JSON,
 * the people, and the feed (messages, PBs, who came and went).
 */
export const pgRooms = mysqlTable("pg_rooms", {
  code: varchar("code", { length: 8 }).primaryKey(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
  updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  version: int("version").notNull(),
  /** "race" or "royale". */
  kind: varchar("kind", { length: 16 }).notNull(),
  /** Number of the newest feed entry and of the last game. */
  feedN: int("feed_n").notNull(),
  gameN: int("game_n").notNull(),
  game: json("game"),
});

export const pgMembers = mysqlTable(
  "pg_members",
  {
    room: varchar("room", { length: 8 })
      .notNull()
      .references(() => pgRooms.code, { onDelete: "cascade" }),
    pid: varchar("pid", { length: 64 }).notNull(),
    lastSeen: bigint("last_seen", { mode: "number" }).notNull(),
    joinedAt: bigint("joined_at", { mode: "number" }).notNull(),
    name: text("name").notNull(),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    /** 0 = left on purpose or removed: only joining brings the person back, a late poll does not. */
    since: int("since").notNull(),
    active: boolean("active").notNull(),
    /** What the person solves; null = only hanging out. */
    event: varchar("event", { length: 16 }),
    best: int("best"),
    log: json("log"),
    scramble: text("scramble"),
    startedAt: bigint("started_at", { mode: "number" }),
  },
  (t) => [primaryKey({ columns: [t.room, t.pid] })],
);

export const pgFeed = mysqlTable(
  "pg_feed",
  {
    room: varchar("room", { length: 8 })
      .notNull()
      .references(() => pgRooms.code, { onDelete: "cascade" }),
    n: int("n").notNull(),
    data: json("data").notNull(),
  },
  (t) => [primaryKey({ columns: [t.room, t.n] })],
);

/**
 * Friends (user request 2027-01-01; signed in with WCA). One row per direction: `user_id` asked `friend_id`; friends
 * are two rows that are both on. `blind`: this person's activity stays hidden from the friend.
 */
export const friends = mysqlTable(
  "friends",
  {
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    friendId: varchar("friend_id", { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    at: bigint("at", { mode: "number" }).notNull(),
    on: boolean("is_on").notNull(),
    blind: boolean("blind").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.friendId] }), index("friends_friend").on(t.friendId)],
);

/** What a person's friends may see (lib/server/friends.ts): only what the person shares gets here. */
export const friendStatus = mysqlTable("friend_status", {
  userId: varchar("user_id", { length: 64 })
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Random, in the person's own friend link. */
  code: varchar("code", { length: 16 }).notNull().unique(),
  /** null = not asked yet: nothing is shared. */
  prefs: json("prefs"),
  lastSeen: bigint("last_seen", { mode: "number" }).notNull(),
  /** Event, newest times, scramble, room. */
  now: json("now"),
  startedAt: bigint("started_at", { mode: "number" }),
  /** When this person last looked at the friends' menu. */
  watchAt: bigint("watch_at", { mode: "number" }),
  /** Bests per event and solves per day. */
  numbers: json("numbers"),
});

/** Private chats: a message from one friend to another, only for the two. Gone after N_CHAT_KEEP_MS or with the friendship. */
export const friendMessages = mysqlTable(
  "friend_messages",
  {
    n: bigint("n", { mode: "number" }).autoincrement().primaryKey(),
    fromId: varchar("from_id", { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toId: varchar("to_id", { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    at: bigint("at", { mode: "number" }).notNull(),
    /** From the device: the same message again (a lost answer) is stored once. */
    id: varchar("id", { length: 40 }).notNull(),
    text: text("text").notNull(),
    /** The other one has opened it. */
    bRead: boolean("is_read").notNull(),
  },
  (t) => [uniqueIndex("friend_messages_id").on(t.fromId, t.id), index("friend_messages_pair").on(t.fromId, t.toId, t.n), index("friend_messages_to").on(t.toId, t.fromId, t.n), index("friend_messages_at").on(t.at)],
);

/** PBs, reactions and race results; the newest 30 days stay. */
export const friendFeed = mysqlTable(
  "friend_feed",
  {
    n: bigint("n", { mode: "number" }).autoincrement().primaryKey(),
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    at: bigint("at", { mode: "number" }).notNull(),
    kind: varchar("kind", { length: 8 }).notNull(),
    /** Of the PB or race; a reaction has the one it belongs to. */
    id: varchar("id", { length: 40 }).notNull(),
    data: json("data").notNull(),
  },
  (t) => [index("friend_feed_user").on(t.userId, t.n), index("friend_feed_at").on(t.at)],
);

/** Challenges and invitations into a room; gone after N_ASK_KEEP_MS. */
export const friendAsks = mysqlTable(
  "friend_asks",
  {
    fromId: varchar("from_id", { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toId: varchar("to_id", { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    at: bigint("at", { mode: "number" }).notNull(),
    kind: varchar("kind", { length: 16 }).notNull(),
    code: varchar("code", { length: 8 }).notNull(),
    race: json("race"),
    answer: varchar("answer", { length: 8 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.fromId, t.toId] }), index("friend_asks_to").on(t.toId)],
);

/**
 * Speed of real page loads (speed proposal V7, user decision): one anonymous row per page visit, no
 * account, IP or device id. Rows older than N_VITALS_KEEP_MS are deleted (lib/server/vitals.ts).
 */
export const vitals = mysqlTable(
  "vitals",
  {
    id: bigint("id", { mode: "number" }).autoincrement().primaryKey(),
    at: bigint("at", { mode: "number" }).notNull(),
    route: varchar("route", { length: 32 }).notNull(),
    device: varchar("device", { length: 16 }).notNull(),
    solves: varchar("solves", { length: 16 }).notNull(),
    lcp: int("lcp"),
    fcp: int("fcp"),
    ttfb: int("ttfb"),
    inp: int("inp"),
    cls: double("cls"),
    scramble: int("scramble"),
  },
  (t) => [index("vitals_at").on(t.at)],
);

/**
 * Problems of real visits (user request 2026-12-23): counts per day, signal ("save_failed", "error:sync" with
 * its code), app version and browser; no visits, accounts or devices. Older than 90 days: deleted (signals.ts).
 */
export const signals = mysqlTable(
  "signals",
  {
    day: int("day").notNull(),
    signal: varchar("signal", { length: 32 }).notNull(),
    code: int("code").notNull(),
    version: varchar("version", { length: 24 }).notNull(),
    browser: varchar("browser", { length: 32 }).notNull(),
    count: int("count").notNull(),
    /** Uncaught errors: kind and place in the code of the last one. */
    place: varchar("place", { length: 128 }).notNull().default(""),
  },
  (t) => [primaryKey({ columns: [t.day, t.signal, t.code, t.version, t.browser] })],
);

/** User feedback (user request 2026-12-22): text and device type, the account only of signed-in users; no IP or device id. */
export const feedback = mysqlTable(
  "feedback",
  {
    id: bigint("id", { mode: "number" }).autoincrement().primaryKey(),
    at: bigint("at", { mode: "number" }).notNull(),
    text: text("text").notNull(),
    device: varchar("device", { length: 16 }).notNull(),
    installed: boolean("installed").notNull(),
    /** Account that sent it (since 2026-12-29); null = not signed in, or older. */
    userId: varchar("user_id", { length: 64 }).references(() => users.id, { onDelete: "set null" }),
    /** Archived: only shown in the archive of the admin page. */
    done: boolean("done").notNull(),
  },
  (t) => [index("feedback_at").on(t.at)],
);

/**
 * Weekly Competition (user request 2026-12-24): the scrambles of a week (its Monday, 20261221), made on the server
 * when an event is opened. MultiBLD: one row per cube.
 */
export const wcScrambles = mysqlTable(
  "wc_scrambles",
  { week: int("week").notNull(), event: varchar("event", { length: 16 }).notNull(), n: int("n").notNull(), scramble: text("scramble").notNull() },
  (t) => [primaryKey({ columns: [t.week, t.event, t.n] })],
);

/** Attempts: the row is created when the scramble is shown, done_at stays null until there is a result. */
export const wcAttempts = mysqlTable(
  "wc_attempts",
  {
    week: int("week").notNull(),
    event: varchar("event", { length: 16 }).notNull(),
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    n: int("n").notNull(),
    startedAt: bigint("started_at", { mode: "number" }).notNull(),
    doneAt: bigint("done_at", { mode: "number" }),
    ms: int("ms").notNull(),
    penalty: varchar("penalty", { length: 8 }).notNull(),
    solved: int("solved"),
    cubes: int("cubes"),
    solution: text("solution"),
  },
  (t) => [primaryKey({ columns: [t.week, t.event, t.userId, t.n] })],
);

/** Status of a person's event: ok, review (looks unrealistic), approved or removed (by an admin). */
export const wcEntries = mysqlTable(
  "wc_entries",
  {
    week: int("week").notNull(),
    event: varchar("event", { length: 16 }).notNull(),
    userId: varchar("user_id", { length: 64 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 16 }).notNull(),
    /** What the result was compared with (WCA units), for the admin page. */
    official: int("official"),
    usual: int("usual"),
  },
  (t) => [primaryKey({ columns: [t.week, t.event, t.userId] }), index("wc_entries_status").on(t.status)],
);
