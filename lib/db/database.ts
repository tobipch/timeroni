import Dexie, { type EntityTable } from "dexie";
import type { ErrorLogEntry, Session, Solve } from "./schema";

const S_DB_NAME = "timeroni";

export interface MetaEntry {
  key: string;
  value: unknown;
}

/**
 * Versioned schema. Rules for new versions: never drop data, add an upgrade()
 * when records change shape, and add a migration test in tests/unit/dbMigration.test.ts.
 * Rows are typed for writes; reads are always validated with Zod (see dataStore).
 */
function defineSchema(db: Dexie): void {
  db.version(1).stores({
    solves: "id, [sessionId+createdAt], updatedAt",
    sessions: "id, sortOrder",
    errorLog: "++nId, createdAt",
    meta: "key",
  });
  // Version 2 (Phase 6, sync): the outbox lists records changed here and not uploaded yet (the spec's
  // "dirty" flag, kept outside the records so they stay unchanged). New table only: nothing to migrate.
  db.version(2).stores({
    outbox: "key",
  });
}

export const N_SCHEMA_VERSION = 2;

/** A record that still has to be uploaded ("solve:<id>" / "session:<id>"). */
export interface OutboxEntry {
  key: string;
  kind: "solve" | "session";
  id: string;
  /** The deleted record itself, once the trash was emptied before its deletion was uploaded. */
  tombstone?: Solve | Session;
}

/** After a failed opening, the next access tries again only after this long: what waits now has to fail first. */
export const N_REOPEN_MS = 500;

export class TimeroniDb extends Dexie {
  declare solves: EntityTable<Solve, "id">;
  declare sessions: EntityTable<Session, "id">;
  declare errorLog: EntityTable<ErrorLogEntry, "nId">;
  declare meta: EntityTable<MetaEntry, "key">;
  declare outbox: EntityTable<OutboxEntry, "key">;

  constructor(sName: string = S_DB_NAME) {
    super(sName);
    defineSchema(this);
  }

  /**
   * iOS Safari sometimes drops the connection to IndexedDB. Dexie reopens it by itself, but after a few failed
   * tries it keeps the error and every later access fails until the page reloads. Forgetting that error lets
   * the next access (retry of a save, next sync) open the database again.
   */
  override open() {
    const opening = super.open();
    opening.catch(() => {
      setTimeout(() => {
        if (!this.isOpen() && this.hasFailed()) this.close({ disableAutoOpen: false });
      }, N_REOPEN_MS);
    });
    return opening;
  }
}
