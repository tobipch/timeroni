import { describe, expect, it } from "vitest";
import type { Solve } from "@/lib/db/schema";
import { DNF } from "@/lib/stats/average";
import { solveShareText, solvesShareText } from "@/lib/stats/shareText";
import { defaultTimeListOptions, phaseValue, timeList } from "@/lib/stats/timeList";

let nId = 0;
function solve(timeMs: number, extra: Partial<Solve> = {}): Solve {
  nId++;
  return {
    id: `00000000-0000-4000-8000-${String(nId).padStart(12, "0")}`,
    sessionId: "00000000-0000-4000-8000-000000000000",
    timeMs,
    penalty: "none",
    scramble: "R U",
    event: "333",
    createdAt: nId,
    updatedAt: nId,
    deleted: false,
    ...extra,
  };
}
const fmt = (s: Solve) => (s.penalty === "dnf" ? "DNF" : String(s.timeMs / 1000));

describe("timeList", () => {
  const a = solve(12000);
  const b = solve(9000, { penalty: "plus2" });
  const c = solve(10000, { comment: "Nice PLL skip" });
  const d = solve(8000, { penalty: "dnf" });
  const aNewestFirst = [d, c, b, a];

  it("defaults to newest first; ascending date reverses", () => {
    expect(timeList(aNewestFirst, defaultTimeListOptions, fmt)).toEqual([d, c, b, a]);
    expect(timeList(aNewestFirst, { ...defaultTimeListOptions, bAscending: true }, fmt)).toEqual([a, b, c, d]);
  });
  it("sorts by time with +2 counted and DNF at the slow end", () => {
    expect(timeList(aNewestFirst, { ...defaultTimeListOptions, sortBy: "time", bAscending: true }, fmt)).toEqual([c, b, a, d]);
    expect(timeList(aNewestFirst, { ...defaultTimeListOptions, sortBy: "time" }, fmt)).toEqual([d, a, b, c]);
  });
  it("filters by penalty, comment and search text", () => {
    expect(timeList(aNewestFirst, { ...defaultTimeListOptions, bHasPenalty: true }, fmt)).toEqual([d, b]);
    expect(timeList(aNewestFirst, { ...defaultTimeListOptions, bHasComment: true }, fmt)).toEqual([c]);
    expect(timeList(aNewestFirst, { ...defaultTimeListOptions, sQuery: " pll " }, fmt)).toEqual([c]);
    expect(timeList(aNewestFirst, { ...defaultTimeListOptions, sQuery: "12" }, fmt)).toEqual([a]);
    // The shown "DNF" in lower case, and a decimal comma for the decimal point (bug hunt 2026-12-17).
    expect(timeList(aNewestFirst, { ...defaultTimeListOptions, sQuery: "dnf" }, fmt)).toEqual([d]);
    expect(timeList(aNewestFirst, { ...defaultTimeListOptions, sQuery: "9,2" }, (s) => (s === b ? "9.2" : fmt(s)))).toEqual([b]);
  });
  it("phase values for multiphase sorting", () => {
    const m = solve(9000, { phasesMs: [4000, 9000] });
    expect(phaseValue(m, 1)).toBe(4000);
    expect(phaseValue(m, 2)).toBe(5000);
    expect(phaseValue(m, 3)).toBe(DNF);
    expect(phaseValue(d, 1)).toBe(DNF);
    expect(phaseValue(b, 0)).toBe(11000);
  });
});

describe("solve share texts", () => {
  it("single solve with phases and comment", () => {
    expect(solveShareText("9.000", "R U", [{ sSplit: "4.000", sCumulative: "4.000" }, { sSplit: "5.000", sCumulative: "9.000" }], " nice ")).toBe(
      "9.000:\tR U\n\nMultiphase Breakdown:\n1: +4.000 (4.000)\n2: +5.000 (9.000)\n\nComment: nice",
    );
    expect(solveShareText("DNF", "", [], "")).toBe("DNF:\tRetrieving scramble failed.");
  });
  it("several solves", () => {
    expect(solvesShareText([{ sTime: "1.000", sScramble: "F" }, { sTime: "2.000+", sScramble: "" }])).toBe(
      "1.000:\tF\n2.000+:\tRetrieving scramble failed.",
    );
  });
});
