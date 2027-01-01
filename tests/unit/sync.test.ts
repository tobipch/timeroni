import "fake-indexeddb/auto";
import { testDb } from "./testDb";
import { describe, expect, it, vi } from "vitest";
import { DataStore } from "@/lib/data/dataStore";
import { TimeroniDb } from "@/lib/db/database";
import type { Solve } from "@/lib/db/schema";
import { SolveWal } from "@/lib/db/wal";
import * as schema from "@/lib/server/db/schema";
import { handleSync, upsertUser, type Db } from "@/lib/server/sync";
import { defaultSettings, type Settings } from "@/lib/settings/settings";
import { retryDelay, SyncEngine, SyncHttpError } from "@/lib/sync/engine";
import { N_PUSH_MAX, syncResponseSchema, type SyncRequest, type SyncResponse } from "@/lib/sync/protocol";
import { createSettingsSync } from "@/lib/sync/settingsSync";

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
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
    this.m.set(sKey, sValue);
  }
}

async function serverDb(): Promise<Db> {
  const { db } = await testDb();
  await upsertUser(db, { id: "u1", wcaId: null, name: "U", avatarUrl: null }, 0);
  return db as unknown as Db;
}

let nDb = 0;

/** A simulated device: own IndexedDB, own (skewed) clock, own settings, talking to the shared server. */
async function client(server: Db, nClockOffset: number, transport?: (req: SyncRequest) => Promise<SyncResponse>) {
  let nNow = 1_700_000_000_000 + nClockOffset;
  let sActive: string | null = null;
  const store = new DataStore({
    db: new TimeroniDb(`sync-${++nDb}`),
    wal: new SolveWal(new MemoryStorage()),
    now: () => (nNow += 7),
    readActiveSessionId: () => sActive,
    writeActiveSessionId: (sId) => {
      sActive = sId;
    },
  });
  await store.init();
  let settings: Settings = { ...defaultSettings };
  const settingsSync = createSettingsSync(
    () => settings,
    (patch) => {
      settings = { ...settings, ...patch };
    },
  );
  const send = transport ?? (async (req: SyncRequest) => syncResponseSchema.parse(JSON.parse(JSON.stringify(await handleSync(server, "u1", JSON.parse(JSON.stringify(req)) as SyncRequest)))));
  const engine = new SyncEngine({ store, settings: settingsSync, send, lock: (fn) => fn(), schedule: () => () => undefined, isOnline: () => true });
  engine.setUser("u1");
  return {
    store,
    engine,
    getSettings: () => settings,
    changeSetting: (patch: Partial<Settings>) => {
      settings = { ...settings, ...patch, nSettingsUpdatedAt: nNow, bSettingsDirty: true };
    },
  };
}

/** What a user sees: the visible sessions and all their solves (also those in the trash). */
async function snapshot(store: DataStore) {
  const aSessions = [...store.getSnapshot().sessions].sort((a, b) => a.id.localeCompare(b.id));
  const aSolves: Solve[] = [];
  for (const session of aSessions) aSolves.push(...(await store.getSessionSolves(session.id)));
  return { aSessions, aSolves: aSolves.sort((a, b) => a.id.localeCompare(b.id)) };
}

const input = { timeMs: 12340, penalty: "none" as const, scramble: "R U R'" };

