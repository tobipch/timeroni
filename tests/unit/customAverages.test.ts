import { describe, expect, it } from "vitest";
import { averageOfValues, DNF } from "@/lib/stats/average";
import { bestStat, currentStat, parseStat, sessionStats, statNote, toGoText, windowStatAt, type StatSpec } from "@/lib/stats/customAverages";
import type { Penalty } from "@/lib/timer/time";

const solve = (timeMs: number, penalty: Penalty = "none") => ({ timeMs, penalty });

describe("custom stats", () => {
  it("parses ids and bounds", () => {
    expect(parseStat("ao67")).toEqual({ kind: "ao", nSize: 67 });
    expect(parseStat("mo3")).toEqual({ kind: "mo", nSize: 3 });
    expect(parseStat("wo50")).toEqual({ kind: "wo", nSize: 50 });
    expect(parseStat("mean")).toEqual({ kind: "mean" });
    for (const s of ["ao2", "mo1", "ao1001", "xo5", "ao", "AO5", ""]) expect(parseStat(s), s).toBeNull();
  });

  it("defaults per event; invalid and extra entries are dropped", () => {
    expect(sessionStats(undefined, false)).toEqual(["ao5", "ao12", "ao100", "mean"]);
    expect(sessionStats(undefined, true)).toEqual(["ao5", "success", "wo50", "mean"]);
    expect(sessionStats(["ao67", "bogus", "mo3"], false)).toEqual(["ao67", "mo3"]);
    expect(sessionStats(["ao5", "ao12", "ao25", "ao50", "ao100", "ao1000"], false)).toHaveLength(5);
    expect(sessionStats([], false)).toEqual(["ao5", "ao12", "ao100", "mean"]);
  });

  it("current values: AoN trims like CubeTime, MoN is the plain mean, best / mean / success", () => {
    const aNewest = [solve(9000), solve(11000), solve(10000, "plus2"), solve(15000), solve(8000, "dnf")];
    // Ao5 drops the DNF and 9.000: (11 + 12 + 15) / 3
    expect(currentStat(parseStat("ao5") as StatSpec, aNewest)).toEqual({ kind: "time", nMs: 38000 / 3 });
    expect(currentStat(parseStat("mo3") as StatSpec, aNewest)).toEqual({ kind: "time", nMs: 32000 / 3 });
    expect(currentStat(parseStat("ao12") as StatSpec, aNewest)).toEqual({ kind: "time", nMs: null });
    expect(currentStat(parseStat("best") as StatSpec, aNewest)).toEqual({ kind: "time", nMs: 9000 });
    expect(currentStat(parseStat("mean") as StatSpec, aNewest)).toEqual({ kind: "time", nMs: 47000 / 4 });
    expect(currentStat(parseStat("success") as StatSpec, aNewest)).toEqual({ kind: "rate", nRate: 0.8 });
  });

  it("bests over the session; none for mean and rates", () => {
    const aValues = [10000, 12000, 9000, 11000, DNF, 8000, 13000];
    const best = bestStat(parseStat("ao5") as StatSpec, aValues);
    expect(best?.nValue).toBe(Math.min(...[0, 1, 2].map((i) => averageOfValues(aValues.slice(i, i + 5)) as number)));
    // Mo3 windows: 31/3, 32/3, then DNFs -> best 10.333.
    expect(bestStat(parseStat("mo3") as StatSpec, aValues)?.nValue).toBe(31000 / 3);
    expect(bestStat(parseStat("mean") as StatSpec, aValues)).toBeNull();
    expect(bestStat(parseStat("success") as StatSpec, aValues)).toBeNull();
  });

  it("notes for the sheet", () => {
    expect(statNote(parseStat("ao67") as StatSpec)).toBe("trims 3");
    expect(statNote(parseStat("ao12") as StatSpec)).toBe("trims 1");
    expect(statNote(parseStat("wo50") as StatSpec)).toBe("fastest 25");
  });
});

describe("toGoText", () => {
  it("counts the missing solves of ao / mo / wo, nothing once there are enough or for other stats", () => {
    expect(toGoText({ kind: "ao", nSize: 100 }, 92)).toBe("8 to go");
    expect(toGoText({ kind: "wo", nSize: 50 }, 0)).toBe("50 to go");
    expect(toGoText({ kind: "mo", nSize: 3 }, 2)).toBe("1 to go");
    expect(toGoText({ kind: "ao", nSize: 5 }, 5)).toBeNull();
    expect(toGoText({ kind: "mean" }, 0)).toBeNull();
  });
});

describe("windowStatAt", () => {
  const aSolves = [10, 12, 11, 13, 9, 14].map((n) => solve(n * 1000));
  it("computes the window ending at a solve", () => {
    expect(windowStatAt({ kind: "ao", nSize: 5 }, aSolves, 4)).toBe(averageOfValues([10, 12, 11, 13, 9].map((n) => n * 1000)));
    expect(windowStatAt({ kind: "mo", nSize: 3 }, aSolves, 2)).toBe(11000);
    expect(windowStatAt({ kind: "wo", nSize: 2 }, aSolves, 5)).not.toBeNull();
  });
  it("returns null for too few solves, bad indices and other kinds", () => {
    expect(windowStatAt({ kind: "ao", nSize: 5 }, aSolves, 3)).toBeNull();
    expect(windowStatAt({ kind: "ao", nSize: 5 }, aSolves, 6)).toBeNull();
    expect(windowStatAt({ kind: "ao", nSize: 5 }, aSolves, -1)).toBeNull();
    expect(windowStatAt({ kind: "mean" }, aSolves, 5)).toBeNull();
  });
});
