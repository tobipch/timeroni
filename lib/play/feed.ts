import type { FeedEntry } from "./protocol";

/** An entry as shown, with what came later put in: flames (one per person, whatever word it came with), the newest version of a PB; taken back ones are gone. */
export type FeedItem = Extract<FeedEntry, { k: "sys" | "win" | "pb" }> & { aFlames: { pid: string; name: string }[] };

/** Folds the room's log (oldest first). */
export function foldFeed(aLog: readonly FeedEntry[]): FeedItem[] {
  const mItems = new Map<string, FeedItem>();
  for (const entry of aLog) {
    if (entry.k === "sys") mItems.set(`sys${entry.n}`, { ...entry, aFlames: [] });
    else if (entry.k === "gone") mItems.delete(entry.id);
    else if (entry.k === "re") {
      const item = mItems.get(entry.id);
      if (!item) continue;
      const aOthers = item.aFlames.filter((r) => r.pid !== entry.pid);
      mItems.set(entry.id, { ...item, aFlames: entry.word === null ? aOthers : [...aOthers, { pid: entry.pid, name: entry.name }] });
    } else {
      // A PB changed by a penalty keeps its place, its number and its flames.
      const old = mItems.get(entry.id);
      mItems.set(entry.id, { ...entry, n: old?.n ?? entry.n, aFlames: old?.aFlames ?? [] });
    }
  }
  return [...mItems.values()];
}
