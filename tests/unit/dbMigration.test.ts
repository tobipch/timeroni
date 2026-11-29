import "fake-indexeddb/auto";
import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import { N_SCHEMA_VERSION, TimeroniDb } from "@/lib/db/database";

/*
 * One test per schema version: create a database at the previous version with
 * sample rows, open it with the current schema and check the result.
 * Version 1 is the first version, so its test checks the fresh schema; v2+ will
 * add "upgrades vN-1 -> vN" tests here.
 */

describe("database schema", () => {
  it("v1: fresh database has all stores and indexes", async () => {
    const db = new TimeroniDb("migration-v1");
    await db.open();
    expect(db.verno).toBe(N_SCHEMA_VERSION);
    expect(db.tables.map((t) => t.name).sort()).toEqual(["errorLog", "meta", "sessions", "solves"]);
    expect(db.solves.schema.indexes.map((i) => i.name).sort()).toEqual(["[sessionId+createdAt]", "updatedAt"]);
    db.close();
  });

  it("v1: opening an existing v1 database keeps its data", async () => {
    const raw = new Dexie("migration-v1-data");
    raw.version(1).stores({ solves: "id, [sessionId+createdAt], updatedAt", sessions: "id, sortOrder", errorLog: "++nId, createdAt", meta: "key" });
    await raw.table("meta").put({ key: "probe", value: 42 });
    raw.close();
    const db = new TimeroniDb("migration-v1-data");
    expect(await db.meta.get("probe")).toEqual({ key: "probe", value: 42 });
    db.close();
  });
});
