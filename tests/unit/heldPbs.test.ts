import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Solve } from "@/lib/db/schema";
import { holdPb, isUnchanged, N_HOLD_MS, readHeld, writeHeld, type HeldPb } from "@/lib/friends/heldPbs";

const pbs = [{ kind: "single" as const, ms: 9000, before: 10_000 }];
const solve = { sessionId: "a", createdAt: 5, timeMs: 9000, penalty: "none" as const };
const next: Omit<HeldPb, "nDueAt"> = { id: "solve-0001", event: "333", pbs, solve };
const stored: Solve = { id: "solve-0001", sessionId: "a", timeMs: 9000, penalty: "none", scramble: "R U", event: "333", createdAt: 5, updatedAt: 5, deleted: false };

describe("PBs wait before the friends hear of them", () => {
  const mStore = new Map<string, string>();
  beforeEach(() => vi.stubGlobal("localStorage", { getItem: (s: string) => mStore.get(s) ?? null, setItem: (s: string, v: string) => mStore.set(s, v), removeItem: (s: string) => mStore.delete(s) }));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    mStore.clear();
  });

  it("waits 30 seconds, a change does not make it longer, no PB is not told", () => {
    const aHeld = holdPb([], next, 1000);
    expect(aHeld).toEqual([{ ...next, nDueAt: 1000 + N_HOLD_MS }]);
    const aChanged = holdPb(aHeld, { ...next, pbs: [{ kind: "single", ms: 9500, before: 10_000 }] }, 20_000);
    expect(aChanged).toMatchObject([{ nDueAt: 1000 + N_HOLD_MS, pbs: [{ ms: 9500 }] }]);
    expect(holdPb(aChanged, { ...next, pbs: [] }, 21_000)).toEqual([]);
  });

  it("is told only when the solve is stored as it was", () => {
    const held = { ...next, nDueAt: 0 };
    expect(isUnchanged(held, [stored])).toBe(true);
    expect(isUnchanged(held, [{ ...stored, penalty: "dnf" }])).toBe(false);
    expect(isUnchanged(held, [])).toBe(false);
    expect(isUnchanged({ ...held, solve: null }, [])).toBe(true);
  });

  it("is kept for the next start of the same person, for a day", () => {
    const aHeld = holdPb([], next, 1000);
    writeHeld("me", aHeld);
    expect(readHeld("me", 2000)).toEqual(aHeld);
    expect(readHeld("other", 2000)).toEqual([]);
    expect(readHeld("me", 2 * 86_400_000)).toEqual([]);
    writeHeld("me", []);
    expect(mStore.size).toBe(0);
  });

  it("blocked storage is no problem", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("localStorage", undefined);
    writeHeld("me", [{ ...next, nDueAt: 1 }]);
    expect(readHeld("me", 0)).toEqual([]);
  });
});
