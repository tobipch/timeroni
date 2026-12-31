import type { FeedEntry } from "./protocol";

/** An entry as shown, with what came later put in: reactions, the newest version of a PB; taken back ones are gone. */
export type FeedItem = Extract<FeedEntry, { k: "sys" | "msg" | "win" | "pb" }> & { aReactions: { pid: string; name: string; word: string }[] };

/** Folds the room's log (oldest first). */
export function foldFeed(aLog: readonly FeedEntry[]): FeedItem[] {
  const mItems = new Map<string, FeedItem>();
  for (const entry of aLog) {
    if (entry.k === "sys") mItems.set(`sys${entry.n}`, { ...entry, aReactions: [] });
    else if (entry.k === "gone") mItems.delete(entry.id);
    else if (entry.k === "re") {
      const item = mItems.get(entry.id);
      if (!item) continue;
      const aOthers = item.aReactions.filter((r) => r.pid !== entry.pid);
      mItems.set(entry.id, { ...item, aReactions: entry.word === null ? aOthers : [...aOthers, { pid: entry.pid, name: entry.name, word: entry.word }] });
    } else {
      // A PB changed by a penalty keeps its place, its number and its reactions.
      const old = mItems.get(entry.id);
      mItems.set(entry.id, { ...entry, n: old?.n ?? entry.n, aReactions: old?.aReactions ?? [] });
    }
  }
  return [...mItems.values()];
}
