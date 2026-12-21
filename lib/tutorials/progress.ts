import * as z from "zod/mini";
import type { TutorialId } from "./content";

/** How many cards of each tutorial were seen on this device (local only, not synced). */
const S_KEY = "timeroni.tutorials";
const progressSchema = z.record(z.string().check(z.maxLength(40)), z.number().check(z.int(), z.nonnegative()));
type Progress = Partial<Record<TutorialId | "setup", number>>;

const EMPTY: Progress = {};
let cache: Progress | null = null;
const listeners = new Set<() => void>();

function read(): Progress {
  try {
    const parsed = progressSchema.safeParse(JSON.parse(localStorage.getItem(S_KEY) ?? "{}"));
    // Keys of tutorials that no longer exist are harmless; nothing reads them.
    return parsed.success ? (parsed.data as Progress) : EMPTY;
  } catch (error: unknown) {
    // Broken JSON or no storage (private mode): start from nothing, progress is only a convenience.
    console.warn("Tutorial progress unreadable", error);
    return EMPTY;
  }
}

export function getTutorialProgress(): Progress {
  cache ??= read();
  return cache;
}

export function getServerTutorialProgress(): Progress {
  return EMPTY;
}

export function subscribeTutorialProgress(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** Records that the first nSeen cards were seen; never lowers the count. */
export function markSeen(id: TutorialId | "setup", nSeen: number) {
  const current = getTutorialProgress();
  if ((current[id] ?? 0) >= nSeen) return;
  cache = { ...current, [id]: nSeen };
  try {
    localStorage.setItem(S_KEY, JSON.stringify(cache));
  } catch (error: unknown) {
    // Full or blocked storage: the count still holds until the reload.
    console.warn("Tutorial progress not saved", error);
  }
  for (const listener of listeners) listener();
}

/** Card to open a tutorial at: the first unseen one, or the first when all were seen. */
export function startCard(nSeen: number, nCards: number): number {
  return nSeen > 0 && nSeen < nCards ? nSeen : 0;
}

/** Test hook: forget the cached value. */
export function resetTutorialProgressCache() {
  cache = null;
}
