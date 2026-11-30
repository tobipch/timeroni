import "fake-indexeddb/auto";
import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import { N_SCHEMA_VERSION, TimeroniDb } from "@/lib/db/database";

/*
 * One test per schema version: create a database at the previous version with
 * sample rows, open it with the current schema and check the result.
 * Version 1 is the first version, so its test checks the fresh schema.
 */

describe("database schema", () => {
  it("fresh database has all stores and indexes", async () => {
    const db = new TimeroniDb("migration-v1");
    await db.open();
    expect(db.verno).toBe(N_SCHEMA_VERSION);
    expect(db.tables.map((t) => t.name).sort()).toEqual(["errorLog", "meta", "outbox", "sessions", "solves"]);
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

  it("upgrades v1 -> v2: sessions and solves stay, the new outbox starts empty", async () => {
    const raw = new Dexie("migration-v2-data");
    raw.version(1).stores({ solves: "id, [sessionId+createdAt], updatedAt", sessions: "id, sortOrder", errorLog: "++nId, createdAt", meta: "key" });
    const session = { id: "s1", name: "S", event: "333", type: "standard", settings: { nHoldMs: 500, bInspection: false, bManualEntry: false }, sortOrder: 1, createdAt: 1, updatedAt: 1, deleted: false };
    const solve = { id: "x1", sessionId: "s1", timeMs: 1000, penalty: "none", scramble: "R", event: "333", createdAt: 2, updatedAt: 2, deleted: false };
    await raw.table("sessions").put(session);
    await raw.table("solves").put(solve);
    raw.close();
    const db = new TimeroniDb("migration-v2-data");
    await db.open();
    expect(db.verno).toBe(2);
    expect(await db.sessions.toArray()).toEqual([session]);
    expect(await db.solves.toArray()).toEqual([solve]);
    expect(await db.outbox.count()).toBe(0);
    db.close();
  });
});
