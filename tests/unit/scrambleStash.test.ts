import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScrambleQueue } from "@/lib/scramble/scrambleQueue";
import { N_STOCK, scrambleStash } from "@/lib/scramble/scrambleStash";

const flush = () => new Promise((r) => setTimeout(r, 0));
let mStorage: Map<string, string>;
let bFull: boolean;

beforeEach(() => {
  mStorage = new Map();
  bFull = false;
  vi.stubGlobal("localStorage", {
    getItem: (s: string) => mStorage.get(s) ?? null,
    setItem: (s: string, v: string) => {
      if (bFull) throw new Error("QuotaExceededError");
      mStorage.set(s, v);
    },
  });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Generates "333-1", "333-2", ... across all queues of a test. */
function generator() {
  let n = 0;
  return vi.fn((sKey: string) => Promise.resolve(`${sKey}-${++n}`));
}
const queueOf = (generate: (s: string) => Promise<string>) => new ScrambleQueue(generate, "333", undefined, scrambleStash);
const shown = (queue: ScrambleQueue) => {
  const slot = queue.getSnapshot();
  return slot.status === "ready" ? slot.scramble : slot.status;
};

describe("scramble stash", () => {
  it("gives every scramble once, per key in the order they came", () => {
    expect(scrambleStash.take("333")).toBeNull();
    scrambleStash.put("333", "A");
    scrambleStash.put("333", "B");
    scrambleStash.put("444", "C");
    expect([scrambleStash.count("333"), scrambleStash.count("444"), scrambleStash.count("555")]).toEqual([2, 1, 0]);
    expect(scrambleStash.take("333")).toBe("A");
    expect(scrambleStash.take("333")).toBe("B");
    expect(scrambleStash.take("333")).toBeNull();
    expect(scrambleStash.take("444")).toBe("C");
  });

  it("keeps the 20 keys used last with all their scrambles", () => {
    for (let i = 0; i < 25; i++) for (const s of ["A", "B"]) scrambleStash.put(`k${i}`, s);
    scrambleStash.put("k5", "C");
    expect(scrambleStash.count("k4")).toBe(0);
    expect(scrambleStash.count("k5")).toBe(3);
    expect(scrambleStash.count("k6")).toBe(2);
    scrambleStash.put("new", "A");
    expect(scrambleStash.count("k6")).toBe(0);
    expect(scrambleStash.count("k5")).toBe(3);
  });

  it("survives broken and full storage", () => {
    mStorage.set("timeroni.nextScrambles.v1", "{broken");
    expect(scrambleStash.count("333")).toBe(0);
    expect(scrambleStash.take("333")).toBeNull();
    expect(scrambleStash.put("333", "A")).toBe(true);
    expect(scrambleStash.take("333")).toBe("A");
    mStorage.set("timeroni.nextScrambles.v1", '{"no":"list"}');
    expect(scrambleStash.take("333")).toBeNull();
    bFull = true;
    expect(scrambleStash.put("333", "A")).toBe(false);
  });
});

describe("ScrambleQueue with a stash", () => {
  it("fills the stock one search at a time with pauses, not during a solve, and skips without waiting", async () => {
    const aResolve: ((s: string) => void)[] = [];
    const aTimers: (() => void)[] = [];
    const generate = vi.fn(() => new Promise<string>((resolve) => aResolve.push(resolve)));
    const queue = new ScrambleQueue(generate, "333", (fn) => aTimers.push(fn), scrambleStash);
    const finish = async (s: string) => {
      aResolve.shift()?.(s);
      await flush();
    };
    const pauseOver = () => aTimers.shift()?.();
    queue.setEvent("333");
    await finish("A");
    await finish("B");
    for (const s of ["C", "D"]) {
      // Nothing is searched before the pause is over.
      expect(aResolve).toHaveLength(0);
      expect(aTimers).toHaveLength(1);
      pauseOver();
      await finish(s);
    }
    // One shown, N_STOCK ready: nothing more is searched.
    expect(shown(queue)).toBe("A");
    expect(scrambleStash.count("333")).toBe(N_STOCK);
    expect(aTimers).toHaveLength(0);
    for (const s of ["B", "C", "D"]) {
      queue.advance();
      expect(shown(queue)).toBe(s);
    }
    // One search is under way for all three skips; an empty stock waits for it.
    expect(aResolve).toHaveLength(1);
    queue.advance();
    expect(shown(queue)).toBe("loading");
    await finish("E");
    expect(shown(queue)).toBe("E");
    await finish("F");
    // A solve starts before the pause is over: the search waits for its end.
    queue.pause();
    pauseOver();
    expect(aResolve).toHaveLength(0);
    queue.resume();
    pauseOver();
    expect(aResolve).toHaveLength(1);
  });

  it("keeps the shown scramble over a restart until it is used, then shows the prepared one", async () => {
    const generate = generator();
    const first = queueOf(generate);
    first.setEvent("333");
    await flush();
    expect(shown(first)).toBe("333-1");
    // The next one is still being made: the one prepared on the last visit comes first.
    let resolve: (s: string) => void = () => undefined;
    const making = vi.fn(() => new Promise<string>((r) => (resolve = r)));
    const second = queueOf(making);
    second.setEvent("333");
    expect(shown(second)).toBe("333-1");
    second.advance();
    expect(shown(second)).toBe("333-2");
    expect(making).toHaveBeenCalledTimes(1);
    resolve("late");
    await flush();
    second.advance();
    expect(shown(second)).toBe("late");
    const third = queueOf(generate);
    third.setEvent("333");
    expect(shown(third)).toBe("late");
  });

  it("does not grow the stock with every start that shows the kept scramble", async () => {
    const generate = generator();
    for (let i = 0; i < N_STOCK + 3; i++) {
      const queue = queueOf(generate);
      queue.setEvent("333");
      await flush();
      expect(shown(queue)).toBe("333-1");
    }
    expect(scrambleStash.count("333")).toBe(N_STOCK);
    expect(scrambleStash.take("333")).toBe("333-2");
  });

  it("does not bring back a solved scramble when the app closes before the next one is there", async () => {
    const queue = queueOf(generator());
    queue.setEvent("333");
    await flush();
    scrambleStash.take("333");
    queue.advance();
    const restarted = queueOf(() => new Promise(() => undefined));
    restarted.setEvent("333");
    expect(shown(restarted)).toBe("loading");
  });

  it("a prepared scramble taken by another tab is not shown again", async () => {
    const a = queueOf(generator());
    a.setEvent("333");
    await flush();
    expect(scrambleStash.take("333")).toBe("333-2");
    a.advance();
    expect(shown(a)).toBe("loading");
    await flush();
    expect(shown(a)).toBe("333-3");
  });

  it("keeps the shown and the prepared scramble of an event for the way back", async () => {
    const queue = queueOf(generator());
    queue.setEvent("333");
    await flush();
    queue.setEvent("444");
    await flush();
    expect(shown(queue)).toBe("444-3");
    queue.setEvent("333");
    expect(shown(queue)).toBe("333-1");
    expect(scrambleStash.take("333")).toBe("333-2");
  });

  it("a scramble the user already waits for is not stored as well", async () => {
    const aResolve: ((s: string) => void)[] = [];
    const queue = queueOf(() => new Promise((resolve) => aResolve.push(resolve)));
    queue.setEvent("333");
    aResolve[0]?.("A");
    await flush();
    queue.advance();
    expect(shown(queue)).toBe("loading");
    aResolve[1]?.("B");
    await flush();
    expect(shown(queue)).toBe("B");
    expect(scrambleStash.take("333")).toBeNull();
  });

  it("works from memory when the storage is full", async () => {
    bFull = true;
    const queue = queueOf(generator());
    queue.setEvent("333");
    await flush();
    queue.advance();
    expect(shown(queue)).toBe("333-2");
  });
});
