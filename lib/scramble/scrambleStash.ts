/**
 * The prefetched next scrambles per queue key, kept across app starts and tab switches (localStorage, device
 * state): the timer shows one at once instead of loading cubing.js and searching first (4x4x4: seconds).
 * Every scramble is used once: taking it removes it, also for other tabs.
 */
const S_KEY = "timeroni.nextScrambles.v1";
/**
 * The scramble on the screen per queue key, not solved yet. A tab switch, a reload or a phone that closes the
 * app in the background must not swap it for another one while the cube is being scrambled with it.
 */
const S_SHOWN_KEY = "timeroni.shownScrambles.v1";
/** Scrambles kept ready per key. */
export const N_STOCK = 3;
/** Keys kept (events and scramble types used last). */
const N_MAX_KEYS = 20;

export interface ScrambleStash {
  take(sQueueKey: string): string | null;
  /** Scrambles in stock for the key. */
  count(sQueueKey: string): number;
  /** Adds one to the stock unless it is full; false when it could not be stored (storage full or blocked). */
  put(sQueueKey: string, sScramble: string): boolean;
  /** The scramble shown last for this key and not used yet; reading keeps it. */
  shown(sQueueKey: string): string | null;
  /** Remembers the scramble on the screen; null once it is used (solved or skipped). */
  setShown(sQueueKey: string, sScramble: string | null): void;
}

function read(sKey: string = S_KEY): [string, string][] {
  const raw: unknown = JSON.parse(localStorage.getItem(sKey) ?? "[]");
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
      // A full stock stays as it is: every start searches one more, also when it shows the kept scramble.
      const aOwn = [...aEntries.filter((e) => e[0] === sQueueKey), [sQueueKey, sScramble]].slice(0, N_STOCK);
      const setKeys = new Set([...new Set(aEntries.map((e) => e[0]).filter((s) => s !== sQueueKey))].slice(0, N_MAX_KEYS - 1));
      localStorage.setItem(S_KEY, JSON.stringify([...aOwn, ...aEntries.filter((e) => setKeys.has(e[0]))]));
      return true;
    } catch (error) {
      // The prefetched scramble then stays in memory only.
      console.warn("Prepared scramble not kept", error);
      return false;
    }
  },
  shown(sQueueKey) {
    try {
      return read(S_SHOWN_KEY).find((e) => e[0] === sQueueKey)?.[1] ?? null;
    } catch (error) {
      // As above: another scramble is shown.
      console.warn("Shown scramble not readable", error);
      return null;
    }
  },
  setShown(sQueueKey, sScramble) {
    let aEntries: [string, string][] = [];
    try {
      aEntries = read(S_SHOWN_KEY).filter((e) => e[0] !== sQueueKey);
    } catch (error) {
      console.warn("Shown scrambles replaced", error);
    }
    try {
      const aNew: [string, string][] = sScramble === null ? aEntries : [[sQueueKey, sScramble], ...aEntries];
      localStorage.setItem(S_SHOWN_KEY, JSON.stringify(aNew.slice(0, N_MAX_KEYS)));
    } catch (error) {
      // Only a reload would then show another scramble.
      console.warn("Shown scramble not kept", error);
    }
  },
};

/**
 * For the tools: they use up the prepared scrambles and put their own next one there, but leave the scramble on
 * the timer alone and do not fill the stock (only the timer does, while nothing runs).
 */
export const toolStash: ScrambleStash = { ...scrambleStash, count: () => N_STOCK, shown: () => null, setShown: () => undefined };
