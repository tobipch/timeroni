import { averageOfValues, DNF, effectiveMs } from "@/lib/stats/average";
import { groupByDay, shiftKey, weekdayOf, type DailySolve } from "@/lib/stats/daily";
import { rollingAverage } from "@/lib/stats/rolling";
import { A_MONTHS, A_WEEKDAYS } from "@/lib/stats/timeGroups";
import { goalProgress, type Goal } from "./goals";

/*
 * How many solves a time goal (single, average, mean) took, day by day (user request 2027-01-01). Worked out
 * from the stored solves, nothing extra is saved: it covers the time before the goal was set, always measured
 * against the goal as it is now.
 */

export const isTimeGoal = (goal: Goal): boolean => goal.type === "avg" || goal.type === "single" || goal.type === "mean";

/** The number of the day's solve (1 = first, DNFs count) that first reached a time goal; null = not reached. */
export function solvesToReach(goal: Goal, aValues: readonly number[]): number | null {
  const nTarget = goal.nTargetMs ?? 0;
  const count = (nIndex: number) => (nIndex < 0 ? null : nIndex + 1);
  if (goal.type === "single") return count(aValues.findIndex((n) => n <= nTarget));
  if (goal.type === "avg") {
    const aRolling = rollingAverage(aValues, goal.nCount);
    // The rolling sum may be off by a rounding error, so windows close to the target are computed exactly.
    return count(aRolling.findIndex((n, i) => n !== null && n <= nTarget + 1 && (averageOfValues(aValues.slice(i + 1 - goal.nCount, i + 1)) as number) <= nTarget));
  }
  if (goal.type !== "mean") return null;
  let nSum = 0;
  let nFinished = 0;
  return count(
    aValues.findIndex((n, i) => {
      if (n !== DNF) {
        nSum += n;
        nFinished++;
      }
      return i + 1 >= goal.nCount && nFinished > 0 && nSum / nFinished <= nTarget;
    }),
  );
}

export interface GoalDay {
  sKey: string;
  nSolves: number;
  nReachedAfter: number | null;
  /** Best single / average or the mean of the day; null = none (too few solves, only DNFs). */
  nValue: number | null;
}

/** Every day with solves of the goal, oldest first. */
export function goalDays(goal: Goal, aSolves: readonly DailySolve[], nDayStartHour: number): GoalDay[] {
  return [...groupByDay(aSolves, nDayStartHour)].map(([sKey, aDay]) => ({
    sKey,
    nSolves: aDay.length,
    nReachedAfter: solvesToReach(goal, aDay.map(effectiveMs)),
    nValue: goalProgress(goal, aDay).nValue,
  }));
}

export interface GoalSummary {
  nDays: number;
  nReached: number;
  /** Mean number of solves on the days that reached the goal; null = none did. */
  nAverage: number | null;
  nFewest: number | null;
}

/** Today counts only once the goal is reached: until then the day is still open. */
export function summarizeGoalDays(aDays: readonly GoalDay[], sToday: string): GoalSummary {
  const aNeeded = aDays.map((d) => d.nReachedAfter).filter((n): n is number => n !== null);
  return {
    nDays: aDays.filter((d) => d.sKey !== sToday || d.nReachedAfter !== null).length,
    nReached: aNeeded.length,
    nAverage: aNeeded.length === 0 ? null : aNeeded.reduce((a, b) => a + b, 0) / aNeeded.length,
    nFewest: aNeeded.length === 0 ? null : Math.min(...aNeeded),
  };
}

const A_GOAL_PERIODS = ["30 days", "3 months", "1 year", "All"] as const;
export type GoalPeriod = (typeof A_GOAL_PERIODS)[number];

/** One bar of the chart: a day, a week (3 months) or a month (1 year, All); empty ones have no days. */
export interface GoalBucket {
  sKey: string;
  sLabel: string;
  /** Short label for the axis. */
  sShort: string;
  aDays: GoalDay[];
}

