import { describe, expect, it } from "vitest";
import type { Solve } from "@/lib/db/schema";
import { eventHistory } from "@/lib/play/history";
import { claimsOf, isMisstart, withOwnSolve, type OwnHistory } from "@/lib/play/ownSolves";

const solve = (i: number, timeMs: number): Solve => ({ id: `s${i}`, sessionId: "a", timeMs, penalty: "none", scramble: "R U", event: "333", createdAt: i, updatedAt: i, deleted: false });

describe("what a new solve means to the others", () => {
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
