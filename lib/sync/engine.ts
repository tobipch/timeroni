import type { OutboxItem, SyncState } from "@/lib/data/dataStore";
import { expandRecord, N_PROTOCOL_VERSION, N_PUSH_MAX, type SyncRequest, type SyncResponse, type WireRecord } from "./protocol";

/** What the sync shows (spec: synced / pending / offline / error; "off" = not signed in; "full" = record limit reached). */
export type SyncStatus = "off" | "syncing" | "synced" | "pending" | "offline" | "error" | "full";

export interface SyncStore {
  isPaused(): boolean;
  getSyncState(): Promise<SyncState>;
  setSyncState(state: SyncState): Promise<void>;
  countOutbox(): Promise<number>;
  markAllDirty(): Promise<void>;
  readOutbox(nMax: number): Promise<OutboxItem[]>;
  clearOutbox(aSent: readonly OutboxItem[]): Promise<void>;
  applyRemote(aRecords: readonly WireRecord[]): Promise<boolean>;
  /** After the first sync of an account: drops this device's untouched default session (true if it did). */
  dropUnusedDefaultSession(): Promise<boolean>;
}

export interface SettingsSync {
  dirtyRecord(): WireRecord | null;
  clearDirty(nUpdatedAt: number): void;
  applyRemote(record: WireRecord): void;
  markDirty(): void;
}

/** HTTP error from the server (401 = signed out, 429 = rate limited). */
export class SyncHttpError extends Error {
  constructor(readonly nStatus: number) {
    super(`HTTP ${nStatus}`);
  }
}

export interface SyncDeps {
  store: SyncStore;
  settings: SettingsSync;
  send: (request: SyncRequest) => Promise<SyncResponse>;
  /** Runs fn under a lock shared by all tabs; resolves null if another tab holds it. */
  lock: <T>(fn: () => Promise<T>) => Promise<T | null>;
  schedule: (fn: () => void, nMs: number) => () => void;
  isOnline: () => boolean;
  onError?: (sMessage: string) => void;
}

/** Backoff after failures: 2 s, 4 s, ... up to 5 minutes (spec: exponential). */
export function retryDelay(nAttempt: number): number {
  return Math.min(300_000, 2000 * 2 ** Math.max(0, nAttempt - 1));
}

/** The first local change goes up after about 5 s (spec) ... */
const N_CHANGE_DELAY_MS = 5000;
/**
 * ... and what follows within this time together: one request per solve would use up the hosting's free plan. The
 * changes are safe on the device, and other devices only fetch them when they come to the front; the app going to the
 * background sends them at once (`flush`).
 */
const N_BATCH_MS = 120_000;

/** While a solve runs nothing is synced; check again after this. */
const N_PAUSED_RETRY_MS = 2000;
/** Another tab is syncing: look again later (it uploads this tab's changes too, the outbox is shared). */
const N_LOCKED_RETRY_MS = 10_000;

/**
 * Client sync (spec, Phase 6): push the outbox in batches of at most 500, pull everything after the
 * last revision, repeat until nothing is left. Only one sync at a time across tabs; failures retry
 * with exponential backoff; nothing is applied while a solve runs.
 */
export class SyncEngine {
  private deps: SyncDeps;
  private sUserId: string | null = null;
  /** Kept as one object so it can be a stable snapshot (useSyncExternalStore). */
  private state: { status: SyncStatus; sError: string | null } = { status: "off", sError: null };
  private nAttempt = 0;
  private cancelTimer: (() => void) | null = null;
  private nTimerAt = Number.POSITIVE_INFINITY;
  /** The planned sync also fetches what is new; otherwise it only runs when there is something to send. */
  private bPull = false;
  /** When own changes were last sent. */
  private nSentAt = Number.NEGATIVE_INFINITY;
  private bRunning = false;
  private bAgain = false;
  private listeners = new Set<() => void>();