const N_WEEKS = 13;
const monthName = (sKey: string) => A_MONTHS[Number(sKey.slice(5, 7)) - 1] as string;
const dayMonth = (sKey: string) => `${Number(sKey.slice(8))} ${monthName(sKey)}`;
const mondayOf = (sKey: string) => shiftKey(sKey, -weekdayOf(sKey));
/** First days of the months from sFrom's to sTo's. */
function monthKeys(sFrom: string, sTo: string): string[] {
  const aOut: string[] = [];
  for (let s = `${sFrom.slice(0, 7)}-01`; s <= sTo; s = `${shiftKey(s, 31).slice(0, 7)}-01`) aOut.push(s);
  return aOut;
}
/** 1 year = this month and the eleven before. */
const yearStart = (sToday: string) => monthKeys(shiftKey(`${sToday.slice(0, 7)}-01`, -340), sToday).slice(-12)[0] as string;

/** The periods that show more than the one before them. */
export function goalPeriods(aDays: readonly GoalDay[], sToday: string): GoalPeriod[] {
  const sFirst = aDays[0]?.sKey ?? sToday;
  const aStarts = [shiftKey(sToday, -29), shiftKey(mondayOf(sToday), -7 * (N_WEEKS - 1)), yearStart(sToday)];
  return A_GOAL_PERIODS.filter((_, i) => i === 0 || sFirst < (aStarts[i - 1] as string));
}

export function goalBuckets(aDays: readonly GoalDay[], period: GoalPeriod, sToday: string): GoalBucket[] {
  let aOut: GoalBucket[];
  let keyOf = (sKey: string) => sKey;
  if (period === "30 days") {
    aOut = Array.from({ length: 30 }, (_, i) => shiftKey(sToday, i - 29)).map((sKey) => ({
      sKey,
      sLabel: sKey === sToday ? "Today" : `${A_WEEKDAYS[(weekdayOf(sKey) + 1) % 7]} ${dayMonth(sKey)}`,
      sShort: sKey === sToday ? "Today" : dayMonth(sKey),
      aDays: [],
    }));
  } else if (period === "3 months") {
    const sMonday = mondayOf(sToday);
    keyOf = mondayOf;
    aOut = Array.from({ length: N_WEEKS }, (_, i) => shiftKey(sMonday, 7 * (i - N_WEEKS + 1))).map((sKey) => ({ sKey, sLabel: `${dayMonth(sKey)} - ${dayMonth(shiftKey(sKey, 6))}`, sShort: dayMonth(sKey), aDays: [] }));
  } else {
    keyOf = (sKey) => `${sKey.slice(0, 7)}-01`;
    const sFrom = period === "1 year" ? yearStart(sToday) : (aDays[0]?.sKey ?? sToday);
    aOut = monthKeys(sFrom, sToday).map((sKey) => ({ sKey, sLabel: `${monthName(sKey)} ${sKey.slice(0, 4)}`, sShort: `${monthName(sKey)} ${sKey.slice(2, 4)}`, aDays: [] }));
  }
  const mBuckets = new Map(aOut.map((b) => [b.sKey, b]));
  for (const day of aDays) mBuckets.get(keyOf(day.sKey))?.aDays.push(day);
  return aOut;
}

/** Height of a bucket's bar: solves it took on average, or (never reached) solves done per day; null = no solves. */
export function bucketBar(bucket: GoalBucket): { nSolves: number; bReached: boolean } | null {
  if (bucket.aDays.length === 0) return null;
  const aReached = bucket.aDays.filter((d) => d.nReachedAfter !== null);
  const bReached = aReached.length > 0;
  const aValues = bReached ? aReached.map((d) => d.nReachedAfter as number) : bucket.aDays.map((d) => d.nSolves);
  return { nSolves: aValues.reduce((a, b) => a + b, 0) / aValues.length, bReached };
}

/** Top of the scale: the next even 1, 2, 3, 4, 5, 6, 8 or 10 x a power of ten, so its half is a whole number too. */
export function axisTop(nMax: number): number {
  const nPower = 10 ** Math.floor(Math.log10(Math.max(1, nMax)));
  const nTop = [1, 2, 3, 4, 5, 6, 8, 10].map((n) => n * nPower).find((n) => n >= nMax && n % 2 === 0);
  return Math.max(4, nTop ?? 10 * nPower);
}