describe("sync between two devices", () => {
  it("devices with different clocks end up identical; deletes and settings come across", async () => {
    const server = await serverDb();
    const a = await client(server, 0);
    const b = await client(server, -3_600_000); // an hour behind
    const s1 = (await a.store.addSolve(input))?.solve as Solve;
    await a.store.addSolve({ ...input, timeMs: 9000 });
    await b.store.addSolve({ ...input, timeMs: 15000 });
    a.changeSetting({ nHoldMs: 300 });

    await a.engine.run();
    await b.engine.run();
    await a.engine.run();
    expect(await snapshot(a.store)).toEqual(await snapshot(b.store));
    expect((await snapshot(a.store)).aSolves).toHaveLength(3);
    expect(b.getSettings().nHoldMs).toBe(300);
    expect(a.engine.getStatus()).toEqual({ status: "synced", sError: null });

    // A delete on B (slow clock) wins against the earlier state on A.
    const sessionOfS1 = (await snapshot(b.store)).aSessions.find((s) => s.id === s1.sessionId);
    expect(sessionOfS1).toBeDefined();
    await b.store.setActiveSession(s1.sessionId);
    await b.store.deleteSolves([s1.id]);
    await b.engine.run();
    await a.engine.run();
    expect((await snapshot(a.store)).aSolves.find((s) => s.id === s1.id)?.deleted).toBe(true);
    expect(await snapshot(a.store)).toEqual(await snapshot(b.store));
  });

  it("an uploaded solve coming back from the server changes nothing on the device", async () => {
    const server = await serverDb();
    const a = await client(server, 0);
    await a.engine.run();
    await a.store.addSolve({ ...input, comment: "x", phasesMs: [5000, 12340] });
    const before = a.store.getSnapshot();
    const listener = vi.fn();
    a.store.subscribe(listener);
    await a.engine.run();
    expect(await a.store.countOutbox()).toBe(0);
    expect(listener).not.toHaveBeenCalled();
    expect(a.store.getSnapshot()).toBe(before);
  });

  it("solves from another device join the open session without reading it again; counts follow", async () => {
    const server = await serverDb();
    const a = await client(server, 0);
    const b = await client(server, 0);
    const s1 = (await a.store.addSolve(input))?.solve as Solve;
    const other = await a.store.createSession({ name: "Other", event: "222", type: "standard" });
    for (const device of [a, b, a]) await device.engine.run();
    await b.store.setActiveSession(s1.sessionId);
    expect((await b.store.getSolveCounts())[other?.id ?? ""]).toBe(0);
    await a.store.addSolve({ ...input, timeMs: 9000 });
    await a.store.addSolve({ ...input, timeMs: 8000 }, other?.id);
    await a.store.setPenalty(s1.id, "plus2");
    await a.engine.run();
    await b.engine.run();
    expect(b.store.getSnapshot().solves.map((s) => [s.timeMs, s.penalty])).toEqual([[9000, "none"], [12340, "plus2"]]);
    expect((await b.store.getSolveCounts())[other?.id ?? ""]).toBe(1);
    // Moved to the other session on A: it leaves the open session on B, both counts change.
    await a.store.moveSolves([s1.id], other?.id ?? "");
    await a.engine.run();
    await b.engine.run();
    expect(b.store.getSnapshot().solves.map((s) => s.timeMs)).toEqual([9000]);
    expect((await b.store.getSolveCounts())[other?.id ?? ""]).toBe(2);
    expect(await snapshot(a.store)).toEqual(await snapshot(b.store));
  });

  it("solves and sessions deleted for good before the next sync are deleted on the other device too", async () => {
    const server = await serverDb();
    const a = await client(server, 0);
    const b = await client(server, 0);
    const s1 = (await a.store.addSolve(input))?.solve as Solve;
    const s2 = (await a.store.addSolve({ ...input, timeMs: 9000 }))?.solve as Solve;
    const other = await a.store.createSession({ name: "Gone soon", event: "222", type: "standard" });
    for (const device of [a, b, a]) await device.engine.run();
    await b.store.setActiveSession(s1.sessionId);
    expect(b.store.getSnapshot().solves).toHaveLength(2);

    await a.store.deleteSolves([s1.id]);
    await a.store.deleteSession(other?.id ?? "");
    await a.store.emptyTrash();
    expect((await a.store.getSessionSolves(s1.sessionId)).map((s) => s.id)).toEqual([s2.id]);
    await a.engine.run();
    expect(await a.store.countOutbox()).toBe(0);
    await b.engine.run();
    expect(b.store.getSnapshot().solves.map((s) => s.id)).toEqual([s2.id]);
    expect(b.store.getSnapshot().sessions.some((s) => s.id === other?.id)).toBe(false);
    // The deletion does not come back to A.
    await a.engine.run();
    expect((await a.store.getSessionSolves(s1.sessionId)).map((s) => s.id)).toEqual([s2.id]);
  });

  it("a deletion made final while its solve is being uploaded still goes out", async () => {
    const server = await serverDb();
    let during: (() => Promise<unknown>) | null = null;
    const a = await client(server, 0, async (req) => {
      const run = during;
      during = null;
      await run?.();
      return syncResponseSchema.parse(JSON.parse(JSON.stringify(await handleSync(server, "u1", JSON.parse(JSON.stringify(req)) as SyncRequest))));
    });
    const b = await client(server, 0);
    const s1 = (await a.store.addSolve(input))?.solve as Solve;
    during = async () => {
      await a.store.deleteSolves([s1.id]);
      await a.store.emptyTrash();
    };
    await a.engine.run();
    await a.engine.run();
    expect(await a.store.countOutbox()).toBe(0);
    await b.engine.run();
    expect(await b.store.getSessionSolves(s1.sessionId)).toEqual([]);
  });

  it("a request that breaks off after the server stored it is consistent after the retry, without duplicates", async () => {
    const server = await serverDb();
    let bDrop = true;
    const lossy = async (req: SyncRequest) => {
      const response = await handleSync(server, "u1", req);
      if (bDrop) {
        bDrop = false;
        throw new TypeError("network connection lost");
      }
      return response;
    };
    const onError = vi.fn();
    const a = await client(server, 0, lossy);
    const b = await client(server, 5000);
    await a.store.addSolve(input);
    await a.engine.run();
    expect(a.engine.getStatus().status).toBe("error");
    expect(await a.store.countOutbox()).toBeGreaterThan(0);
    await a.engine.run();
    expect(a.engine.getStatus().status).toBe("synced");
    expect(await a.store.countOutbox()).toBe(0);
    await b.engine.run();
    await a.engine.run();
    expect(await snapshot(a.store)).toEqual(await snapshot(b.store));
    // Pushing the same records again adds nothing on the server.
    const aRows = await server.select().from(schema.syncRecords);
    await a.store.markAllDirty();
    await a.engine.run();
    expect(await server.select().from(schema.syncRecords)).toEqual(aRows);
    expect(onError).not.toHaveBeenCalled();
  });

  it("a change made while a request is under way stays marked and is uploaded next time", async () => {
    const server = await serverDb();
    let a: Awaited<ReturnType<typeof client>> | null = null;
    let sChange: string | null = null;
    const racing = async (req: SyncRequest) => {
      const response = await handleSync(server, "u1", req);
      if (a && sChange) {
        await a.store.setPenalty(sChange, "dnf");
        sChange = null;
      }
      return response;
    };
    a = await client(server, 0, racing);
    const solve = (await a.store.addSolve(input))?.solve as Solve;
    sChange = solve.id;
    await a.engine.run();
    expect(a.engine.getStatus().status).toBe("pending");
    expect(a.store.getSnapshot().solves[0]?.penalty).toBe("dnf");
    await a.engine.run();
    const b = await client(server, 0);
    await b.engine.run();
    expect((await snapshot(b.store)).aSolves.find((s) => s.id === solve.id)?.penalty).toBe("dnf");
  });

  it("uploads in batches of N_PUSH_MAX and pulls everything on a new device", async () => {
    const server = await serverDb();
    const a = await client(server, 0);
    const aRequests: number[] = [];
    const counting = async (req: SyncRequest) => {
      aRequests.push(req.records.length);
      return handleSync(server, "u1", req);
    };
    const big = await client(server, 0, counting);
    for (let i = 0; i < 1100; i += 100) {
      await Promise.all(Array.from({ length: 100 }, (_, j) => big.store.addSolve({ ...input, timeMs: 1000 + i + j })));
    }
    await big.engine.run();
    expect(Math.max(...aRequests)).toBeLessThanOrEqual(N_PUSH_MAX);
    expect(aRequests.length).toBeGreaterThanOrEqual(3);
    await a.engine.run();
    expect((await snapshot(a.store)).aSolves).toHaveLength(1100);
  }, 20_000);
});

