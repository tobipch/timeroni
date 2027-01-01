import { describe, expect, it } from "vitest";
import type { Solve } from "@/lib/db/schema";
import { eventHistory } from "@/lib/play/history";
import { claimsOf, isMisstart, isTooFast, sinceSlip, withOwnSolve, type OwnHistory } from "@/lib/play/ownSolves";

const solve = (i: number, timeMs: number): Solve => ({ id: `s${i}`, sessionId: "a", timeMs, penalty: "none", scramble: "R U", event: "333", createdAt: i, updatedAt: i, deleted: false });

describe("what a new solve means to the others", () => {
  const aMs = [15_000, 14_500, 15_200, 14_800, 15_100, 14_900, 15_300, 14_700, 15_000, 14_600];
  const own: OwnHistory = { event: "333", history: eventHistory([aMs.map((n, i) => solve(i, n))], 1e6), aTail: aMs, nSinceSlip: Infinity };

  it("tells a new single and what is known after it", () => {
    expect(claimsOf(own, 12_000, "none")).toContainEqual({ kind: "single", ms: 12_000, before: 14_500 });
    expect(claimsOf(own, 12_000, "dnf").some((p) => p.kind === "single")).toBe(false);
    expect(claimsOf(null, 12_000, "none")).toEqual([]);
    const after = withOwnSolve(own, 12_000, "none");
    expect(after.history.bests.single).toBe(12_000);
    expect(after.aTail.at(-1)).toBe(12_000);
    expect(claimsOf(after, 12_000, "none").some((p) => p.kind === "single")).toBe(false);
  });

  it("a false start is no PB", () => {
    expect(isMisstart(own, 300, "none")).toBe(true);
    expect(isMisstart(own, 13_000, "none")).toBe(false);
    expect(claimsOf(own, 300, "none")).toEqual([]);
    expect(withOwnSolve(own, 300, "none").history).toBe(own.history);
  });

  it("under half of the best is too fast, up to 5 s under a third", () => {
    expect(isTooFast(3999, 8000)).toBe(true);
    expect(isTooFast(4000, 8000)).toBe(false);
    expect(isTooFast(2100, 5000)).toBe(false);
    expect(isTooFast(1600, 5000)).toBe(true);
    expect(isTooFast(2500, 5001)).toBe(true);
  });

  it("no average with a wrong stop in it is told, and it is no best", () => {
    let now = withOwnSolve(own, 300, "none");
    for (const n of [14_000, 14_000, 14_000, 14_000]) {
      expect(claimsOf(now, n, "none").some((p) => p.kind !== "single")).toBe(false);
      now = withOwnSolve(now, n, "none");
    }
    expect(now.history.bests.ao5).toBe(own.history.bests.ao5);
    expect(now.history.bests.single).toBe(14_000);
    expect(claimsOf(now, 14_000, "none").map((p) => p.kind)).toEqual(["ao5"]);
  });

  it("finds a wrong stop among the stored solves", () => {
    const aAll = [...aMs, 300, 14_000, 14_100].map((n, i) => solve(i, n));
    expect(sinceSlip(aAll.slice(-12), aAll)).toBe(2);
    expect(sinceSlip(aAll.slice(0, 10), aAll)).toBe(Infinity);
    expect(sinceSlip([], [])).toBe(Infinity);
  });
});
