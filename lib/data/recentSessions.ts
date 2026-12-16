import type { Session } from "@/lib/db/schema";

const N_MAX_RECENT_IDS = 20;
const N_QUICK_SWITCH = 3;

/** The device's recent list after activating `sId`: moved to the front, without duplicates. */
export function pushRecentSession(aRecent: readonly string[], sId: string): string[] {
  return [sId, ...aRecent.filter((s) => s !== sId)].slice(0, N_MAX_RECENT_IDS);
}

/**
 * Quick switch (long press on the Sessions tab): up to 3 pinned and up to 3 other sessions, most
 * recently used first. "Used" = activated on this device (`aRecent`); sessions never activated here
 * follow by their newest solve (`mLastSolve`), then by name.
 */
export function quickSwitchSessions(
  aSessions: readonly Session[],
  aRecent: readonly string[],
  mLastSolve: Readonly<Record<string, number>>,
): { aPinned: Session[]; aRecent: Session[] } {
  const rank = (s: Session) => {
    const n = aRecent.indexOf(s.id);
    return n === -1 ? Number.POSITIVE_INFINITY : n;
  };
  const aSorted = aSessions.filter((s) => !s.deleted).sort((a, b) => rank(a) - rank(b) || (mLastSolve[b.id] ?? 0) - (mLastSolve[a.id] ?? 0) || a.name.localeCompare(b.name));
  return {
    aPinned: aSorted.filter((s) => s.bPinned === true).slice(0, N_QUICK_SWITCH),
    aRecent: aSorted.filter((s) => s.bPinned !== true).slice(0, N_QUICK_SWITCH),
  };
}
