import { describe, expect, it } from "vitest";
import { goalProgress, goalsSchema, goalTitle, newlyDone, N_MAX_GOALS, type Goal } from "@/lib/goals/goals";
import type { TimedResult } from "@/lib/stats/average";

const goal = (over: Partial<Goal>): Goal => ({ id: "g", type: "solves", nCount: 3, event: "333", aSessionIds: ["s"], ...over });
const ok = (timeMs: number): TimedResult => ({ timeMs, penalty: "none" });
const dnf = (timeMs: number): TimedResult => ({ timeMs, penalty: "dnf" });

describe("goals", () => {
  it("counts solves and minutes", () => {
    expect(goalProgress(goal({}), [ok(1000), ok(2000)])).toEqual({ bDone: false, nFraction: 2 / 3, nValue: 2 });
    expect(goalProgress(goal({}), [ok(1000), dnf(2000), ok(3000), ok(4000)])).toMatchObject({ bDone: true, nFraction: 1, nValue: 4 });
    const minutes = goalProgress(goal({ type: "minutes", nCount: 1 }), [ok(30_000), dnf(15_000)]);
    expect(minutes).toEqual({ bDone: false, nFraction: 0.75, nValue: 0.75 });
    expect(goalProgress(goal({ type: "minutes", nCount: 1 }), [ok(60_000)]).bDone).toBe(true);
  });

  it("checks singles, averages and means against the target", () => {
    const single = goal({ type: "single", nTargetMs: 10000 });
    expect(goalProgress(single, [])).toEqual({ bDone: false, nFraction: 0, nValue: null });
    expect(goalProgress(single, [dnf(5000)]).nValue).toBeNull();
    expect(goalProgress(single, [ok(12500), ok(20000)])).toEqual({ bDone: false, nFraction: 0.8, nValue: 12500 });
    expect(goalProgress(single, [ok(10000)])).toEqual({ bDone: true, nFraction: 1, nValue: 10000 });

    const avg = goal({ type: "avg", nCount: 3, nTargetMs: 11000 });
    expect(goalProgress(avg, [ok(10000), ok(12000)]).nValue).toBeNull();
    expect(goalProgress(avg, [ok(10000), ok(11000), ok(12000)])).toMatchObject({ bDone: true, nValue: 11000 });
    // A far-off value never shows a full bar.
    expect(goalProgress(goal({ type: "avg", nCount: 3, nTargetMs: 11000 }), [ok(11100), ok(11100), ok(11100)]).nFraction).toBe(0.95);

    const mean = goal({ type: "mean", nCount: 4, nTargetMs: 12000 });
    const twoFast = goalProgress(mean, [ok(10000), ok(11000)]);
    expect(twoFast).toEqual({ bDone: false, nFraction: 0.5, nValue: 10500 });
    expect(goalProgress(mean, [ok(10000), ok(11000), ok(12000), ok(13000)])).toMatchObject({ bDone: true, nValue: 11500 });
    expect(goalProgress(mean, [ok(14000), ok(14000), ok(14000), ok(14000)]).bDone).toBe(false);
  });

  it("writes titles", () => {
    const fmt = (n: number) => (n / 1000).toFixed(2);
    expect(goalTitle(goal({ nCount: 1 }), fmt)).toBe("1 solve");
    expect(goalTitle(goal({ nCount: 30 }), fmt)).toBe("30 solves");
    expect(goalTitle(goal({ type: "minutes", nCount: 1 }), fmt)).toBe("1 minute solving");
    expect(goalTitle(goal({ type: "minutes", nCount: 20 }), fmt)).toBe("20 minutes solving");
    expect(goalTitle(goal({ type: "single", nTargetMs: 9000 }), fmt)).toBe("Single sub 9.00");
    // FMC targets are move counts; FMC results add no solving time.
    expect(goalTitle(goal({ type: "single", nTargetMs: 30_000, event: "333fm" }), fmt)).toBe("Single sub 30 moves");
    expect(goalProgress(goal({ type: "minutes", nCount: 1, event: "333fm" }), [ok(60_000)]).bDone).toBe(false);
    expect(goalTitle(goal({ type: "avg", nCount: 12, nTargetMs: 11800 }), fmt)).toBe("Ao12 sub 11.80");
    expect(goalTitle(goal({ type: "mean", nCount: 50, nTargetMs: 15000 }), fmt)).toBe("Mean sub 15.00 (50+ solves)");
  });

  it("announces done goals once", () => {
    const a = goal({ id: "a" });
    const b = goal({ id: "b" });
    const mProgress = new Map([
      ["a", { bDone: true, nFraction: 1, nValue: 3 }],
      ["b", { bDone: false, nFraction: 0, nValue: 0 }],
    ]);
    expect(newlyDone([a, b], mProgress, [])).toEqual([a]);
    expect(newlyDone([a, b], mProgress, ["a"])).toEqual([]);
  });

  it("drops invalid goals one by one and keeps at most the maximum", () => {
    const valid = goal({});
    expect(goalsSchema.parse([valid, { ...valid, event: "nope" }, 5, { ...valid, nCount: 0 }])).toEqual([valid]);
    expect(goalsSchema.parse("x")).toEqual([]);
    expect(goalsSchema.parse(Array.from({ length: N_MAX_GOALS + 3 }, (_, i) => ({ ...valid, id: `g${i}` })))).toHaveLength(N_MAX_GOALS);
  });
});
