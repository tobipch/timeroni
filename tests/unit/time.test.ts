import { describe, expect, it } from "vitest";
import { formatAverageMs, formatMs, formatResult, formatRunning, roundToPrecision, truncateSingle } from "@/lib/timer/time";
import { crossedWarning, formatInspection, inspectionPenalty, inspectionStage, inspectionSuffix } from "@/lib/timer/inspection";

describe("truncateSingle (raw times are whole milliseconds)", () => {
  it.each([
    [0, 0],
    [9.9, 9],
    [12345.999, 12345],
    [600_999.5, 600_999],
    [-5, 0],
    [Number.NaN, 0],
    [Number.POSITIVE_INFINITY, 0],
  ])("%d -> %d", (nIn, nOut) => {
    expect(truncateSingle(nIn)).toBe(nOut);
  });
});

describe("formatMs: 3 d.p. by default, 2 d.p. optional, always truncated", () => {
  it.each([
    [0, 3, "0.000"],
    [5, 3, "0.005"],
    [9876, 3, "9.876"],
    [9876, 2, "9.87"],
    [62_345, 3, "1:02.345"],
    [62_349, 2, "1:02.34"],
    [602_000, 3, "10:02.000"],
    [-100, 3, "0.000"],
    [5, 2, "0.00"],
  ] as const)("%d at %i d.p. -> %s", (nIn, nDp, sOut) => {
    expect(formatMs(nIn, nDp)).toBe(sOut);
  });
  it("formatResult", () => {
    expect(formatResult(12345, "none")).toBe("12.345");
    expect(formatResult(12345, "none", 2)).toBe("12.34");
    expect(formatResult(12345, "plus2")).toBe("14.345+");
    expect(formatResult(12345, "dnf")).toBe("DNF");
  });
  it("averages are rounded half up to the precision", () => {
    expect(roundToPrecision(12344.4, 3)).toBe(12344);
    expect(roundToPrecision(12344.5, 3)).toBe(12345);
    expect(roundToPrecision(12344, 2)).toBe(12340);
    expect(roundToPrecision(12345, 2)).toBe(12350);
    expect(roundToPrecision(Number.POSITIVE_INFINITY, 2)).toBe(Number.POSITIVE_INFINITY);
    expect(formatAverageMs(11666.67)).toBe("11.667");
    expect(formatAverageMs(11666.67, 2)).toBe("11.67");
    expect(formatAverageMs(10005, 2)).toBe("10.01");
  });
});

describe("formatRunning (Timer Update)", () => {
  it.each([
    [12345, 3, "12.345"],
    [12345, 2, "12.34"],
    [12345, 1, "12.3"],
    [12345, 0, "12"],
    [62349, 1, "1:02.3"],
    [62349, 0, "1:02"],
    [12345, -1, "..."],
  ] as const)("%d at %i -> %s", (nMs, nUpdate, sOut) => {
    expect(formatRunning(nMs, nUpdate)).toBe(sOut);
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
  it("formatInspection counts up, or down to 0 and then '-'", () => {
    expect(formatInspection(0, false)).toBe("0");
    expect(formatInspection(7999, false)).toBe("7");
    expect(formatInspection(16500, false)).toBe("16");
    expect(formatInspection(0, true)).toBe("15");
    expect(formatInspection(14999, true)).toBe("1");
    expect(formatInspection(15000, true)).toBe("0");
    expect(formatInspection(15999, true)).toBe("0");
    expect(formatInspection(16000, true)).toBe("-");
    expect(formatInspection(-5, false)).toBe("0");
  });
  it("inspectionSuffix and inspectionStage", () => {
    expect(inspectionSuffix(15000)).toBe("");
    expect(inspectionSuffix(15001)).toBe("[+2]");
    expect(inspectionSuffix(17001)).toBe("[DNF]");
    expect([7999, 8000, 11999, 12000, 14999, 15000].map(inspectionStage)).toEqual([null, "8", "8", "12", "12", "15"]);
  });
});
