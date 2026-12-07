"use client";
import { useSyncExternalStore } from "react";
import { TimeroniDb } from "@/lib/db/database";
import { SolveWal } from "@/lib/db/wal";
import { getSettings, readLegacySessionValues, updateSettings } from "@/lib/settings/settings";
import { DataStore, type DataSnapshot } from "./dataStore";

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
  window.addEventListener("error", (e) => data.logError("app", e.message || "Unknown error"));
  window.addEventListener("unhandledrejection", (e) => {
    const reason: unknown = e.reason;
    data.logError("app", reason instanceof Error ? reason.message : String(reason));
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
      updateSettings({ activeSessionId: sId });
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