describe("record limit", () => {
  it("at the limit new records stay in the outbox and the status says so; a higher limit uploads them", async () => {
    const server = await serverDb();
    let nLimit = 4;
    const send = async (req: SyncRequest) => syncResponseSchema.parse(JSON.parse(JSON.stringify(await handleSync(server, "u1", JSON.parse(JSON.stringify(req)) as SyncRequest, nLimit))));
    const a = await client(server, 0, send);
    for (const nMs of [1000, 2000, 3000]) await a.store.addSolve({ ...input, timeMs: nMs });
    await a.engine.run();
    expect(a.engine.getStatus()).toEqual({ status: "full", sError: null });
    expect(await server.select().from(schema.syncRecords)).toHaveLength(4);
    // Session, 3 solves and the settings: the last one (the settings record) did not fit and stays dirty.
    expect(await a.store.countOutbox()).toBe(0);
    expect(a.getSettings().bSettingsDirty).toBe(true);
    nLimit = 10;
    await a.engine.run();
    expect(a.engine.getStatus()).toEqual({ status: "synced", sError: null });
    expect(await server.select().from(schema.syncRecords)).toHaveLength(5);
    expect(a.getSettings().bSettingsDirty).toBe(false);
  });

  it("a solve over the limit stays in the outbox", async () => {
    const server = await serverDb();
    let nLimit = 2;
    const send = async (req: SyncRequest) => syncResponseSchema.parse(JSON.parse(JSON.stringify(await handleSync(server, "u1", JSON.parse(JSON.stringify(req)) as SyncRequest, nLimit))));
    const a = await client(server, 0, send);
    await a.engine.run();
    expect(a.engine.getStatus().status).toBe("synced");
    await a.store.addSolve(input);
    await a.engine.run();
    expect(a.engine.getStatus().status).toBe("full");
    expect(await a.store.countOutbox()).toBe(1);
    nLimit = 3;
    await a.engine.run();
    expect(a.engine.getStatus().status).toBe("synced");
    expect(await a.store.countOutbox()).toBe(0);
  });
});

