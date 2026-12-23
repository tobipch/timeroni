/*
 * Which updates this device has seen (Settings > Updates, red dot). Local only, not synced. Kept apart from
 * the list itself: the tab bar needs only the newest date.
 */

/** Day of the newest entry in updates.ts (a unit test keeps the two equal). */
export const S_LATEST_UPDATE = "2026-12-23";

const S_KEY = "timeroni.updates.v1";
let sCache: string | null = null;
const listeners = new Set<() => void>();

/** Newest day (YYYY-MM-DD) that was in the list when Updates was last opened, "" = never opened. */
export function getSeenUpdate(): string {
  if (sCache !== null) return sCache;
  try {
    const sStored = localStorage.getItem(S_KEY) ?? "";
    sCache = /^\d{4}-\d{2}-\d{2}$/.test(sStored) ? sStored : "";
  } catch (error: unknown) {
    // Blocked storage: the dot may come back after a reload, nothing else.
    console.warn("Updates: seen date not readable", error);
    sCache = "";
  }
  return sCache;
}

export function subscribeSeenUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function markUpdatesSeen(): void {
  if (getSeenUpdate() >= S_LATEST_UPDATE) return;
  sCache = S_LATEST_UPDATE;
  try {
    localStorage.setItem(S_KEY, S_LATEST_UPDATE);
  } catch (error: unknown) {
    console.warn("Updates: seen date not saved", error);
  }
  for (const listener of listeners) listener();
}

/**
 * Is a day of the list new to this person? Before the first visit only the newest day is, and only for people
 * who used Timeroni before it (nFirstUseAt = their oldest session): to a new user everything is new.
 */
export function isNewUpdate(sDate: string, sSeen: string, nFirstUseAt: number): boolean {
  if (sSeen !== "") return sDate > sSeen;
  return sDate === S_LATEST_UPDATE && new Date(`${sDate}T00:00:00`).getTime() > nFirstUseAt;
}

/** Creation time of the oldest session; Infinity without sessions (still loading). */
export function firstUseAt(data: { sessions: readonly { createdAt: number }[]; deletedSessions: readonly { createdAt: number }[] }): number {
  let nMin = Infinity;
  for (const s of data.sessions) nMin = Math.min(nMin, s.createdAt);
  for (const s of data.deletedSessions) nMin = Math.min(nMin, s.createdAt);
  return nMin;
}

/** Test hook: forget the cached value. */
export function resetSeenUpdateCache(): void {
  sCache = null;
}
