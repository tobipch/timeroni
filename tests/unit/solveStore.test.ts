import { describe, expect, it, vi } from "vitest";
import { SolveStore } from "@/lib/solves/solveStore";

function makeStore() {
  let nNow = 1000;
  let nId = 0;
  const store = new SolveStore(
    () => nNow,
    () => `id-${++nId}`,
  );
  return { store, advance: (n: number) => (nNow += n) };
}

const input = { timeMs: 12340, penalty: "none" as const, scramble: "R U", event: "333" };

describe("SolveStore", () => {
  it("adds solves newest first with timestamps", () => {
    const { store, advance } = makeStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.add(input);
    advance(10);
    store.add({ ...input, timeMs: 9000 });
    expect(store.getSnapshot().map((s) => s.id)).toEqual(["id-2", "id-1"]);
    expect(store.get("id-1")).toMatchObject({ createdAt: 1000, updatedAt: 1000, deleted: false });
    expect(listener).toHaveBeenCalledTimes(2);
  });
  it("updates penalty and comment with updatedAt", () => {
    const { store, advance } = makeStore();
    store.add(input);
    advance(5);
    store.setPenalty("id-1", "plus2");
    store.setComment("id-1", "  nice  ");
    expect(store.get("id-1")).toMatchObject({ penalty: "plus2", comment: "nice", updatedAt: 1005 });
    store.setComment("id-1", "   ");
    expect(store.get("id-1")?.comment).toBeUndefined();
  });
  it("soft deletes and restores", () => {
    const { store } = makeStore();
    store.add(input);
    store.remove("id-1");
    expect(store.getSnapshot()).toEqual([]);
    expect(store.get("id-1")?.deleted).toBe(true);
    store.restore("id-1");
    expect(store.getSnapshot()).toHaveLength(1);
  });
  it("ignores unknown ids and keeps a stable snapshot", () => {
    const { store } = makeStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    const snap = store.getSnapshot();
    store.remove("nope");
    expect(store.getSnapshot()).toBe(snap);
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });
});