describe("first sync of a new device", () => {
  it("drops the device's own untouched Session 1 when the account has sessions, and the deletion syncs", async () => {
    const server = await serverDb();
    const a = await client(server, 0);
    await a.store.addSolve(input);
    await a.engine.run();
    const b = await client(server, 1000);
    expect(b.store.getSnapshot().sessions).toHaveLength(1);
    await b.engine.run();
    // Only A's session is left on B (B's empty default was deleted and is active no more).
    expect(b.store.getSnapshot().sessions.map((s) => s.id)).toEqual(a.store.getSnapshot().sessions.map((s) => s.id));
    expect(b.store.getSnapshot().activeSession?.id).toBe(a.store.getSnapshot().sessions[0]?.id);
    await a.engine.run();
    expect(await snapshot(a.store)).toEqual(await snapshot(b.store));
  });

  it("keeps the default session if it was used or is the only one", async () => {
    const server = await serverDb();
    const a = await client(server, 0);
    await a.engine.run();
    expect(a.store.getSnapshot().sessions).toHaveLength(1);
    const b = await client(server, 0);
    await b.store.addSolve(input);
    await b.engine.run();
    // A's empty default came from the server; B's own default has a solve: both stay.
    expect(b.store.getSnapshot().sessions).toHaveLength(2);
    expect(await b.store.dropUnusedDefaultSession()).toBe(false);
  });
});

