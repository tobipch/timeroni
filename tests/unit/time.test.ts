import { describe, expect, it } from "vitest";
import { formatMs, formatResult, truncateSingle } from "@/lib/timer/time";
import { crossedWarning, formatInspection, inspectionPenalty } from "@/lib/timer/inspection";

describe("truncateSingle", () => {
  it.each([
    [0, 0],
    [9, 0],
    [10, 10],
    [12349.999, 12340],
    [12345, 12340],
    [599_999, 599_990],
    [600_000, 600_000],
    [600_999, 600_000],
    [601_000, 601_000],
    [-5, 0],
    [Number.NaN, 0],
    [Number.POSITIVE_INFINITY, 0],
  ])("%d -> %d", (nIn, nOut) => {
    expect(truncateSingle(nIn)).toBe(nOut);
  });
});

describe("formatMs", () => {
  it.each([
    [0, "0.00"],
    [5, "0.00"],
    [9870, "9.87"],
    [62_340, "1:02.34"],
    [599_990, "9:59.99"],
    [602_000, "10:02"],
    [-100, "0.00"],
  ])("%d -> %s", (nIn, sOut) => {
    expect(formatMs(nIn)).toBe(sOut);
  });
  it("formatResult", () => {
    expect(formatResult(12340, "none")).toBe("12.34");
    expect(formatResult(12340, "plus2")).toBe("14.34+");
    expect(formatResult(12340, "dnf")).toBe("DNF");
  });
});

describe("inspection", () => {
  it.each([
    [0, "none"],
    [15000, "none"],
    [15001, "plus2"],
    [15010, "plus2"],
    [17000, "plus2"],
    [17001, "dnf"],
    [17010, "dnf"],
  ] as const)("penalty at %i ms is %s", (nMs, penalty) => {
    expect(inspectionPenalty(nMs)).toBe(penalty);
  });
  it("crossedWarning", () => {
    expect(crossedWarning(7999, 8000)).toBe(8000);
    expect(crossedWarning(8000, 8100)).toBeNull();
    expect(crossedWarning(11990, 12010)).toBe(12000);
    expect(crossedWarning(7000, 13000)).toBe(12000);
    expect(crossedWarning(0, 100)).toBeNull();
  });
  it("formatInspection", () => {
    expect(formatInspection(0, false)).toBe("0");
    expect(formatInspection(7999, false)).toBe("7");
    expect(formatInspection(0, true)).toBe("15");
    expect(formatInspection(14999, true)).toBe("1");
    expect(formatInspection(15000, true)).toBe("0");
    expect(formatInspection(15001, true)).toBe("+2");
    expect(formatInspection(17001, false)).toBe("DNF");
    expect(formatInspection(-5, false)).toBe("0");
  });
});
