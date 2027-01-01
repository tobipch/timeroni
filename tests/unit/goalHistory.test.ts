import { describe, expect, it } from "vitest";
import type { Goal } from "@/lib/goals/goals";
import { axisTop, bucketBar, goalBuckets, goalDays, goalPeriods, isTimeGoal, solvesToReach, summarizeGoalDays, type GoalDay } from "@/lib/goals/history";
import { DNF } from "@/lib/stats/average";
import type { DailySolve } from "@/lib/stats/daily";

const goal = (over: Partial<Goal>): Goal => ({ id: "g", type: "single", nCount: 1, nTargetMs: 10_000, event: "333", aSessionIds: ["s"], ...over });
const day = (sKey: string, nReachedAfter: number | null, nSolves = 50): GoalDay => ({ sKey, nReachedAfter, nSolves, nValue: 11_000 });

describe("solves to reach a time goal", () => {
  it("counts up to the first single, average or mean at the target, DNFs included", () => {
    expect(solvesToReach(goal({}), [12_000, DNF, 10_000, 9000])).toBe(3);
    expect(solvesToReach(goal({}), [12_000, 10_001])).toBeNull();
    expect(solvesToReach(goal({}), [])).toBeNull();

    const avg = goal({ type: "avg", nCount: 5 });
    expect(solvesToReach(avg, [9000, 9000, 9000, 9000])).toBeNull();
    expect(solvesToReach(avg, [20_000, 20_000, 10_000, 10_000, 10_000, DNF])).toBeNull();
    expect(solvesToReach(avg, [20_000, 20_000, 10_000, 10_000, 10_000, 8000])).toBe(6);
    // 10000.33 is above the target although it is within the tolerance of the rolling sum.
    expect(solvesToReach(avg, [10_000, 10_000, 10_001, 9000, 12_000])).toBeNull();

    const mean = goal({ type: "mean", nCount: 3 });
    expect(solvesToReach(mean, [9000, 9000])).toBeNull();
    // Reached with the 4th; the slow 5th does not take it back.
    expect(solvesToReach(mean, [12_000, DNF, 9000, 9000, 30_000])).toBe(4);
    expect(solvesToReach(mean, [DNF, DNF, DNF])).toBeNull();

    expect(solvesToReach(goal({ type: "solves" }), [1000])).toBeNull();
    expect([goal({}), avg, mean, goal({ type: "solves" }), goal({ type: "minutes" })].map(isTimeGoal)).toEqual([true, true, true, false, false]);
  });

  it("splits the solves into days and starts every day again", () => {
    const solve = (nDay: number, nHour: number, timeMs: number): DailySolve => ({ createdAt: new Date(2026, 11, nDay, nHour).getTime(), timeMs, penalty: "none" });
    const aSolves = [solve(3, 9, 12_000), solve(2, 23, 9500), solve(2, 22, 11_000), solve(3, 1, 9000)];
    expect(goalDays(goal({}), aSolves, 0)).toEqual([
      { sKey: "2026-12-02", nSolves: 2, nReachedAfter: 2, nValue: 9500 },
      { sKey: "2026-12-03", nSolves: 2, nReachedAfter: 1, nValue: 9000 },
    ]);
    // The day starts at 3:00: the solve at 1:00 belongs to the evening before.
    expect(goalDays(goal({}), aSolves, 3).map((d) => [d.sKey, d.nSolves, d.nReachedAfter])).toEqual([
      ["2026-12-02", 3, 2],
      ["2026-12-03", 1, null],
    ]);
  });

  it("sums up; today is no missed day yet", () => {
    const aDays = [day("2026-12-01", 10), day("2026-12-02", null), day("2026-12-03", 21)];
    expect(summarizeGoalDays([...aDays, day("2026-12-04", null)], "2026-12-04")).toEqual({ nDays: 3, nReached: 2, nAverage: 15.5, nFewest: 10 });
    expect(summarizeGoalDays([...aDays, day("2026-12-04", 5)], "2026-12-04")).toMatchObject({ nDays: 4, nReached: 3, nFewest: 5 });
    expect(summarizeGoalDays([], "2026-12-04")).toEqual({ nDays: 0, nReached: 0, nAverage: null, nFewest: null });
  });

  it("offers only periods with more to show", () => {
    const sToday = "2027-01-01";
    expect(goalPeriods([], sToday)).toEqual(["30 days"]);
    expect(goalPeriods([day("2026-12-03", 1)], sToday)).toEqual(["30 days"]);
    expect(goalPeriods([day("2026-12-02", 1)], sToday)).toEqual(["30 days", "3 months"]);
    expect(goalPeriods([day("2026-10-04", 1)], sToday)).toEqual(["30 days", "3 months", "1 year"]);
    expect(goalPeriods([day("2026-02-01", 1)], sToday)).toEqual(["30 days", "3 months", "1 year"]);
    expect(goalPeriods([day("2026-01-31", 1)], sToday)).toEqual(["30 days", "3 months", "1 year", "All"]);
  });

  it("makes bars for days, weeks and months", () => {
    const sToday = "2027-01-01"; // a Friday
    const aDays = [day("2024-11-30", 7), day("2026-12-28", 10), day("2026-12-31", 20), day(sToday, null)];
    const aByDay = goalBuckets(aDays, "30 days", sToday);
    expect(aByDay).toHaveLength(30);
    expect(aByDay.at(-1)).toMatchObject({ sLabel: "Today", sShort: "Today", aDays: [day(sToday, null)] });
    expect(aByDay.at(-2)).toMatchObject({ sLabel: "Thu 31 Dec", sShort: "31 Dec" });

    const aByWeek = goalBuckets(aDays, "3 months", sToday);
    expect(aByWeek).toHaveLength(13);
    expect(aByWeek.at(-1)).toMatchObject({ sLabel: "28 Dec - 3 Jan", aDays: aDays.slice(1) });

    const aByMonth = goalBuckets(aDays, "1 year", sToday);
    expect(aByMonth.map((b) => b.sShort)).toEqual(["Feb 26", "Mar 26", "Apr 26", "May 26", "Jun 26", "Jul 26", "Aug 26", "Sep 26", "Oct 26", "Nov 26", "Dec 26", "Jan 27"]);
    for (const s of ["2026-01-31", "2026-03-15", "2028-02-29", "2026-12-31"]) expect(goalBuckets([], "1 year", s)).toHaveLength(12);

    const aAll = goalBuckets(aDays, "All", sToday);
    expect(aAll).toHaveLength(27);
    expect(aAll[0]).toMatchObject({ sLabel: "Nov 2024", aDays: [aDays[0]] });
    expect(goalBuckets([], "All", sToday)).toHaveLength(1);
  });

  it("gives a bar the solves needed, or the solves done when nothing was reached", () => {
    const bucket = (aDays: GoalDay[]) => ({ sKey: "k", sLabel: "", sShort: "", aDays });
    expect(bucketBar(bucket([]))).toBeNull();
    expect(bucketBar(bucket([day("a", 10), day("b", 20), day("c", null, 90)]))).toEqual({ nSolves: 15, bReached: true });
    expect(bucketBar(bucket([day("a", null, 40), day("b", null, 60)]))).toEqual({ nSolves: 50, bReached: false });
    expect([0, 1, 5, 9, 11, 41, 100, 101, 850].map(axisTop)).toEqual([4, 4, 6, 10, 20, 50, 100, 200, 1000]);
  });
});