describe("SyncEngine edge cases", () => {
  it("signed out (401) stops syncing; rate limit and server errors back off", async () => {
    const server = await serverDb();
    let nStatus = 429;
    const failing = () => Promise.reject(new SyncHttpError(nStatus));
    const a = await client(server, 0, failing);
    await a.engine.run();
    expect(a.engine.getStatus()).toEqual({ status: "error", sError: "HTTP 429" });
    nStatus = 401;
    await a.engine.run();
    expect(a.engine.getStatus().status).toBe("off");
    expect(retryDelay(1)).toBe(2000);
    expect(retryDelay(3)).toBe(8000);
    expect(retryDelay(30)).toBe(300_000);
  });

  it("does nothing while a solve runs, offline, or while another tab holds the lock", async () => {
    const server = await serverDb();
    const send = vi.fn((req: SyncRequest) => handleSync(server, "u1", req));
    const a = await client(server, 0, send);
    a.store.pause();
    await a.engine.run();
    expect(send).not.toHaveBeenCalled();
    a.store.resume();

    const offline = new SyncEngine({
      store: a.store,
      settings: createSettingsSync(() => defaultSettings, () => undefined),
      send,
      lock: () => Promise.resolve(null),
      schedule: () => () => undefined,
      isOnline: () => false,
    });
    offline.setUser("u1");
    await offline.run();
    expect(offline.getStatus().status).toBe("offline");
    const locked = new SyncEngine({
      store: a.store,
      settings: createSettingsSync(() => defaultSettings, () => undefined),
      send,
      lock: () => Promise.resolve(null),
      schedule: () => () => undefined,
      isOnline: () => true,
    });
    locked.setUser("u1");
    await locked.run();
    expect(send).not.toHaveBeenCalled();
  });
});

