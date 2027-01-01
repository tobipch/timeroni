import { getDataStore } from "@/lib/data/client";
import { getSettings, subscribeSettings, updateSettings } from "@/lib/settings/settings";
import { accountResponseSchema, type AccountResponse } from "./account";
import { SyncEngine, SyncHttpError } from "./engine";
import { timeoutSignal } from "@/lib/platform/timeoutSignal";
import { syncResponseSchema, type SyncRequest, type SyncResponse } from "./protocol";
import { countSignal } from "@/lib/signals/collect";
import { createSettingsSync } from "./settingsSync";

/** Account state for the UI: "unknown" = the server could not be reached (offline). */
export type AccountState = { status: "loading" } | { status: "unknown" } | ({ status: "ready" } & AccountResponse);

/** Bodies up to this size may outlive the page (the browsers' limit for all such requests is 64 KB). */
const N_KEEPALIVE_MAX = 30_000;
/** A request that hangs would hold the sync of every tab (one at a time): given up and repeated after this long. */
const N_SYNC_TIMEOUT_MS = 60_000;
const N_ACCOUNT_TIMEOUT_MS = 20_000;

let engine: SyncEngine | null = null;
let account: AccountState = { status: "loading" };
const accountListeners = new Set<() => void>();

async function send(request: SyncRequest): Promise<SyncResponse> {
  const sBody = JSON.stringify(request);
  const response = await fetch("/api/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: sBody,
    // Sent while the app goes to the background.
    keepalive: document.visibilityState === "hidden" && sBody.length < N_KEEPALIVE_MAX,
    credentials: "same-origin",
    cache: "no-store",
    signal: timeoutSignal(N_SYNC_TIMEOUT_MS),
  });
  // Signed out on the server (session expired): the account card must offer the sign-in again.
  if (response.status === 401 && account.status === "ready") setAccount({ ...account, user: null });
  if (!response.ok) throw new SyncHttpError(response.status);
  return syncResponseSchema.parse(await response.json());
}

/** One sync at a time across tabs (Web Locks); without the API (old browsers) this tab just syncs. */
function lock<T>(fn: () => Promise<T>): Promise<T | null> {
  if (typeof navigator === "undefined" || !("locks" in navigator)) return fn();
  return navigator.locks.request("timeroni-sync", { ifAvailable: true }, (held) => (held ? fn() : null));
}

export function getSyncEngine(): SyncEngine {
  engine ??= new SyncEngine({
    store: getDataStore(),
    settings: createSettingsSync(getSettings, (patch, options) => {
      updateSettings(patch, options);
    }),
    send,
    lock,
    schedule: (fn, nMs) => {
      const nTimer = window.setTimeout(fn, nMs);
      return () => window.clearTimeout(nTimer);
    },
    isOnline: () => navigator.onLine,
    onError: (sMessage) => {
      countSignal("sync_failed");
      getDataStore().logError("sync", sMessage);
    },
  });
  return engine;
}

const S_OFF = { status: "off" as const, sError: null };

/** Sync status for components; safe during prerendering (the engine only exists in the browser). */
export function getSyncStatus(): ReturnType<SyncEngine["getStatus"]> {
  return engine ? engine.getStatus() : S_OFF;
}

export function getServerSyncStatus(): ReturnType<SyncEngine["getStatus"]> {
  return S_OFF;
}

export function subscribeSyncStatus(listener: () => void): () => void {
  return getSyncEngine().subscribe(listener);
}

export function getAccount(): AccountState {
  return account;
}

/** One object: React requires a stable server snapshot. */
const SERVER_ACCOUNT: AccountState = { status: "loading" };

export function getServerAccount(): AccountState {
  return SERVER_ACCOUNT;
}

export function subscribeAccount(listener: () => void): () => void {
  accountListeners.add(listener);
  return () => accountListeners.delete(listener);
}

function setAccount(next: AccountState): void {
  account = next;
  for (const listener of accountListeners) listener();
}

/** Asks the server who is signed in; offline the account stays unknown (local data is unaffected). */
async function loadAccount(): Promise<void> {
  try {
    const response = await fetch("/api/account", { cache: "no-store", credentials: "same-origin", signal: timeoutSignal(N_ACCOUNT_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const parsed = accountResponseSchema.parse(await response.json());
    setAccount({ status: "ready", ...parsed });
    getSyncEngine().setUser(parsed.user?.id ?? null);
  } catch (error: unknown) {
    // Offline or server unreachable: keep working locally, try again when the connection is back.
    if (navigator.onLine) getDataStore().logError("sync", `Account status unavailable: ${error instanceof Error ? error.message : String(error)}`);
    setAccount({ status: "unknown" });
  }
}

/** Starts the sync triggers (once, from the app shell): start, changes, online, visibility. */
export function startSync(): () => void {
  const sync = getSyncEngine();
  void loadAccount();
  const unsubscribeData = getDataStore().subscribe(() => sync.changed());
  const unsubscribeSettings = subscribeSettings(() => {
    if (getSettings().bSettingsDirty) sync.changed();
  });
  const onOnline = () => {
    if (account.status !== "ready") void loadAccount();
    sync.request(0);
  };
  const onVisibility = () => {
    if (document.visibilityState !== "visible") return sync.flush();
    // The first check may have failed while online (server error): without it nothing would sync.
    if (account.status === "unknown") void loadAccount();
    sync.request(0);
  };
  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    unsubscribeData();
    unsubscribeSettings();
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
