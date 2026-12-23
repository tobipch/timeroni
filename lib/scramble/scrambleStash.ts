/**
 * The prefetched next scrambles per queue key, kept across app starts and tab switches (localStorage, device
 * state): the timer shows one at once instead of loading cubing.js and searching first (4x4x4: seconds).
 * Every scramble is used once: taking it removes it, also for other tabs.
 */
const S_KEY = "timeroni.nextScrambles.v1";
/** Keys kept (events and scramble types used last). */
const N_MAX_KEYS = 20;

export interface ScrambleStash {
  take(sQueueKey: string): string | null;
  /** Scrambles in stock for the key. */
  count(sQueueKey: string): number;
  /** Adds one to the stock; false when it could not be stored (storage full or blocked). */
  put(sQueueKey: string, sScramble: string): boolean;
}

function read(): [string, string][] {
  const raw: unknown = JSON.parse(localStorage.getItem(S_KEY) ?? "[]");
  if (!Array.isArray(raw)) return [];
  return raw.filter((e): e is [string, string] => Array.isArray(e) && e.length === 2 && typeof e[0] === "string" && typeof e[1] === "string" && e[1] !== "");
}

export const scrambleStash: ScrambleStash = {
  take(sQueueKey) {
    try {
      const aEntries = read();
      const found = aEntries.find((e) => e[0] === sQueueKey);
      if (!found) return null;
      localStorage.setItem(S_KEY, JSON.stringify(aEntries.filter((e) => e !== found)));
      return found[1];
    } catch (error) {
      // Blocked storage or broken JSON: a scramble is generated as usual; the next put replaces the entry.
      console.warn("Prepared scramble not readable", error);
      return null;
    }
  },
  count(sQueueKey) {
    try {
      return read().filter((e) => e[0] === sQueueKey).length;
    } catch (error) {
      // As in take(): the next put replaces what is broken.
      console.warn("Prepared scrambles not readable", error);
      return 0;
    }
  },
  put(sQueueKey, sScramble) {
    let aEntries: [string, string][] = [];
    try {
      aEntries = read();
    } catch (error) {
      console.warn("Prepared scrambles replaced", error);
    }
    try {
      // The key used last comes first; the oldest keys drop out.
      const aOwn = [...aEntries.filter((e) => e[0] === sQueueKey), [sQueueKey, sScramble]];
      const setKeys = new Set([...new Set(aEntries.map((e) => e[0]).filter((s) => s !== sQueueKey))].slice(0, N_MAX_KEYS - 1));
      localStorage.setItem(S_KEY, JSON.stringify([...aOwn, ...aEntries.filter((e) => setKeys.has(e[0]))]));
      return true;
    } catch (error) {
      // The prefetched scramble then stays in memory only.
      console.warn("Prepared scramble not kept", error);
      return false;
    }
  },
};
