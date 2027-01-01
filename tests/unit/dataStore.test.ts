import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import { DataStore, N_FIRST_SOLVES, N_READ_ROWS, type DataStoreDeps } from "@/lib/data/dataStore";
import { TimeroniDb } from "@/lib/db/database";
import type { Solve } from "@/lib/db/schema";
import { S_WAL_KEY, SolveWal } from "@/lib/db/wal";
import { backupJson } from "@/lib/export/formats";
import { parseImport } from "@/lib/import/parse";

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

function setup(overrides: Partial<DataStoreDeps> = {}, sDbName = `test-${++nDb}`) {
  const db = new TimeroniDb(sDbName);
  const storage = new MemoryStorage();
  const wal = new SolveWal(storage);
  let nNow = 1_000_000;
  const aScheduled: { fn: () => void; nMs: number }[] = [];
  let sActive: string | null = null;
  const store = new DataStore({
    db,
    wal,
    now: () => (nNow += 10),
    schedule: (fn, nMs) => aScheduled.push({ fn, nMs }),
    readActiveSessionId: () => sActive,
    writeActiveSessionId: (sId) => {
      sActive = sId;
    },
    ...overrides,
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  return { db, storage, wal, store, aScheduled, sDbName };
}

const input = { timeMs: 12340, penalty: "none" as const, scramble: "R U R'" };

async function ready(overrides: Partial<DataStoreDeps> = {}) {
  const ctx = setup(overrides);
  await ctx.store.init();
  return ctx;
}

describe("DataStore init", () => {
  it("creates a default session from the Phase 1 settings", async () => {
    const { store } = await ready({
      readLegacySettings: () => ({ event: "222", settings: { nHoldMs: 500, bInspection: true, bManualEntry: false } }),
    });
    const snap = store.getSnapshot();
    expect(snap.status).toBe("ready");
    expect(snap.sessions).toHaveLength(1);
    expect(snap.activeSession).toMatchObject({ name: "Session 1", event: "222", type: "standard" });
    expect(snap.activeSession?.settings).toEqual({ nHoldMs: 500, bInspection: true, bManualEntry: false });
  });

  it("ignores invalid legacy values", async () => {
    const { store } = await ready({
      readLegacySettings: () => ({ settings: { nHoldMs: 99999, bInspection: true, bManualEntry: false } }),
    });
    expect(store.getSnapshot().activeSession?.settings.nHoldMs).toBe(500);
    expect(store.getSnapshot().activeSession?.event).toBe("333");
  });

  it("reports a database that cannot be opened", async () => {
    const ctx = setup();
    vi.spyOn(ctx.db, "open").mockRejectedValueOnce(new Error("blocked"));
    await ctx.store.init();
    expect(ctx.store.getSnapshot()).toMatchObject({ status: "failed", sFatalError: "blocked" });
  });

  it("requests persistent storage and exposes the result", async () => {
    const { store } = await ready({ requestPersist: async () => true });
    await vi.waitFor(() => expect(store.getSnapshot().bPersisted).toBe(true));
  });
});

describe("solves", () => {
  it("saves a solve in a transaction before it shows up", async () => {
    const { store, db, storage } = await ready();
    const listener = vi.fn();
    store.subscribe(listener);
    const result = await store.addSolve(input);
    expect(result?.bSaved).toBe(true);
    expect(store.getSnapshot().solves).toHaveLength(1);
    expect(await db.solves.get(result?.solve.id ?? "")).toEqual(result?.solve);
    expect(storage.getItem(S_WAL_KEY)).toBeNull();
    expect(listener).toHaveBeenCalled();
  });

  it("saves a solve into another session without showing it in the active one (Cube Battle)", async () => {
    const { store, db } = await ready();
    const other = await store.createSession({ name: "Battle", event: "222", type: "standard" });
    const result = await store.addSolve(input, other?.id);
    expect(result?.solve).toMatchObject({ sessionId: other?.id, event: "222" });
    expect(store.getSnapshot().solves).toHaveLength(0);
    expect(await store.getSessionSolves(other?.id ?? "")).toHaveLength(1);
    expect(await db.solves.count()).toBe(1);
    // A session that does not exist (or was deleted) gets nothing.
    expect(await store.addSolve(input, "missing")).toBeNull();
  });

  it("survives a reload (new store on the same database)", async () => {
    const first = await ready();
    await first.store.addSolve(input);
    await first.store.addSolve({ ...input, timeMs: 9990 });
    first.db.close();
    const second = setup({}, first.sDbName);
    await second.store.init();
    expect(second.store.getSnapshot().solves.map((s) => s.timeMs)).toEqual([9990, 12340]);
  });

  it("keeps a failed write pending, shows the error and retries until saved", async () => {
    const { store, db, aScheduled, storage } = await ready();
    const spy = vi.spyOn(db.solves, "bulkPut").mockRejectedValueOnce(new Error("disk full"));
    const result = await store.addSolve(input);
    expect(result?.bSaved).toBe(false);
    let snap = store.getSnapshot();
    expect(snap.solves).toHaveLength(0);
    expect(snap.pending).toHaveLength(1);
    expect(snap.sWriteError).toContain("disk full");
    // The write-ahead log still holds it in case the tab closes now.
    expect(storage.getItem(S_WAL_KEY)).toContain(result?.solve.id);
    expect(aScheduled[0]?.nMs).toBe(1000);

    spy.mockRejectedValueOnce(new Error("still full"));
    aScheduled[0]?.fn();
    await vi.waitFor(() => expect(aScheduled).toHaveLength(2));
    expect(aScheduled[1]?.nMs).toBe(3000);

    aScheduled[1]?.fn();
    await vi.waitFor(() => expect(store.getSnapshot().pending).toHaveLength(0));
    snap = store.getSnapshot();
    expect(snap.solves).toHaveLength(1);
    expect(snap.sWriteError).toBeNull();
    expect(storage.getItem(S_WAL_KEY)).toBeNull();
  });

  it("retryPending retries immediately", async () => {
    const { store, db } = await ready();
    vi.spyOn(db.solves, "bulkPut").mockRejectedValueOnce(new Error("x"));
    await store.addSolve(input);
    store.retryPending();
    await vi.waitFor(() => expect(store.getSnapshot().solves).toHaveLength(1));
  });

  it("replays the write-ahead log after a crash mid-transaction", async () => {
    const first = await ready();
    vi.spyOn(first.db.solves, "bulkPut").mockRejectedValueOnce(new Error("tab closed"));
    const result = await first.store.addSolve(input);
    first.db.close();
    // Next start with the same localStorage and database.
    const db2 = new TimeroniDb(first.sDbName);
    const store2 = new DataStore({ db: db2, wal: new SolveWal(first.storage), readActiveSessionId: () => null });
    await store2.init();
    expect(store2.getSnapshot().solves.map((s) => s.id)).toEqual([result?.solve.id]);
    expect(first.storage.getItem(S_WAL_KEY)).toBeNull();
  });

  it("WAL replay does not overwrite a newer stored version", async () => {
    const { store, db, wal, sDbName, storage } = await ready();
    const result = await store.addSolve(input);
    const solve = result?.solve as Solve;
    await store.setPenalty(solve.id, "plus2");
    wal.put([solve]); // stale entry left behind
    db.close();
    const store2 = new DataStore({ db: new TimeroniDb(sDbName), wal: new SolveWal(storage) });
    await store2.init();
    expect(store2.getSnapshot().solves[0]?.penalty).toBe("plus2");
  });

  it("still saves when localStorage is full", async () => {
    const { store, storage } = await ready();
    storage.bFail = true;
    expect((await store.addSolve(input))?.bSaved).toBe(true);
  });

  it("edits penalty and comment with updatedAt", async () => {
    const { store } = await ready();
    const solve = (await store.addSolve(input))?.solve as Solve;
    expect(await store.setPenalty(solve.id, "dnf")).toBe(true);
    expect(await store.setComment(solve.id, "  lucky  ")).toBe(true);
    let saved = store.getSnapshot().solves[0];
    expect(saved).toMatchObject({ penalty: "dnf", comment: "lucky" });
    expect(saved?.updatedAt).toBeGreaterThan(solve.updatedAt);
    await store.setComment(solve.id, " ");
    saved = store.getSnapshot().solves[0];
    expect(saved).not.toHaveProperty("comment");
    expect(await store.setPenalty("unknown", "dnf")).toBe(false);
  });

  it("sets the result of a resumed solve", async () => {
    const { store } = await ready();
    const solve = (await store.addSolve(input))?.solve as Solve;
    expect(await store.setResult(solve.id, 99999, "plus2")).toBe(true);
    expect(store.getSnapshot().solves[0]).toMatchObject({ id: solve.id, timeMs: 99999, penalty: "plus2", scramble: solve.scramble });
  });

  it("soft deletes, restores and empties the trash", async () => {
    const { store, db } = await ready();
    const a = (await store.addSolve(input))?.solve as Solve;
    const b = (await store.addSolve(input))?.solve as Solve;
    await store.deleteSolves([a.id, b.id]);
    expect(store.getSnapshot().solves).toHaveLength(0);
    expect(store.getSnapshot().deletedSolves).toHaveLength(2);
    expect((await db.solves.get(a.id))?.deleted).toBe(true);
    await store.restoreSolves([a.id]);
    expect(store.getSnapshot().solves.map((s) => s.id)).toEqual([a.id]);
    await store.emptyTrash();
    expect(await db.solves.get(b.id)).toBeUndefined();
    expect(await db.solves.get(a.id)).toBeDefined();
    expect(store.getSnapshot().deletedSolves).toHaveLength(0);
  });

  it("quarantines invalid records instead of failing", async () => {
    const first = await ready();
    const solve = (await first.store.addSolve(input))?.solve as Solve;
    await first.db.solves.put({ ...solve, id: "00000000-0000-4000-8000-000000000001", timeMs: -5 });
    first.db.close();
    const second = setup({}, first.sDbName);
    await second.store.init();
    const snap = second.store.getSnapshot();
    expect(snap.status).toBe("ready");
    expect(snap.solves).toHaveLength(1);
    expect(snap.quarantine).toEqual([
      expect.objectContaining({ sTable: "solves", sId: "00000000-0000-4000-8000-000000000001" }),
    ]);
    expect((await second.store.getErrorLog()).some((e) => e.message.includes("Invalid solves record"))).toBe(true);
    expect((await second.store.getSessionSolves(solve.sessionId)).map((x) => x.id)).toEqual([solve.id]);
  });

  it("rejects an invalid record without queueing it", async () => {
    const { store } = await ready();
    const result = await store.addSolve({ ...input, timeMs: -1 });
    expect(result?.bSaved).toBe(false);
    expect(store.getSnapshot().pending).toHaveLength(0);
    expect(store.getSnapshot().sWriteError).toContain("invalid record");
    store.dismissWriteError();
    expect(store.getSnapshot().sWriteError).toBeNull();
  });
});

describe("sessions", () => {
  it("creates, switches, renames, reorders and soft deletes sessions", async () => {
    const { store } = await ready();
    const first = store.getSnapshot().activeSession;
    const bld = await store.createSession({ name: "BLD", event: "333bf", type: "multiphase", nPhases: 2 });
    expect(bld).toMatchObject({ name: "BLD", nPhases: 2, settings: { nHoldMs: 500 } });
    await store.addSolve(input);
    await store.setActiveSession(bld?.id ?? "");
    expect(store.getSnapshot().activeSession?.id).toBe(bld?.id);
    expect(store.getSnapshot().solves).toHaveLength(0);
    const solve = (await store.addSolve({ ...input, phasesMs: [5000, 12340] }))?.solve;
    expect(solve).toMatchObject({ event: "333bf", phasesMs: [5000, 12340] });

    expect(await store.updateSession(bld?.id ?? "", { name: "3BLD", settings: { bInspection: true } })).toBe(true);
    expect(store.getSnapshot().activeSession).toMatchObject({ name: "3BLD", settings: { bInspection: true, nHoldMs: 500 } });
    expect(await store.updateSession(bld?.id ?? "", { name: "  " })).toBe(false);
    expect(store.getSnapshot().sWriteError).toBeTruthy();

    expect(store.getSnapshot().sessions.map((s) => s.name)).toEqual(["Session 1", "3BLD"]);
    await store.moveSession(bld?.id ?? "", -1);
    expect(store.getSnapshot().sessions.map((s) => s.name)).toEqual(["3BLD", "Session 1"]);
    expect(await store.moveSession(bld?.id ?? "", -1)).toBe(false);

    await store.deleteSession(bld?.id ?? "");
    expect(store.getSnapshot().activeSession?.id).toBe(first?.id);
    expect(store.getSnapshot().deletedSessions.map((s) => s.name)).toEqual(["3BLD"]);
    expect(await store.deleteSession(first?.id ?? "")).toBe(false);
    await store.restoreSession(bld?.id ?? "");
    expect(store.getSnapshot().sessions).toHaveLength(2);
  });

  it("emptying the trash removes deleted sessions with their solves", async () => {
    const { store, db } = await ready();
    const other = await store.createSession({ name: "Other", event: "222", type: "standard" });
    await store.setActiveSession(other?.id ?? "");
    const solve = (await store.addSolve(input))?.solve as Solve;
    await store.deleteSession(other?.id ?? "");
    await store.emptyTrash();
    expect(await db.sessions.get(other?.id ?? "")).toBeUndefined();
    expect(await db.solves.get(solve.id)).toBeUndefined();
  });

  it("emptying the trash keeps the trashed solves of other sessions (the trash only lists the open one)", async () => {
    const { store, db } = await ready();
    const sFirst = store.getSnapshot().activeSession?.id ?? "";
    const hidden = (await store.addSolve(input))?.solve as Solve;
    await store.deleteSolves([hidden.id]);
    const other = await store.createSession({ name: "Other", event: "333", type: "standard" });
    await store.setActiveSession(other?.id ?? "");
    const shown = (await store.addSolve(input))?.solve as Solve;
    await store.deleteSolves([shown.id]);
    await store.emptyTrash();
    expect(await db.solves.get(shown.id)).toBeUndefined();
    expect((await db.solves.get(hidden.id))?.deleted).toBe(true);
    await store.setActiveSession(sFirst);
    expect(store.getSnapshot().deletedSolves.map((s) => s.id)).toEqual([hidden.id]);
  });

  it("counts solves per session and pins sessions", async () => {
    const { store } = await ready();
    const other = await store.createSession({ name: "Other", event: "333", type: "standard" });
    const first = (await store.addSolve(input))?.solve as Solve;
    const second = (await store.addSolve(input))?.solve as Solve;
    const sActive = store.getSnapshot().activeSession?.id ?? "";
    await store.moveSolves([first.id], other?.id ?? "");
    const deleted = (await store.addSolve(input))?.solve as Solve;
    await store.deleteSolves([deleted.id]);
    expect(await store.getSolveCounts()).toEqual({ [sActive]: 1, [other?.id ?? ""]: 1 });
    // Quick switch: the newest solve per session, not counting the trash.
    expect(await store.getLastSolveTimes()).toEqual({ [sActive]: second.createdAt, [other?.id ?? ""]: first.createdAt });
    // Export: all valid solves oldest first, also those in the trash; invalid rows are skipped.
    const aActive = await store.getSessionSolves(sActive);
    expect(aActive.map((x) => x.deleted)).toEqual([false, true]);
    expect(aActive[0]?.createdAt).toBeLessThanOrEqual(aActive[1]?.createdAt ?? 0);
    expect((await store.getSessionSolves(other?.id ?? "")).map((x) => x.id)).toEqual([first.id]);
    expect(await store.updateSession(other?.id ?? "", { bPinned: true })).toBe(true);
    expect(store.getSnapshot().sessions.find((s) => s.id === other?.id)?.bPinned).toBe(true);
  });

  it("round trip: a backup exported from one store and imported into another gives identical data", async () => {
    const a = await ready();
    const other = await a.store.createSession({ name: "Other", event: "222", type: "multiphase", nPhases: 3 });
    const kept = (await a.store.addSolve(input))?.solve as Solve;
    const trashed = (await a.store.addSolve({ ...input, timeMs: 9000 }))?.solve as Solve;
    await a.store.deleteSolves([trashed.id]);
    await a.store.setPenalty(kept.id, "plus2");
    await a.store.setActiveSession(other?.id ?? "");
    await a.store.addSolve({ ...input, phasesMs: [100, 200, 12340] });
    const aSessions = a.store.getSnapshot().sessions;
    const aExported = await Promise.all(aSessions.map(async (session) => ({ session, solves: await a.store.getSessionSolves(session.id) })));
    const parsed = await parseImport(backupJson(aExported, 0));

    const b = await ready();
    const plan = await b.store.importData(parsed);
    expect(plan?.solves).toHaveLength(3);
    for (const session of aSessions) {
      expect(b.store.getSnapshot().sessions.find((s) => s.id === session.id)).toEqual(session);
      expect(await b.store.getSessionSolves(session.id)).toEqual(await a.store.getSessionSolves(session.id));
    }
    // A second import finds only duplicates.
    const again = await b.store.importData(parsed);
    expect(again?.solves).toEqual([]);
    expect(again?.summary.reduce((n, s) => n + s.nDuplicates, 0)).toBe(3);
  });

  it("a large import is written in parts, all or nothing, with its progress", async () => {
    const { store, db } = await ready();
    const parsed = await parseImport(JSON.stringify({ session1: Array.from({ length: 1200 }, (_, i) => [[0, 1000 + i], "R", "", 1_700_000_000 + i]) }));
    const nBefore = await db.outbox.count();
    const bulkPut = db.solves.bulkPut.bind(db.solves);
    let nCalls = 0;
    const spy = vi.spyOn(db.solves, "bulkPut").mockImplementation(((a: Solve[]) => (++nCalls === 3 ? Promise.reject(new Error("disk full")) : bulkPut(a))) as never);
    expect(await store.importData(parsed)).toBeNull();
    expect(await db.solves.count()).toBe(0);
    expect(await db.outbox.count()).toBe(nBefore);
    spy.mockRestore();
    const aShares: number[] = [];
    expect((await store.importData(parsed, (n) => aShares.push(n)))?.solves).toHaveLength(1200);
    expect(await db.solves.count()).toBe(1200);
    expect(aShares).toEqual([500 / 1200, 1000 / 1200, 1]);
  });

  it("a failed import writes nothing and shows the error", async () => {
    const { store, db } = await ready();
    const parsed = await parseImport(JSON.stringify({ session1: [[[0, 1000], "R", "", 1]] }));
    vi.spyOn(db, "transaction").mockRejectedValueOnce(new Error("disk full"));
    expect(await store.importData(parsed)).toBeNull();
    expect(store.getSnapshot().sWriteError).toContain("Importing failed: disk full");
    expect(store.getSnapshot().sessions).toHaveLength(1);
  });

  it("moves solves to another session", async () => {
    const { store, db } = await ready();
    const target = await store.createSession({ name: "T", event: "333", type: "standard" });
    const solve = (await store.addSolve(input))?.solve as Solve;
    await store.moveSolves([solve.id], target?.id ?? "");
    expect(store.getSnapshot().solves).toHaveLength(0);
    expect((await db.solves.get(solve.id))?.sessionId).toBe(target?.id);
    expect(await store.moveSolves([solve.id], "nope")).toBe(false);
  });

  it("assigns comp sim rounds and never refills old rounds", async () => {
    const { store } = await ready();
    const cs = await store.createSession({ name: "Comp", event: "333", type: "compsim" });
    await store.setActiveSession(cs?.id ?? "");
    const aIds: string[] = [];
    for (let i = 0; i < 6; i++) aIds.push(((await store.addSolve(input))?.solve as Solve).id);
    const aSolves = store.getSnapshot().solves;
    const sRound1 = aSolves.find((s) => s.id === aIds[0])?.roundId;
    const sRound2 = aSolves.find((s) => s.id === aIds[5])?.roundId;
    expect(aSolves.filter((s) => s.roundId === sRound1)).toHaveLength(5);
    expect(sRound2).not.toBe(sRound1);
    // Deleting from round 1 does not pull the next solve into it.
    await store.deleteSolves([aIds[1] ?? ""]);
    const next = (await store.addSolve(input))?.solve;
    expect(next?.roundId).toBe(sRound2);
  });
});

describe("error log", () => {
  it("keeps the last 100 entries and can be cleared", async () => {
    const { store } = await ready();
    for (let i = 0; i < 105; i++) store.logError("test", `entry ${i}`);
    await vi.waitFor(async () => expect((await store.getErrorLog())[0]?.message).toBe("entry 104"));
    const aLog = await store.getErrorLog();
    expect(aLog).toHaveLength(100);
    expect(aLog.at(-1)?.message).toBe("entry 5");
    await store.clearErrorLog();
    expect(await store.getErrorLog()).toEqual([]);
  });
});

describe("cross-tab updates", () => {
  it("reloads on a change from another tab, deferred while paused", async () => {
    const sChannel = `ch-${nDb}`;
    const a = setup({ channel: new BroadcastChannel(sChannel) });
    await a.store.init();
    const b = new DataStore({ db: new TimeroniDb(a.sDbName), wal: new SolveWal(new MemoryStorage()), channel: new BroadcastChannel(sChannel) });
    await b.init();
    b.pause();
    await a.store.addSolve(input);
    await new Promise((r) => setTimeout(r, 50));
    expect(b.getSnapshot().solves).toHaveLength(0);
    b.resume();
    await vi.waitFor(() => expect(b.getSnapshot().solves).toHaveLength(1));
  });
});

describe("SolveWal", () => {
  it("handles corrupt and missing storage", () => {
    const storage = new MemoryStorage();
    storage.setItem(S_WAL_KEY, "{broken");
    expect(new SolveWal(storage).read()).toEqual({ solves: [], nInvalid: 1 });
    storage.setItem(S_WAL_KEY, "{}");
    expect(new SolveWal(storage).read()).toEqual({ solves: [], nInvalid: 1 });
    storage.setItem(S_WAL_KEY, JSON.stringify([{ id: "x" }]));
    expect(new SolveWal(storage).read().nInvalid).toBe(1);
    const noStorage = new SolveWal(null);
    expect(noStorage.read()).toEqual({ solves: [], nInvalid: 0 });
    expect(noStorage.put([])).toBe(false);
    noStorage.remove([]);
    noStorage.clear();
  });
});

describe("error paths", () => {
  it("addSolve before init has no session", async () => {
    const { store } = setup();
    expect(await store.addSolve(input)).toBeNull();
  });

  it("works with default dependencies", async () => {
    const db = new TimeroniDb(`defaults-${++nDb}`);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const store = new DataStore({ db, wal: new SolveWal(null) });
    await store.init();
    vi.spyOn(db.solves, "bulkPut").mockRejectedValueOnce("plain failure");
    const result = await store.addSolve(input);
    expect(result?.bSaved).toBe(false);
    expect(store.getSnapshot().sWriteError).toBe("Saving a solve failed: plain failure");
    await vi.waitFor(() => expect(store.getSnapshot().pending).toHaveLength(0), { timeout: 3000 });
    const session = await store.createSession({ name: "Two", event: "333", type: "standard" });
    await store.setActiveSession(session?.id ?? "");
    expect(store.getSnapshot().activeSession?.id).toBe(session?.id);
  });

  it("names typed errors and reports batch failures once per retry cycle", async () => {
    const { store, db, aScheduled } = await ready();
    const a = (await store.addSolve(input))?.solve as Solve;
    const b = (await store.addSolve(input))?.solve as Solve;
    const error = new Error("quota");
    error.name = "QuotaExceededError";
    const spy = vi.spyOn(db.solves, "bulkPut").mockRejectedValue(error);
    await store.deleteSolves([a.id, b.id]);
    expect(store.getSnapshot().sWriteError).toBe("Saving 2 solves failed: QuotaExceededError: quota");
    await store.setPenalty(a.id, "plus2");
    // A retry is already scheduled; no second timer.
    expect(aScheduled).toHaveLength(1);
    spy.mockRestore();
    aScheduled[0]?.fn();
    await vi.waitFor(() => expect(store.getSnapshot().pending).toHaveLength(0));
    expect(store.getSnapshot().deletedSolves.find((s) => s.id === a.id)?.penalty).toBe("plus2");
  });

  it("iOS lost the database connection: saves and reads work again without a reload", async () => {
    const { store, db, aScheduled } = await ready();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const sId = store.getSnapshot().activeSession?.id ?? "";
    const factory = (db as unknown as { _deps: { indexedDB: IDBFactory } })._deps.indexedDB;
    const sLost = "Connection to Indexed Database server lost. Refresh the page to try again";
    const open = vi.spyOn(factory, "open").mockImplementation(() => {
      const request = {} as IDBOpenDBRequest;
      setTimeout(() => {
        Object.assign(request, { error: new DOMException(sLost, "UnknownError") });
        request.onerror?.({ target: request, preventDefault: () => undefined, stopPropagation: () => undefined } as unknown as Event);
      }, 0);
      return request;
    });
    // What Safari does: the connection closes by itself.
    db.backendDB().onclose?.(new Event("close"));
    expect((await store.addSolve(input))?.bSaved).toBe(false);
    expect(store.getSnapshot().sWriteError).toContain("OpenFailedError: UnknownError Connection to Indexed Database server lost.");
    // Safari has its database back: the read waits for it, the retry saves the solve.
    open.mockRestore();
    expect(await store.getSessionSolves(sId)).toHaveLength(0);
    aScheduled[0]?.fn();
    await vi.waitFor(() => expect(store.getSnapshot().pending).toHaveLength(0));
    expect(await store.getSessionSolves(sId)).toHaveLength(1);
    expect(store.getSnapshot().sWriteError).toBeNull();
  });

  it("reports failed session writes without applying them", async () => {
    const { store, db } = await ready();
    expect(await store.createSession({ name: "   ", event: "333", type: "standard" })).toBeNull();
    expect(store.getSnapshot().sWriteError).toContain("Creating the session failed");
    expect(await store.updateSession("nope", { name: "x" })).toBe(false);
    const sId = store.getSnapshot().activeSession?.id ?? "";
    expect(await store.restoreSession(sId)).toBe(false);
    vi.spyOn(db.sessions, "bulkPut").mockRejectedValueOnce(new Error("readonly"));
    expect(await store.updateSession(sId, { name: "Renamed" })).toBe(false);
    expect(store.getSnapshot().activeSession?.name).toBe("Session 1");
    expect(store.getSnapshot().sWriteError).toBe("Updating the session failed: readonly");
  });

  it("reports a session that cannot be loaded", async () => {
    const { store, db } = await ready();
    const other = await store.createSession({ name: "Other", event: "333", type: "standard" });
    vi.spyOn(db.solves, "where").mockImplementationOnce(() => {
      throw new Error("read failed");
    });
    await store.setActiveSession(other?.id ?? "");
    expect(store.getSnapshot().sWriteError).toBe("Loading the session failed: read failed");
    await store.setActiveSession("unknown");
    expect(store.getSnapshot().activeSession?.id).toBe(other?.id);
  });

  it("quarantines invalid sessions and logs each record only once", async () => {
    const first = await ready();
    await first.db.sessions.put({ id: "bad", name: "" } as never);
    first.db.close();
    const second = setup({ channel: null }, first.sDbName);
    await second.store.init();
    expect(second.store.getSnapshot().quarantine).toEqual([expect.objectContaining({ sTable: "sessions", sId: "bad" })]);
    const nLogged = (await second.store.getErrorLog()).filter((e) => e.message.includes("record bad")).length;
    expect(nLogged).toBe(1);
  });

  it("logs unreadable write-ahead log entries", async () => {
    const ctx = setup();
    ctx.storage.setItem(S_WAL_KEY, JSON.stringify([{ id: "broken" }]));
    await ctx.store.init();
    await vi.waitFor(async () =>
      expect((await ctx.store.getErrorLog()).some((e) => e.message.includes("unreadable entries"))).toBe(true),
    );
  });

  it("keeps the error log in memory when the database fails", async () => {
    const { store, db } = await ready();
    vi.spyOn(db, "transaction").mockRejectedValueOnce(new Error("log write failed"));
    store.logError("test", "kept in memory");
    vi.spyOn(db.errorLog, "orderBy").mockImplementationOnce(() => {
      throw new Error("log read failed");
    });
    expect((await store.getErrorLog())[0]?.message).toBe("kept in memory");
  });

  it("reloads on remote changes immediately when not paused and reports reload failures", async () => {
    const sChannel = `reload-${++nDb}`;
    const a = setup({ channel: new BroadcastChannel(sChannel) });
    await a.store.init();
    const db2 = new TimeroniDb(a.sDbName);
    const b = new DataStore({ db: db2, wal: new SolveWal(new MemoryStorage()), channel: new BroadcastChannel(sChannel) });
    await b.init();
    await a.store.addSolve(input);
    await vi.waitFor(() => expect(b.getSnapshot().solves).toHaveLength(1));
    vi.spyOn(db2.sessions, "toArray").mockRejectedValueOnce(new Error("gone"));
    await a.store.addSolve(input);
    await vi.waitFor(() => expect(b.getSnapshot().sWriteError).toBe("Reloading data failed: gone"));
    b.resume();
  });
});

describe("more session and quarantine cases", () => {
  it("deleting a non-active session keeps the active one; multiphase defaults to 2 phases", async () => {
    const { store } = await ready();
    const sActive = store.getSnapshot().activeSession?.id;
    const mp = await store.createSession({ name: "MP", event: "333bf", type: "multiphase" });
    expect(mp?.nPhases).toBe(2);
    expect(await store.deleteSession(mp?.id ?? "")).toBe(true);
    expect(store.getSnapshot().activeSession?.id).toBe(sActive);
  });

  it("returns null when creating a session cannot be stored", async () => {
    const { store, db } = await ready();
    vi.spyOn(db.sessions, "bulkPut").mockRejectedValueOnce(new Error("nope"));
    expect(await store.createSession({ name: "X", event: "333", type: "standard" })).toBeNull();
    expect(store.getSnapshot().sessions).toHaveLength(1);
  });

  it("quarantines records without a string id and logs repeats only once", async () => {
    const sChannel = `q-${++nDb}`;
    const a = setup({ channel: new BroadcastChannel(sChannel) });
    await a.store.init();
    await a.db.sessions.put({ id: 5 } as never);
    const b = new DataStore({ db: new TimeroniDb(a.sDbName), wal: new SolveWal(null), channel: new BroadcastChannel(sChannel) });
    await b.init();
    expect(b.getSnapshot().quarantine).toEqual([expect.objectContaining({ sTable: "sessions", sId: null })]);
    await a.store.addSolve(input);
    await vi.waitFor(() => expect(b.getSnapshot().solves).toHaveLength(1));
    const aLog = await b.getErrorLog();
    expect(aLog.filter((e) => e.message.includes("(no id)"))).toHaveLength(1);
  });

  it("retryPending without pending changes does nothing", async () => {
    const { store } = await ready();
    const before = store.getSnapshot();
    store.retryPending();
    await new Promise((r) => setTimeout(r, 10));
    expect(store.getSnapshot()).toBe(before);
  });
});

describe("concurrent adds", () => {
  it("comp sim rounds stay at 5 solves when adds overlap", async () => {
    const { store } = await ready();
    const cs = await store.createSession({ name: "Comp", event: "333", type: "compsim" });
    await store.setActiveSession(cs?.id ?? "");
    await Promise.all(Array.from({ length: 7 }, () => store.addSolve(input)));
    const mCounts = new Map<string, number>();
    for (const s of store.getSnapshot().solves) mCounts.set(s.roundId ?? "", (mCounts.get(s.roundId ?? "") ?? 0) + 1);
    expect([...mCounts.values()].sort()).toEqual([2, 5]);
  });

  it("pending solves count for the current round", async () => {
    const { store, db } = await ready();
    const cs = await store.createSession({ name: "Comp", event: "333", type: "compsim" });
    await store.setActiveSession(cs?.id ?? "");
    vi.spyOn(db.solves, "bulkPut").mockRejectedValueOnce(new Error("x"));
    const first = (await store.addSolve(input))?.solve;
    const second = (await store.addSolve(input))?.solve;
    expect(second?.roundId).toBe(first?.roundId);
  });
});

describe("solves across sessions", () => {
  it("reads solves since a moment from the active and other sessions, skipping deleted ones", async () => {
    const { store, db } = await ready();
    const first = store.getSnapshot().activeSession;
    const a = (await store.addSolve(input))?.solve as Solve;
    const b = (await store.addSolve({ ...input, timeMs: 9000 }))?.solve as Solve;
    await store.deleteSolves([a.id]);
    const other = await store.createSession({ name: "Other", event: "222", type: "standard" });
    await store.setActiveSession(other?.id ?? "");
    const c = (await store.addSolve(input))?.solve as Solve;
    const gone = await store.createSession({ name: "Gone", event: "333", type: "standard" });
    await store.setActiveSession(gone?.id ?? "");
    await store.addSolve(input);
    await store.setActiveSession(other?.id ?? "");
    await store.deleteSession(gone?.id ?? "");
    await db.solves.put({ ...b, id: "broken", timeMs: -5 } as Solve);

    const aIds = [first?.id ?? "", other?.id ?? "", gone?.id ?? "", "missing", first?.id ?? ""];
    expect((await store.getSolvesSince(aIds, 0)).map((s) => s.id).sort()).toEqual([b.id, c.id].sort());
    expect((await store.getSolvesSince(aIds, c.createdAt)).map((s) => s.id)).toEqual([c.id]);
    expect((await store.getAllSolves()).map((s) => s.id).sort()).toEqual([b.id, c.id].sort());
  });
});

describe("overlapping edits", () => {
  it("a second edit before the first is saved keeps both", async () => {
    const { store, db } = await ready();
    const a = (await store.addSolve(input))?.solve as Solve;
    await Promise.all([store.setPenalty(a.id, "plus2"), store.setComment(a.id, "lucky")]);
    expect(store.getSnapshot().solves[0]).toMatchObject({ penalty: "plus2", comment: "lucky" });
    expect(await db.solves.get(a.id)).toMatchObject({ penalty: "plus2", comment: "lucky" });
  });

  it("a failed write is not retried over a newer edit", async () => {
    const { store, db, aScheduled } = await ready();
    const a = (await store.addSolve(input))?.solve as Solve;
    vi.spyOn(db, "transaction").mockRejectedValueOnce(new Error("disk full"));
    await Promise.all([store.setPenalty(a.id, "dnf"), store.setPenalty(a.id, "plus2")]);
    expect(store.getSnapshot().pending).toHaveLength(0);
    for (const { fn } of aScheduled) fn();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect((await db.solves.get(a.id))?.penalty).toBe("plus2");
  });

  it("sets one penalty for many solves in one step", async () => {
    const { store } = await ready();
    const aIds: string[] = [];
    for (let i = 0; i < 3; i++) aIds.push(((await store.addSolve(input))?.solve as Solve).id);
    const listener = vi.fn();
    store.subscribe(listener);
    expect(await store.setPenalties(aIds, "dnf")).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().solves.every((s) => s.penalty === "dnf")).toBe(true);
  });
});

/** A store that listens to another tab's messages. */
async function withChannel() {
  const channel = Object.assign(new EventTarget(), { postMessage: () => undefined });
  const ctx = await ready({ channel: channel as unknown as BroadcastChannel });
  return { ...ctx, channel };
}

describe("start-up with a large session", () => {
  /** A store whose active session holds nExtra + 1 solves, reopened on the same database (not yet initialised). */
  async function largeSession(nExtra: number) {
    const first = await ready();
    const saved = await first.store.addSolve(input);
    if (!saved) throw new Error("no solve");
    const aRows: Solve[] = Array.from({ length: nExtra }, (_, i) => ({
      ...saved.solve,
      id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      timeMs: 10_000 + i,
      createdAt: saved.solve.createdAt - (i + 1) * 1000,
      updatedAt: saved.solve.createdAt - (i + 1) * 1000,
    }));
    await first.db.solves.bulkPut(aRows);
    first.db.close();
    const sActive = saved.solve.sessionId;
    const second = setup({ readActiveSessionId: () => sActive }, first.sDbName);
    return { ...second, newest: saved.solve };
  }

  it("shows the newest solves first, then all of them", async () => {
    const { store, newest } = await largeSession(N_FIRST_SOLVES + 50);
    const aSeen: { nSolves: number; bComplete: boolean; status: string }[] = [];
    store.subscribe(() => {
      const snap = store.getSnapshot();
      aSeen.push({ nSolves: snap.solves.length, bComplete: snap.bSolvesComplete, status: snap.status });
    });
    await store.init();
    const firstReady = aSeen.find((s) => s.status === "ready");
    expect(firstReady).toEqual({ nSolves: N_FIRST_SOLVES, bComplete: false, status: "ready" });
    const snap = store.getSnapshot();
    expect(snap.bSolvesComplete).toBe(true);
    expect(snap.solves).toHaveLength(N_FIRST_SOLVES + 51);
    expect(snap.solves[0]?.id).toBe(newest.id);
    // Counts and goals read the database while the session is incomplete; afterwards memory.
    expect((await store.getSolveCounts())[newest.sessionId]).toBe(N_FIRST_SOLVES + 51);
  });

  it("switching to a large session shows its newest solves first; the counts stay right", async () => {
    const { store, newest } = await largeSession(N_FIRST_SOLVES + 5);
    await store.init();
    const other = await store.createSession({ name: "Other", event: "333", type: "standard" });
    await store.setActiveSession(other?.id ?? "");
    expect((await store.getSolveCounts())[newest.sessionId]).toBe(N_FIRST_SOLVES + 6);
    const aSeen: [string | undefined, number, boolean][] = [];
    store.subscribe(() => {
      const snap = store.getSnapshot();
      aSeen.push([snap.activeSession?.id, snap.solves.length, snap.bSolvesComplete]);
    });
    await store.setActiveSession(newest.sessionId);
    expect(aSeen).toEqual([
      [newest.sessionId, N_FIRST_SOLVES, false],
      [newest.sessionId, N_FIRST_SOLVES + 6, true],
    ]);
    // A delete, then another session: the remembered count must not be the old one.
    await store.deleteSolves([newest.id]);
    await store.addSolve({ ...input }, other?.id);
    await store.setActiveSession(other?.id ?? "");
    expect(await store.getSolveCounts()).toEqual({ [newest.sessionId]: N_FIRST_SOLVES + 5, [other?.id ?? ""]: 1 });
    // Two quick switches: the last one wins.
    await Promise.all([store.setActiveSession(newest.sessionId), store.setActiveSession(other?.id ?? "")]);
    expect(store.getSnapshot().activeSession?.id).toBe(other?.id);
    expect(store.getSnapshot().solves).toHaveLength(1);
  });

  it("is complete at once for a small session", async () => {
    const { store } = await largeSession(10);
    const aComplete: boolean[] = [];
    store.subscribe(() => aComplete.push(store.getSnapshot().bSolvesComplete));
    await store.init();
    expect(aComplete.length).toBeGreaterThan(0);
    expect(aComplete.every(Boolean)).toBe(true);
    expect(store.getSnapshot().solves).toHaveLength(11);
  });

  it("keeps a solve saved while the rest is still loading", async () => {
    const { store } = await largeSession(N_FIRST_SOLVES + 5);
    let added: Promise<unknown> | null = null;
    store.subscribe(() => {
      if (!added && store.getSnapshot().status === "ready" && !store.getSnapshot().bSolvesComplete) added = store.addSolve({ ...input, timeMs: 7777 });
    });
    await store.init();
    await added;
    const snap = store.getSnapshot();
    expect(snap.bSolvesComplete).toBe(true);
    expect(snap.solves).toHaveLength(N_FIRST_SOLVES + 7);
    expect(snap.solves.some((s) => s.timeMs === 7777)).toBe(true);
  });

  it("keeps a solve and an edit saved while the whole session is read again (sync, other tab)", async () => {
    const { store, db, channel } = await withChannel();
    const a = (await store.addSolve(input))?.solve as Solve;
    // The read starts before the writes, and its rows arrive after them.
    const aStale = await db.solves.toArray();
    const sEditedId = a.id;
    const { added, edited } = await new Promise<{ added: Promise<unknown>; edited: Promise<unknown> }>((resolve) => {
      const real = db.transaction.bind(db) as (...a: unknown[]) => Promise<unknown>;
      const spy = vi.spyOn(db, "transaction").mockImplementation(((...a: unknown[]) => {
        if (a[0] !== "r") return real(...a);
        spy.mockRestore();
        const writes = { added: store.addSolve({ ...input, timeMs: 7777 }), edited: store.setPenalty(sEditedId, "plus2") };
        resolve(writes);
        return Promise.all([writes.added, writes.edited]).then(() => aStale);
      }) as never);
      channel.dispatchEvent(new MessageEvent("message", { data: { type: "changed" } }));
    });
    await Promise.all([added, edited]);
    await vi.waitFor(() => expect(store.getSnapshot().solves).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const aNow = store.getSnapshot().solves;
    expect(aNow.map((s) => s.timeMs).sort()).toEqual([12340, 7777].sort());
    expect(aNow.find((s) => s.id === a.id)?.penalty).toBe("plus2");
  });

  it("reads large sessions in pages, also when many solves share one time", async () => {
    const { store, db, newest } = await largeSession(300);
    const nSame = 5;
    // An import without times: more solves at the same moment than fit in one page.
    const aSame = Array.from({ length: N_READ_ROWS * 2 + 500 }, (_, i) => ({ ...newest, id: `10000000-0000-4000-8000-${String(i).padStart(12, "0")}`, createdAt: nSame }));
    await db.open();
    await db.solves.bulkPut(aSame);
    await store.init();
    const nAll = N_READ_ROWS * 2 + 801;
    expect(store.getSnapshot().solves).toHaveLength(nAll);
    const aRead = await store.getSessionSolves(newest.sessionId);
    expect(new Set(aRead.map((s) => s.id)).size).toBe(nAll);
    expect(aRead.every((s, i) => i === 0 || (aRead[i - 1] as Solve).createdAt <= s.createdAt)).toBe(true);
  });

  it("counts today's solves from the database while incomplete", async () => {
    const { store, newest } = await largeSession(N_FIRST_SOLVES + 5);
    let counted: Promise<Solve[]> | null = null;
    let counts: Promise<Record<string, number>> | null = null;
    store.subscribe(() => {
      if (!counted && store.getSnapshot().status === "ready" && !store.getSnapshot().bSolvesComplete) {
        counted = store.getSolvesSince([newest.sessionId], 0);
        counts = store.getSolveCounts();
      }
    });
    await store.init();
    expect(await counted).toHaveLength(N_FIRST_SOLVES + 6);
    expect((await counts)?.[newest.sessionId]).toBe(N_FIRST_SOLVES + 6);
  });

  it("a session opened while loading wins over the first session's late read", async () => {
    const { store, newest } = await largeSession(N_FIRST_SOLVES + 5);
    let switched: Promise<void> | null = null;
    let sOther = "";
    store.subscribe(() => {
      if (switched || store.getSnapshot().status !== "ready" || store.getSnapshot().bSolvesComplete) return;
      switched = store.createSession({ name: "Other", event: "333", type: "standard" }).then(async (session) => {
        if (!session) throw new Error("no session");
        sOther = session.id;
        await store.setActiveSession(session.id);
      });
    });
    await store.init();
    await switched;
    const snap = store.getSnapshot();
    expect(snap.activeSession?.id).toBe(sOther);
    expect(sOther).not.toBe(newest.sessionId);
    expect(snap.solves).toHaveLength(0);
    expect(snap.bSolvesComplete).toBe(true);
  });
});
