"use client";
import { useSyncExternalStore } from "react";
import { TimeroniDb } from "@/lib/db/database";
import { errorPlace } from "@/lib/signals/collect";
import { SolveWal } from "@/lib/db/wal";
import { getSettings, readLegacySessionValues, updateSettings } from "@/lib/settings/settings";
import { DataStore, type DataSnapshot } from "./dataStore";
import { pushRecentSession } from "./recentSessions";

let store: DataStore | null = null;

function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch (error: unknown) {
    console.error("localStorage unavailable:", error);
    return null;
  }
}

async function requestPersist(): Promise<boolean | null> {
  const storage = navigator.storage;
  if (!storage?.persist || !storage.persisted) return null;
  if (await storage.persisted()) return true;
  return storage.persist();
}

function installGlobalHandlers(data: DataStore): void {
  window.addEventListener("error", (e) => data.logError("app", e.message || "Unknown error", errorPlace(e.error, e)));
  window.addEventListener("unhandledrejection", (e) => {
    const reason: unknown = e.reason;
    data.logError("app", reason instanceof Error ? reason.message : String(reason), errorPlace(reason));
  });
  // Warn before closing the tab while changes are not committed yet.
  window.addEventListener("beforeunload", (e) => {
    if (data.getSnapshot().pending.length > 0) e.preventDefault();
  });
}

/** The client-side data store, created and initialised once per tab. */
export function getDataStore(): DataStore {
  if (store) return store;
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("timeroni-data") : null;
  store = new DataStore({
    db: new TimeroniDb(),
    wal: new SolveWal(safeLocalStorage()),
    readLegacySettings: readLegacySessionValues,
    readActiveSessionId: () => getSettings().activeSessionId,
    writeActiveSessionId: (sId) => {
      updateSettings({ activeSessionId: sId, aRecentSessionIds: pushRecentSession(getSettings().aRecentSessionIds, sId) });
    },
    requestPersist,
    channel,
  });
  installGlobalHandlers(store);
  void store.init();
  return store;
}

const serverSnapshot: DataSnapshot = {
  status: "loading",
  sFatalError: null,
  sessions: [],
  deletedSessions: [],
  activeSession: null,
  solves: [],
  deletedSolves: [],
  pending: [],
  quarantine: [],
  sWriteError: null,
  bPersisted: null,
  bSolvesComplete: false,
};

function subscribe(listener: () => void): () => void {
  return getDataStore().subscribe(listener);
}

function getSnapshot(): DataSnapshot {
  return getDataStore().getSnapshot();
}

export function useData(): DataSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, () => serverSnapshot);
}

const M_COMPLETE = new WeakMap<DataSnapshot, DataSnapshot>();

/**
 * useData for whole-session views (Stats, Times): no solves until all are loaded (start-up of a large
 * session reads the newest first), so no bests, counts or "Clear" from part of a session. The layout stays
 * the one of an empty session meanwhile (no layout shift from a placeholder).
 */
export function useCompleteData(): DataSnapshot {
  const data = useData();
  if (data.bSolvesComplete) return data;
  let view = M_COMPLETE.get(data);
  if (!view) {
    view = { ...data, solves: [], deletedSolves: [] };
    M_COMPLETE.set(data, view);
  }
  return view;
}