  constructor(deps: SyncDeps) {
    this.deps = deps;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getStatus = (): { status: SyncStatus; sError: string | null } => this.state;

  /** Signed-in account (null = signed out: nothing is synced). */
  setUser(sUserId: string | null): void {
    if (sUserId === this.sUserId) return;
    this.sUserId = sUserId;
    this.nAttempt = 0;
    this.clearTimer();
    if (sUserId === null) this.setStatus("off", null);
    else this.request(0);
  }

  /** Something changed on this device, or may have: sent soon, or together with what came shortly before. */
  changed(): void {
    this.request(Math.max(N_CHANGE_DELAY_MS, this.nSentAt + N_BATCH_MS - Date.now()), false);
  }

  /** Sends what is waiting now (the app goes to the background, the account is looked at). */
  flush(): void {
    this.request(0, false);
  }

  /** Asks for a sync after nDelayMs (debounced: an earlier request keeps its earlier time). */
  request(nDelayMs: number, bPull = true): void {
    if (this.sUserId === null) return;
    this.bPull ||= bPull;
    const nAt = Date.now() + nDelayMs;
    if (nAt >= this.nTimerAt) return;
    this.clearTimer();
    this.nTimerAt = nAt;
    this.cancelTimer = this.deps.schedule(() => {
      this.cancelTimer = null;
      this.nTimerAt = Number.POSITIVE_INFINITY;
      const bAlways = this.bPull;
      this.bPull = false;
      void this.runIfNeeded(bAlways);
    }, nDelayMs);
  }

  private async runIfNeeded(bAlways: boolean): Promise<void> {
    // Not readable: the sync finds out and reports it.
    if (bAlways || (await this.isWaiting().catch(() => true))) await this.run();
  }

  private async isWaiting(): Promise<boolean> {
    return this.deps.settings.dirtyRecord() !== null || (await this.deps.store.countOutbox()) > 0;
  }

  /** Runs one sync now (also used by tests); resolves when it is done. */
  async run(): Promise<void> {
    const sUserId = this.sUserId;
    if (sUserId === null) return;
    if (this.bRunning) {
      this.bAgain = true;
      return;
    }
    if (!this.deps.isOnline()) {
      this.setStatus("offline", null);
      return;
    }
    if (this.deps.store.isPaused()) {
      this.request(N_PAUSED_RETRY_MS);
      return;
    }
    this.bRunning = true;
    this.setStatus("syncing", null);
    try {
      const result = await this.deps.lock(() => this.syncRounds(sUserId));
      if (result === null) this.request(N_LOCKED_RETRY_MS);
      this.nAttempt = 0;
      const bPending = await this.isWaiting();
      this.setStatus(result === "full" ? "full" : bPending ? "pending" : "synced", null);
    } catch (error: unknown) {
      this.onFailure(error);
    } finally {
      this.bRunning = false;
    }
    if (this.bAgain) {
      this.bAgain = false;
      this.request(0);
    }
  }

  /** "full": the server did not take some new records (account at its record limit); they stay in the outbox. */
  private async syncRounds(sUserId: string): Promise<"done" | "full"> {
    const { store, settings } = this.deps;
    let state = await store.getSyncState();
    const bFirstSync = state.sUserId !== sUserId;
    if (bFirstSync) {
      // First sync of this account on this device: upload everything stored here.
      await store.markAllDirty();
      settings.markDirty();
      state = { sUserId, nLastRev: 0 };
      await store.setSyncState(state);
    }
    for (;;) {
      if (store.isPaused()) {
        this.request(N_PAUSED_RETRY_MS);
        return "done";
      }
      const aItems = await store.readOutbox(N_PUSH_MAX - 1);
      const settingsRecord = settings.dirtyRecord();
      const aRecords = aItems.flatMap((item) => (item.record ? [item.record] : []));
      if (settingsRecord) aRecords.push(settingsRecord);
      const response = await this.deps.send({ v: N_PROTOCOL_VERSION, lastRev: state.nLastRev, records: aRecords });
      // A solve started while the request was under way: nothing is applied now. The next round sends the
      // same again (the server takes a repeated push without changes).
      if (store.isPaused()) {
        this.request(N_PAUSED_RETRY_MS);
        return "done";
      }
      if (aRecords.length > 0) this.nSentAt = Date.now();
      const setOver = new Set(response.aOverLimit ?? []);
      await store.clearOutbox(aItems.filter((item) => !setOver.has(item.sKey)));
      if (settingsRecord && !setOver.has(`settings:${settingsRecord.id}`)) settings.clearDirty(settingsRecord.updatedAt);
      const aIncoming = [...response.rejected, ...response.records].map(expandRecord);
      for (const record of aIncoming) if (record.kind === "settings") settings.applyRemote(record);
      if (!(await store.applyRemote(aIncoming))) throw new Error("Could not store the synced changes.");
      state = { sUserId, nLastRev: response.nRev };
      await store.setSyncState(state);
      if (response.nInvalid > 0) this.deps.onError?.(`The server skipped ${response.nInvalid} invalid record(s).`);
      // At the limit the outbox keeps the records the server did not take: pushing again would not help.
      if (setOver.size > 0 && !response.bMore) return "full";
      if (aItems.length < N_PUSH_MAX - 1 && !response.bMore) {
        // One more round uploads the deletion of an unused default session.
        if (bFirstSync && (await store.dropUnusedDefaultSession())) continue;
        return "done";
      }
    }
  }

  private onFailure(error: unknown): void {
    if (error instanceof SyncHttpError && error.nStatus === 401) {
      this.sUserId = null;
      this.setStatus("off", "Signed out. Sign in again to sync.");
      return;
    }
    const sMessage = error instanceof Error ? error.message : String(error);
    this.deps.onError?.(`Sync failed: ${sMessage}`);
    this.nAttempt++;
    this.setStatus(this.deps.isOnline() ? "error" : "offline", sMessage);
    this.request(retryDelay(this.nAttempt));
  }

  private clearTimer(): void {
    this.cancelTimer?.();
    this.cancelTimer = null;
    this.nTimerAt = Number.POSITIVE_INFINITY;
  }

  private setStatus(status: SyncStatus, sError: string | null): void {
    if (status === this.state.status && sError === this.state.sError) return;
    this.state = { status, sError };
    for (const listener of this.listeners) listener();
  }
}
