import { describe, expect, it } from "vitest";
import { DNF } from "@/lib/stats/average";
import { calculatorResult, clampCalculatorCount, N_CALCULATOR_MAX, trimmedIndices } from "@/lib/stats/calculator";
import type { Penalty } from "@/lib/timer/time";

const t = (timeMs: number, penalty: Penalty = "none") => ({ timeMs, penalty });

describe("clampCalculatorCount", () => {
  it("keeps averages at 3 or more and means at 1 or more", () => {
    expect(clampCalculatorCount("average", 1)).toBe(3);
    expect(clampCalculatorCount("mean", 0)).toBe(1);
    expect(clampCalculatorCount("mean", 2.7)).toBe(2);
    expect(clampCalculatorCount("average", 99999)).toBe(N_CALCULATOR_MAX);
    expect(clampCalculatorCount("average", Number.NaN)).toBe(3);
  });
});

describe("calculatorResult", () => {
  it("waits until all times are entered", () => {
    expect(calculatorResult("average", [t(1000), t(2000)], 5)).toBeNull();
  });
  it("averages with one trimmed per end, +2 included", () => {
    expect(calculatorResult("average", [t(10000), t(12000), t(11000), t(13000, "plus2"), t(9000)], 5)).toBe(11000);
  });
  it("an average survives one DNF but not two", () => {
    expect(calculatorResult("average", [t(10000), t(12000), t(11000), t(0, "dnf"), t(9000)], 5)).toBe(11000);
    expect(calculatorResult("average", [t(10000), t(0, "dnf"), t(11000), t(0, "dnf"), t(9000)], 5)).toBe(DNF);
  });
  it("a mean is DNF with any DNF and plain otherwise", () => {
    expect(calculatorResult("mean", [t(1000), t(2000), t(3000)], 3)).toBe(2000);
    expect(calculatorResult("mean", [t(1000), t(0, "dnf"), t(3000)], 3)).toBe(DNF);
  });
  it("uses only the first nCount times when the count was lowered", () => {
    expect(calculatorResult("mean", [t(1000), t(3000), t(8000)], 2)).toBe(2000);
  });
});

describe("trimmedIndices", () => {
  it("marks best and worst of an average once more than 3 times are entered", () => {
    expect([...trimmedIndices("average", [t(3000), t(1000), t(2000)], 5)]).toEqual([]);
    expect([...trimmedIndices("average", [t(3000), t(1000), t(2000), t(4000)], 5)].sort()).toEqual([1, 3]);
  });
  it("counts DNF as worst and keeps the first of equal times", () => {
    expect([...trimmedIndices("average", [t(0, "dnf"), t(1000), t(1000), t(2000), t(3000)], 5)].sort()).toEqual([0, 1]);
  });
  it("trims floor(N / 20) per end for bigger averages", () => {
    const aSolves = Array.from({ length: 40 }, (_, i) => t((i + 1) * 1000));
    expect([...trimmedIndices("average", aSolves, 40)].sort((a, b) => a - b)).toEqual([0, 1, 38, 39]);
  });
  it("marks nothing for a mean", () => {
    expect(trimmedIndices("mean", [t(1), t(2), t(3), t(4), t(5)], 5).size).toBe(0);
  });
});
