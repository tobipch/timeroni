import { afterEach, describe, expect, it, vi } from "vitest";
import type { Solve } from "@/lib/db/schema";
import { eventHistory } from "@/lib/play/history";
import { claimsOf, isMisstart, withOwnSolve, type OwnHistory } from "@/lib/play/ownSolves";
import { connectRoom, getPlayground, getServerPlayground, isRoomFresh, isTimerTaken, markRoomSeen, setPlayground, setPlaygroundSlot, setTimerTaken, subscribePlayground, tellPhase, tellSolve } from "@/lib/play/timerLink";

const solve = (i: number, timeMs: number): Solve => ({ id: `s${i}`, sessionId: "a", timeMs, penalty: "none", scramble: "R U", event: "333", createdAt: i, updatedAt: i, deleted: false });

describe("what a new solve means to the room", () => {
  const aMs = [15_000, 14_500, 15_200, 14_800, 15_100, 14_900, 15_300, 14_700, 15_000, 14_600];
  const own: OwnHistory = { event: "333", history: eventHistory([aMs.map((n, i) => solve(i, n))], 1e6), aTail: aMs };

  it("tells a new single and what is known after it", () => {
    expect(claimsOf(own, 12_000, "none", false)).toContainEqual({ kind: "single", ms: 12_000, before: 14_500 });
    expect(claimsOf(own, 12_000, "dnf", false).some((p) => p.kind === "single")).toBe(false);
    expect(claimsOf(null, 12_000, "none", false)).toEqual([]);
    const after = withOwnSolve(own, 12_000, "none", false);
    expect(after.history.bests.single).toBe(12_000);
    expect(after.aTail.at(-1)).toBe(12_000);
    expect(claimsOf(after, 12_000, "none", false).some((p) => p.kind === "single")).toBe(false);
  });

  it("a false start is no PB", () => {
    expect(isMisstart(own, 300, "none")).toBe(true);
    expect(isMisstart(own, 13_000, "none")).toBe(false);
    expect(claimsOf(own, 300, "none", true)).toEqual([]);
    expect(withOwnSolve(own, 300, "none", true).history).toBe(own.history);
  });
});

describe("the timer and the room", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("the room hears the timer until it is left", () => {
    const [onPhase, onSolve] = [vi.fn(), vi.fn()];
    tellPhase("running");
    const off = connectRoom({ onPhase, onSolve });
    tellPhase("holding");
    tellSolve(solve(1, 9000));
    off();
    tellPhase("idle");
    expect(onPhase.mock.calls).toEqual([["holding"]]);
    expect(onSolve).toHaveBeenCalledOnce();
  });

  it("says what changed, and only then", () => {
    const listener = vi.fn();
    const off = subscribePlayground(listener);
    expect(getPlayground()).toBe(getServerPlayground());
    setPlayground({ bOn: true });
    setPlayground({ bOn: true });
    setPlaygroundSlot(null);
    expect(listener).toHaveBeenCalledOnce();
    expect(getPlayground().bOn).toBe(true);
    off();
    setPlayground({ bOn: false });
    expect(listener).toHaveBeenCalledOnce();
    setTimerTaken(true);
    expect(isTimerTaken()).toBe(true);
    setTimerTaken(false);
  });

  it("goes back into the room for two hours", () => {
    const mStore = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (s: string) => mStore.get(s) ?? null, setItem: (s: string, v: string) => mStore.set(s, v), removeItem: (s: string) => mStore.delete(s) });
    const nNow = 1e9;
    expect(isRoomFresh(nNow)).toBe(false);
    markRoomSeen(nNow);
    expect(isRoomFresh(nNow + 3_600_000)).toBe(true);
    expect(isRoomFresh(nNow + 3 * 3_600_000)).toBe(false);
    markRoomSeen(null);
    expect(isRoomFresh(nNow)).toBe(false);
    // Storage blocked: entered by hand.
    vi.stubGlobal("localStorage", undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    markRoomSeen(nNow);
    expect(isRoomFresh(nNow)).toBe(false);
  });
});