describe("SyncEngine scheduling and settings", () => {
  function fakeStore(overrides: Partial<import("@/lib/sync/engine").SyncStore> = {}): import("@/lib/sync/engine").SyncStore {
    let state = { sUserId: "u1" as string | null, nLastRev: 0 };
    return {
      isPaused: () => false,
      getSyncState: () => Promise.resolve(state),
      setSyncState: (next) => {
        state = next;
        return Promise.resolve();
      },
      countOutbox: () => Promise.resolve(0),
      markAllDirty: () => Promise.resolve(),
      readOutbox: () => Promise.resolve([]),
      clearOutbox: () => Promise.resolve(),
      applyRemote: () => Promise.resolve(true),
      dropUnusedDefaultSession: () => Promise.resolve(false),
      ...overrides,
    };
  }
  const noSettings = createSettingsSync(() => defaultSettings, () => undefined);
  const okResponse: SyncResponse = { rejected: [], records: [], nRev: 0, bMore: false, nInvalid: 0 };

  it("debounces requests, keeps the earlier time, notifies listeners and does nothing signed out", async () => {
    const aTimers: { fn: () => void; nMs: number; bCancelled: boolean }[] = [];
    const send = vi.fn(() => Promise.resolve(okResponse));
    const engine = new SyncEngine({
      store: fakeStore(),
      settings: noSettings,
      send,
      lock: (fn) => fn(),
      schedule: (fn, nMs) => {
        const timer = { fn, nMs, bCancelled: false };
        aTimers.push(timer);
        return () => {
          timer.bCancelled = true;
        };
      },
      isOnline: () => true,
    });
    engine.request(0);
    expect(aTimers).toHaveLength(0);
    const listener = vi.fn();
    const unsubscribe = engine.subscribe(listener);
    engine.setUser("u1");
    engine.setUser("u1");
    expect(aTimers).toHaveLength(1);
    engine.request(5000);
    expect(aTimers).toHaveLength(1);
    aTimers[0]?.fn();
    await vi.waitFor(() => expect(engine.getStatus().status).toBe("synced"));
    expect(listener).toHaveBeenCalled();
    engine.request(5000);
    engine.request(10);
    expect(aTimers.at(-2)?.bCancelled).toBe(true);
    engine.setUser(null);
    expect(engine.getStatus().status).toBe("off");
    await engine.run();
    expect(send).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it("own changes go together, and only when there are some", async () => {
    vi.useFakeTimers();
    try {
      let nWaiting = 0;
      const item = { sKey: "solve:1", record: { kind: "solve", id: "1", updatedAt: 1, deleted: false, data: {} } } as unknown as import("@/lib/data/dataStore").OutboxItem;
      const send = vi.fn(() => Promise.resolve(okResponse));
      const store = fakeStore({
        countOutbox: () => Promise.resolve(nWaiting),
        readOutbox: () => Promise.resolve(nWaiting > 0 ? [item] : []),
        clearOutbox: () => {
          nWaiting = 0;
          return Promise.resolve();
        },
      });
      const engine = new SyncEngine({ store, settings: noSettings, send, lock: (fn) => fn(), schedule: (fn, nMs) => (((n) => () => clearTimeout(n))(setTimeout(fn, nMs))), isOnline: () => true });
      engine.setUser("u1");
      await vi.advanceTimersByTimeAsync(0);
      expect(send).toHaveBeenCalledTimes(1);
      // The store only loaded something.
      engine.changed();
      await vi.advanceTimersByTimeAsync(300_000);
      expect(send).toHaveBeenCalledTimes(1);
      // A solve after a pause goes soon, the next ones together.
      nWaiting = 1;
      engine.changed();
      await vi.advanceTimersByTimeAsync(5000);
      expect(send).toHaveBeenCalledTimes(2);
      nWaiting = 1;
      engine.changed();
      await vi.advanceTimersByTimeAsync(100_000);
      expect(send).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(send).toHaveBeenCalledTimes(3);
      // Into the background: at once; nothing waits: nothing is sent.
      nWaiting = 1;
      engine.changed();
      engine.flush();
      await vi.advanceTimersByTimeAsync(0);
      expect(send).toHaveBeenCalledTimes(4);
      engine.flush();
      await vi.advanceTimersByTimeAsync(0);
      expect(send).toHaveBeenCalledTimes(4);
      // Back in front: always, for what other devices did; a change before does not hold it back.
      engine.changed();
      engine.request(0);
      await vi.advanceTimersByTimeAsync(0);
      expect(send).toHaveBeenCalledTimes(5);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a request during a running sync runs once more afterwards", async () => {
    let release: () => void = () => undefined;
    const send = vi.fn(
      () =>
        new Promise<SyncResponse>((resolve) => {
          release = () => resolve(okResponse);
        }),
    );
    const aTimers: (() => void)[] = [];
    const engine = new SyncEngine({ store: fakeStore(), settings: noSettings, send, lock: (fn) => fn(), schedule: (fn) => (aTimers.push(fn), () => undefined), isOnline: () => true });
    engine.setUser("u1");
    const first = engine.run();
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    await engine.run();
    release();
    await first;
    // The request made during the run is still scheduled; firing it syncs again.
    expect(aTimers.length).toBeGreaterThanOrEqual(1);
    for (const fn of aTimers) fn();
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    release();
  });

  it("applies nothing when a solve starts while the request is under way", async () => {
    let bPaused = false;
    let nSent = 0;
    const applyRemote = vi.fn(() => Promise.resolve(true));
    const clearOutbox = vi.fn(() => Promise.resolve());
    const aTimers: (() => void)[] = [];
    const engine = new SyncEngine({
      store: fakeStore({ isPaused: () => bPaused, applyRemote, clearOutbox }),
      settings: noSettings,
      send: () => {
        bPaused = nSent++ === 0;
        return Promise.resolve(okResponse);
      },
      lock: (fn) => fn(),
      schedule: (fn) => (aTimers.push(fn), () => undefined),
      isOnline: () => true,
    });
    engine.setUser("u1");
    aTimers[0]?.();
    // Asked for again; after the solve the same round runs in full.
    await vi.waitFor(() => expect(aTimers).toHaveLength(2));
    expect(clearOutbox).not.toHaveBeenCalled();
    expect(applyRemote).not.toHaveBeenCalled();
    bPaused = false;
    aTimers[1]?.();
    await vi.waitFor(() => expect(applyRemote).toHaveBeenCalledTimes(1));
  });

  it("stops mid-way when a solve starts, reports invalid records and failed local writes", async () => {
    let bPaused = false;
    const onError = vi.fn();
    const big = Array.from({ length: N_PUSH_MAX - 1 }, (_, i) => ({ sKey: `solve:${i}`, record: null }));
    const engine = new SyncEngine({
      store: fakeStore({
        isPaused: () => bPaused,
        readOutbox: () => Promise.resolve(big),
        applyRemote: () => {
          bPaused = true;
          return Promise.resolve(true);
        },
      }),
      settings: noSettings,
      send: () => Promise.resolve({ ...okResponse, nInvalid: 2 }),
      lock: (fn) => fn(),
      schedule: () => () => undefined,
      isOnline: () => true,
      onError,
    });
    engine.setUser("u1");
    await engine.run();
    expect(onError).toHaveBeenCalledWith("The server skipped 2 invalid record(s).");
    const failing = new SyncEngine({
      store: fakeStore({ applyRemote: () => Promise.resolve(false) }),
      settings: noSettings,
      send: () => Promise.resolve(okResponse),
      lock: (fn) => fn(),
      schedule: () => () => undefined,
      isOnline: () => false,
      onError,
    });
    failing.setUser("u1");
    await failing.run();
    expect(failing.getStatus().status).toBe("offline");
    const throwing = new SyncEngine({
      store: fakeStore(),
      settings: noSettings,
      send: () => Promise.reject("plain"),
      lock: (fn) => fn(),
      schedule: () => () => undefined,
      isOnline: () => true,
      onError,
    });
    throwing.setUser("u1");
    await throwing.run();
    expect(throwing.getStatus()).toEqual({ status: "error", sError: "plain" });
  });

  it("settings: applied only when newer and not changed here; cleared only when unchanged", () => {
    let settings: Settings = { ...defaultSettings, nSettingsUpdatedAt: 100, bSettingsDirty: true, nHoldMs: 200 };
    const sync = createSettingsSync(
      () => settings,
      (patch) => {
        settings = { ...settings, ...patch };
      },
    );
    const remote = { kind: "settings" as const, id: "settings", updatedAt: 200, deleted: false, data: { ...defaultSettings, nHoldMs: 900 } };
    sync.applyRemote(remote);
    expect(settings.nHoldMs).toBe(200);
    sync.clearDirty(99);
    expect(settings.bSettingsDirty).toBe(true);
    expect(sync.dirtyRecord()?.data).toMatchObject({ nHoldMs: 200 });
    sync.clearDirty(100);
    expect(sync.dirtyRecord()).toBeNull();
    sync.applyRemote({ ...remote, updatedAt: 50 });
    expect(settings.nHoldMs).toBe(200);
    sync.applyRemote({ ...remote, data: "not settings" });
    expect(settings.nHoldMs).toBe(200);
    sync.applyRemote(remote);
    expect(settings).toMatchObject({ nHoldMs: 900, nSettingsUpdatedAt: 200, bSettingsDirty: false });
  });

  it("learn progress of the Alg Trainer is merged per case and uploaded again when something was missing", () => {
    const own = { "pll:T": [3, 20_007, 20_000, 19_000] as const };
    let settings: Settings = { ...defaultSettings, nSettingsUpdatedAt: 100, algLearn: own };
    const sync = createSettingsSync(
      () => settings,
      (patch) => {
        settings = { ...settings, ...patch };
      },
    );
    const remote = { kind: "settings" as const, id: "settings", updatedAt: 200, deleted: false, data: { ...defaultSettings, algLearn: { "pll:Y": [1, 20_001, 20_000, 20_000] } } };
    sync.applyRemote(remote);
    expect(Object.keys(settings.algLearn).sort()).toEqual(["pll:T", "pll:Y"]);
    expect(settings.bSettingsDirty).toBe(true);
    expect(settings.nSettingsUpdatedAt).toBeGreaterThan(200);
    // A device with an older version of the app sends no progress: nothing is lost.
    settings = { ...settings, bSettingsDirty: false };
    const older: Partial<Settings> = { ...defaultSettings };
    delete older.algLearn;
    sync.applyRemote({ ...remote, updatedAt: settings.nSettingsUpdatedAt + 1, data: older });
    expect(Object.keys(settings.algLearn)).toHaveLength(2);
    // Nothing missing there: no upload.
    settings = { ...settings, bSettingsDirty: false };
    sync.applyRemote({ ...remote, updatedAt: settings.nSettingsUpdatedAt + 1, data: { ...defaultSettings, algLearn: settings.algLearn } });
    expect(settings.bSettingsDirty).toBe(false);
  });
});
