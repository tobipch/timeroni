import { describe, expect, it } from "vitest";
import { A_EVENTS } from "@/lib/scramble/events";
import { A_WEEKLY_EVENTS, attemptText, attemptTexts, entryValue, isoWeekNumber, isUnrealistic, isWeek, N_FIRST_WEEK, rankEntries, shiftWeek, timeLeftText, valueText, weekDatesText, weekEndMs, weeklyFormat, weekOf, weekStartMs, type WeeklyResult } from "@/lib/weekly/rules";

const t = (nTimeMs: number, penalty: WeeklyResult["penalty"] = "none"): WeeklyResult => ({ nTimeMs, penalty });
const multi = (nSolved: number, nCubes: number, nTimeMs = 600_000): WeeklyResult => ({ nTimeMs, penalty: "none", nSolved, nCubes });

describe("weeks", () => {
  it("run from Monday to Sunday in UTC", () => {
    expect(weekOf(Date.UTC(2026, 11, 21))).toBe(20261221);
    expect(weekOf(Date.UTC(2026, 11, 27, 23, 59, 59))).toBe(20261221);
    expect(weekOf(Date.UTC(2026, 11, 28))).toBe(20261228);
    expect(weekEndMs(20261221)).toBe(Date.UTC(2026, 11, 28));
    expect(shiftWeek(20261228, 1)).toBe(20270104);
    expect(shiftWeek(20270104, -2)).toBe(20261221);
    expect([20261221, 20261228, 20270104].map(isoWeekNumber)).toEqual([52, 53, 1]);
    expect([weekDatesText(20261221), weekDatesText(20261228)]).toEqual(["Dec 21 to 27", "Dec 28 to Jan 3"]);
  });

  it("exist from the first competition up to now, Mondays only", () => {
    const nNow = Date.UTC(2027, 0, 6);
    expect([N_FIRST_WEEK, 20270104].every((n) => isWeek(n, nNow))).toBe(true);
    expect([20261214, 20261222, 20270111, 20261399].some((n) => isWeek(n, nNow))).toBe(false);
  });

  it("say how much time is left", () => {
    const nEnd = weekEndMs(20261221);
    expect([5.5 * 24, 24, 3.2, 1, 0.5, 0.001].map((nHours) => timeLeftText(20261221, nEnd - nHours * 3_600_000))).toEqual(["5 days left", "1 day left", "3 hours left", "1 hour left", "30 minutes left", "1 minute left"]);
    expect(timeLeftText(20261221, nEnd)).toBe("Over");
    expect(weekStartMs(20261221)).toBe(Date.UTC(2026, 11, 21));
  });
});

