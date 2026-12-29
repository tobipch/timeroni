import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import { DataStore, type DataStoreDeps } from "@/lib/data/dataStore";
import { TimeroniDb } from "@/lib/db/database";
import type { Solve } from "@/lib/db/schema";
import { SolveWal } from "@/lib/db/wal";
import { relinkGoals, type Goal } from "@/lib/goals/goals";

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  bFail = false;
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  getItem(sKey: string) {
    return this.m.get(sKey) ?? null;
  }
  key(n: number) {
    return [...this.m.keys()][n] ?? null;
  }
  removeItem(sKey: string) {
    this.m.delete(sKey);
  }
  setItem(sKey: string, sValue: string) {
    if (this.bFail) throw new Error("QuotaExceededError");
    this.m.set(sKey, sValue);
  }
}

let nDb = 0;

function setup(overrides: Partial<DataStoreDeps> = {}) {
  const db = new TimeroniDb(`merge-${++nDb}`);
  const storage = new MemoryStorage();
  const wal = new SolveWal(storage);
  let nNow = 1_000_000;
  let sActive: string | null = null;
  const store = new DataStore({
    db,
    wal,
    now: () => (nNow += 10),
    schedule: () => undefined,
    readActiveSessionId: () => sActive,
    writeActiveSessionId: (sId) => {
      sActive = sId;
    },
    ...overrides,
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  return { db, store, active: () => sActive };
}

const input = { timeMs: 12340, penalty: "none" as const, scramble: "R U R'" };

async function ready(overrides: Partial<DataStoreDeps> = {}) {
  const ctx = setup(overrides);
  await ctx.store.init();
  return ctx;
}

/** Session A (open, 2 solves, 1 in the trash), B (1 solve) and C (empty). */
async function threeSessions() {
  const ctx = await ready();
  const { store } = ctx;
  const sA = store.getSnapshot().activeSession?.id ?? "";
  const sB = (await store.createSession({ name: "B", event: "333", type: "standard" }))?.id ?? "";
  const sC = (await store.createSession({ name: "C", event: "333", type: "standard" }))?.id ?? "";
  const b1 = (await store.addSolve({ ...input, comment: "b" }, sB))?.solve as Solve;
  const a1 = (await store.addSolve(input))?.solve as Solve;
  const a2 = (await store.addSolve(input))?.solve as Solve;
  await store.deleteSolves([a2.id]);
  await ctx.db.outbox.clear();
  return { ...ctx, sA, sB, sC, a1, a2, b1 };
}

describe("mergeSessions", () => {
  it("moves every solve, also the trashed ones, opens the kept session and marks all for upload", async () => {
    const { store, db, active, sA, sB, sC, a1, a2, b1 } = await threeSessions();
    const merge = await store.mergeSessions(sB, [sA, sC]);
    expect(merge).toMatchObject({ sTargetId: sB, sActiveSourceId: sA });
    const snap = store.getSnapshot();
    expect(snap.sessions.map((s) => s.id)).toEqual([sB]);
    expect(snap.deletedSessions.map((s) => s.id).sort()).toEqual([sA, sC].sort());
    expect(snap.activeSession?.id).toBe(sB);
    expect(active()).toBe(sB);
    // Newest first by date, whatever session they came from.
    expect(snap.solves.map((s) => s.id)).toEqual([a1.id, b1.id]);
    expect(snap.solves[1]).toEqual(b1);
    expect(snap.deletedSolves.map((s) => s.id)).toEqual([a2.id]);
    expect(await store.getSolveCounts()).toEqual({ [sB]: 2 });
    expect((await db.outbox.toCollection().primaryKeys()).sort()).toEqual([`session:${sA}`, `session:${sC}`, `solve:${a1.id}`, `solve:${a2.id}`].sort());
    expect((await db.solves.get(a1.id))?.updatedAt).toBeGreaterThan(a1.updatedAt);
  });

  it("emptying the trash afterwards deletes no solve that was merged", async () => {
    const { store, db, sA, sB, a1, a2 } = await threeSessions();
    await store.mergeSessions(sB, [sA]);
    await store.emptyTrash();
    expect(await db.solves.get(a1.id)).toBeDefined();
    expect(await db.solves.get(a2.id)).toBeUndefined();
  });

  it("takes unreadable records along and beats a clock that is ahead", async () => {
    const { store, db, sA, sB, a1 } = await threeSessions();
    const nAhead = 9_000_000_000_000;
    await db.solves.put({ ...a1, updatedAt: nAhead });
    const sBad = crypto.randomUUID();
    await db.solves.put({ ...a1, id: sBad, timeMs: -5 });
    await store.mergeSessions(sB, [sA]);
    expect((await db.solves.get(a1.id))?.updatedAt).toBe(nAhead + 1);
    expect((await db.solves.get(sBad))?.sessionId).toBe(sB);
    expect(store.getSnapshot().quarantine.map((q) => q.sId)).toEqual([sBad]);
  });

  it("undo brings the sessions back; later solves and changes stay", async () => {
    const { store, active, sA, sB, sC, a1, a2, b1 } = await threeSessions();
    const merge = await store.mergeSessions(sB, [sA, sC]);
    if (!merge) throw new Error("not merged");
    const later = (await store.addSolve(input))?.solve as Solve;
    await store.setPenalty(a1.id, "plus2");
    expect(await store.undoMerge(merge)).toBe(true);
    expect(store.getSnapshot().sessions.map((s) => s.id)).toEqual([sA, sB, sC]);
    expect(active()).toBe(sA);
    expect(store.getSnapshot().solves).toMatchObject([{ id: a1.id, penalty: "plus2" }]);
    expect(store.getSnapshot().deletedSolves.map((s) => s.id)).toEqual([a2.id]);
    expect((await store.getSessionSolves(sB)).map((s) => s.id)).toEqual([b1.id, later.id]);
  });

  it("keeps the open session when it is not part of the merge", async () => {
    const { store, sA, sB, sC, b1 } = await threeSessions();
    const merge = await store.mergeSessions(sC, [sB]);
    if (!merge) throw new Error("not merged");
    expect(store.getSnapshot().activeSession?.id).toBe(sA);
    expect((await store.getSessionSolves(sC)).map((s) => s.id)).toEqual([b1.id]);
    await store.undoMerge(merge);
    expect(store.getSnapshot().activeSession?.id).toBe(sA);
    expect(await store.getSolveCounts()).toEqual({ [sA]: 1, [sB]: 1, [sC]: 0 });
  });

  it("changes nothing when a write fails half-way", async () => {
    const { store, db, sA, sB, a1 } = await threeSessions();
    vi.spyOn(db.sessions, "bulkPut").mockRejectedValueOnce(new Error("disk full"));
    expect(await store.mergeSessions(sB, [sA])).toBeNull();
    expect(store.getSnapshot().sWriteError).toContain("Merging the sessions failed");
    expect(store.getSnapshot().sessions).toHaveLength(3);
    expect(store.getSnapshot().activeSession?.id).toBe(sA);
    expect((await db.solves.get(a1.id))?.sessionId).toBe(sA);
  });

  it("refuses while a solve is not saved yet", async () => {
    const { store, db, sA, sB } = await threeSessions();
    const spy = vi.spyOn(db.solves, "bulkPut").mockRejectedValue(new Error("disk full"));
    await store.addSolve(input);
    expect(await store.mergeSessions(sB, [sA])).toBeNull();
    expect(store.getSnapshot().sessions).toHaveLength(3);
    spy.mockRestore();
    // The waiting solve is written first, then everything moves.
    expect((await store.mergeSessions(sB, [sA]))?.aSources[0]?.aSolveIds).toHaveLength(3);
    expect(store.getSnapshot().pending).toEqual([]);
  });

  it("ignores unknown and deleted sessions and the target itself", async () => {
    const { store, sA, sB, sC } = await threeSessions();
    expect(await store.mergeSessions(sB, [sB, "nope"])).toBeNull();
    expect(await store.mergeSessions("nope", [sA])).toBeNull();
    await store.deleteSession(sC);
    expect(await store.mergeSessions(sC, [sA])).toBeNull();
    expect(await store.mergeSessions(sA, [sC])).toBeNull();
  });
});

describe("relinkGoals", () => {
  it("points links of merged sessions to the kept one, once", () => {
    const goal = (id: string, aSessionIds: string[]): Goal => ({ id, type: "solves", nCount: 5, event: "333", aSessionIds });
    const other = goal("2", ["x"]);
    expect(relinkGoals([goal("1", ["a", "x", "b"]), other], ["a", "b"], "b2")).toEqual([goal("1", ["b2", "x"]), other]);
  });
});
