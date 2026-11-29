import Dexie, { type EntityTable } from "dexie";
import type { ErrorLogEntry, Session, Solve } from "./schema";

export const S_DB_NAME = "timeroni";

export interface MetaEntry {
  key: string;
  value: unknown;
}

/**
 * Versioned schema. Rules for new versions: never drop data, add an upgrade()
 * when records change shape, and add a migration test in tests/unit/dbMigration.test.ts.
 * Rows are typed for writes; reads are always validated with Zod (see dataStore).
 */
export function defineSchema(db: Dexie): void {
  db.version(1).stores({
    solves: "id, [sessionId+createdAt], updatedAt",
    sessions: "id, sortOrder",
    errorLog: "++nId, createdAt",
    meta: "key",
  });
}

export const N_SCHEMA_VERSION = 1;

export class TimeroniDb extends Dexie {
  declare solves: EntityTable<Solve, "id">;
  declare sessions: EntityTable<Session, "id">;
  declare errorLog: EntityTable<ErrorLogEntry, "nId">;
  declare meta: EntityTable<MetaEntry, "key">;

  constructor(sName: string = S_DB_NAME) {
    super(sName);
    defineSchema(this);
  }
}