describe("results", () => {
  it("covers all WCA events and FTO, with the WCA's formats", () => {
    expect([...A_WEEKLY_EVENTS].sort()).toEqual(A_EVENTS.map((e) => e.id).filter((id) => id !== "relay").sort());
    const M_names = Object.fromEntries(A_WEEKLY_EVENTS.map((e) => [e, weeklyFormat(e).sName]));
    expect(M_names).toMatchObject({ "333": "Average of 5", "333bf": "Best of 5", "666": "Mean of 3", "333fm": "Mean of 3", "444bf": "Best of 3", "333mbf": "One attempt", fto: "Average of 5" });
  });

  it("computes averages from hundredths, with penalties and DNFs", () => {
    expect(entryValue("333", [t(9999), t(10_009), t(11_000), t(12_000, "plus2"), t(8000)])).toEqual({ nValue: 1033, nBest: 800 });
    expect(entryValue("333", [t(10_000), t(10_000), t(10_000), t(9000), t(0, "dnf")])).toEqual({ nValue: 1000, nBest: 900 });
    expect(entryValue("333", [t(10_000), t(0, "dnf"), t(10_000), t(9000), t(0, "dnf")])).toEqual({ nValue: null, nBest: 900 });
    // Missing attempts of a finished week are DNFs.
    expect(entryValue("333", [t(10_000), t(11_000), t(12_000), t(9000)]).nValue).toBe(1100);
    expect(entryValue("333", [t(10_000), t(11_000), t(12_000)]).nValue).toBeNull();
    expect(entryValue("666", [t(100_000), t(110_000), t(120_000)]).nValue).toBe(11_000);
    expect(entryValue("444bf", [t(0, "dnf"), t(300_000), t(0, "dnf")])).toEqual({ nValue: 30_000, nBest: 30_000 });
    // One success is enough in the blind events.
    expect(entryValue("333bf", [t(0, "dnf"), t(40_000), t(0, "dnf"), t(30_000), t(0, "dnf")])).toEqual({ nValue: 3000, nBest: 3000 });
    expect(attemptTexts("333bf", [t(50_000), t(40_000), t(0, "dnf"), t(30_000), t(35_000)])).toEqual(["50.00", "40.00", "DNF", "30.00", "35.00"]);
    expect(entryValue("333fm", [t(28_000), t(29_000), t(30_000)])).toEqual({ nValue: 2900, nBest: 28 });
  });

  it("writes results", () => {
    expect([valueText("333", 1033), valueText("333", null), valueText("333fm", 2833), valueText("444bf", 30_000)]).toEqual(["10.33", "DNF", "28.33", "5:00.00"]);
    expect([attemptText("333", t(12_349)), attemptText("333", t(12_340, "plus2")), attemptText("333", t(0, "dnf")), attemptText("333fm", t(28_000))]).toEqual(["12.34", "14.34+", "DNF", "28"]);
    expect([attemptText("333mbf", multi(7, 8, 3_130_000)), attemptText("333mbf", multi(1, 3))]).toEqual(["7/8 52:10", "DNF"]);
  });

  it("ranks by the result, then by the best single; equal results share a place", () => {
    const a = rankEntries([
      { nValue: null, nBest: 700, sName: "dnf" },
      { nValue: 1000, nBest: 900, sName: "b" },
      { nValue: 1000, nBest: 900, sName: "c" },
      { nValue: 1000, nBest: 800, sName: "a" },
      { nValue: null, nBest: null, sName: "none" },
    ]);
    expect(a.map((e) => [e.sName, e.nPlace])).toEqual([["a", 1], ["b", 2], ["c", 2], ["dnf", 4], ["none", 5]]);
  });
});

describe("unrealistic results", () => {
  const reference = { nOfficial: 1200, nUsual: 1500, nRecord: 400 };
  it("are more than a third faster than both the official and the usual result", () => {
    expect(isUnrealistic("333", 799, reference)).toBe(true);
    expect(isUnrealistic("333", 800, reference)).toBe(false);
    // Much better in training than officially: fine.
    expect(isUnrealistic("333", 700, { ...reference, nUsual: 900 })).toBe(false);
    expect(isUnrealistic("333", 700, { ...reference, nOfficial: null })).toBe(true);
    expect(isUnrealistic("333", null, reference)).toBe(false);
  });

  it("are better than the world record, or close to it for somebody unknown", () => {
    expect(isUnrealistic("333", 399, { nOfficial: 450, nUsual: 450, nRecord: 400 })).toBe(true);
    expect(isUnrealistic("333", 799, { nOfficial: null, nUsual: null, nRecord: 400 })).toBe(true);
    expect(isUnrealistic("333", 800, { nOfficial: null, nUsual: null, nRecord: 400 })).toBe(false);
    expect(isUnrealistic("fto", 100, { nOfficial: null, nUsual: null, nRecord: null })).toBe(false);
  });

  it("compare points in MultiBLD", () => {
    const value = (nSolved: number, nCubes: number) => entryValue("333mbf", [multi(nSolved, nCubes)]).nValue;
    const nRecord = value(62, 65);
    expect(isUnrealistic("333mbf", value(10, 10), { nOfficial: value(5, 5), nUsual: null, nRecord })).toBe(true);
    expect(isUnrealistic("333mbf", value(7, 7), { nOfficial: value(5, 5), nUsual: null, nRecord })).toBe(false);
    expect(isUnrealistic("333mbf", value(40, 40), { nOfficial: null, nUsual: null, nRecord })).toBe(true);
    expect(isUnrealistic("333mbf", value(3, 3), { nOfficial: null, nUsual: null, nRecord })).toBe(false);
  });
});
