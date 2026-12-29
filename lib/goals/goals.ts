import * as z from "zod/mini";
import { A_EVENT_IDS } from "@/lib/scramble/events";
import { DNF, effectiveMs, type TimedResult } from "@/lib/stats/average";
import { bestWindow } from "@/lib/stats/daily";
import { sessionMean } from "@/lib/stats/summary";

/*
 * Goals (user request, approved prototype "Timeroni Tools", without the challenge calendar): daily goals
 * that count the solves of linked sessions; a pop-up on the timer when one is reached. Goals live in the
 * synced settings (one record), so they follow the user to other devices.
 */

export const A_GOAL_TYPES = ["solves", "avg", "single", "mean", "minutes"] as const;
export type GoalType = (typeof A_GOAL_TYPES)[number];

export const N_MAX_GOALS = 20;
const N_DAY_MS = 86_400_000;

const goalSchema = z.object({
  id: z.string().check(z.minLength(1), z.maxLength(40)),
  type: z.enum(A_GOAL_TYPES),
  /** Solves (solves), minutes (minutes), the N of AoN (avg) or the least number of solves (mean). */
  nCount: z.number().check(z.int(), z.gte(1), z.lte(10_000)),
  /** Time to beat (avg, single, mean): "sub" = at or below. */
  nTargetMs: z.optional(z.number().check(z.int(), z.gte(1), z.lte(N_DAY_MS))),
  event: z.enum(A_EVENT_IDS),
  aSessionIds: z.array(z.string().check(z.minLength(1), z.maxLength(64))).check(z.maxLength(50)),
});
export type Goal = z.infer<typeof goalSchema>;

/** Settings field: invalid goals are dropped one by one, never the whole list. */
export const goalsSchema = z.catch(z.pipe(z.array(z.unknown()), z.transform((a) => a.flatMap((raw) => {
    const parsed = goalSchema.safeParse(raw);
    return parsed.success ? [parsed.data] : [];
  }).slice(0, N_MAX_GOALS))), []);

/** Goals after a merge of sessions: links to the merged sessions point to the kept one. */
export function relinkGoals(aGoals: readonly Goal[], aFromIds: readonly string[], sToId: string): Goal[] {
  return aGoals.map((g) => (g.aSessionIds.some((s) => aFromIds.includes(s)) ? { ...g, aSessionIds: [...new Set(g.aSessionIds.map((s) => (aFromIds.includes(s) ? sToId : s)))] } : g));
}

export const M_AVERAGE_SIZES = [3, 5, 12, 25, 50, 100] as const;

export interface GoalProgress {
  bDone: boolean;
  /** 0 ... 1 for the bar. */
  nFraction: number;
  /** Current value: solves, minutes or a time in ms (null: none yet). */
  nValue: number | null;
}

/** Progress of a goal from today's solves of its sessions (oldest first). */
export function goalProgress(goal: Goal, aToday: readonly TimedResult[]): GoalProgress {
  const aValues = aToday.map(effectiveMs);
  const nTarget = goal.nTargetMs ?? 0;
  const timeGoal = (nValue: number | null, bEnough = true): GoalProgress => {
    if (nValue === null || nValue === DNF) return { bDone: false, nFraction: 0, nValue: null };
    const bDone = bEnough && nValue <= nTarget;
    return { bDone, nFraction: bDone ? 1 : Math.min(0.95, nTarget / nValue), nValue };
  };
  switch (goal.type) {
    case "solves":
      return { bDone: aToday.length >= goal.nCount, nFraction: Math.min(1, aToday.length / goal.nCount), nValue: aToday.length };
    case "minutes": {
      // FMC results are move counts, not durations.
      const nMinutes = goal.event === "333fm" ? 0 : aToday.reduce((n, s) => n + s.timeMs, 0) / 60_000;
      return { bDone: nMinutes >= goal.nCount, nFraction: Math.min(1, nMinutes / goal.nCount), nValue: nMinutes };
    }
    case "single": {
      const aOk = aValues.filter((n) => n !== DNF);
      return timeGoal(aOk.length > 0 ? Math.min(...aOk) : null);
    }
    case "avg":
      return timeGoal(bestWindow(aValues, goal.nCount));
    case "mean": {
      const progress = timeGoal(sessionMean(aValues), aToday.length >= goal.nCount);
      return aToday.length >= goal.nCount ? progress : { ...progress, nFraction: Math.min(progress.nFraction, aToday.length / goal.nCount) };
    }
  }
}

/** The goal as a short title ("30 solves", "Ao12 sub 11.80"). */
export function goalTitle(goal: Goal, formatTime: (nMs: number) => string): string {
  // FMC targets are move counts (moves x 1000, as the results).
  const sTarget = goal.event === "333fm" ? `${Math.round((goal.nTargetMs ?? 0) / 1000)} moves` : formatTime(goal.nTargetMs ?? 0);
  switch (goal.type) {
    case "solves":
      return `${goal.nCount} ${goal.nCount === 1 ? "solve" : "solves"}`;
    case "minutes":
      return `${goal.nCount} ${goal.nCount === 1 ? "minute" : "minutes"} solving`;
    case "single":
      return `Single sub ${sTarget}`;
    case "avg":
      return `Ao${goal.nCount} sub ${sTarget}`;
    case "mean":
      return `Mean sub ${sTarget} (${goal.nCount}+ solves)`;
  }
}

/** Goals that newly count as done: done now, not announced yet today. */
export function newlyDone(aGoals: readonly Goal[], mProgress: ReadonlyMap<string, GoalProgress>, aAnnounced: readonly string[]): Goal[] {
  return aGoals.filter((goal) => mProgress.get(goal.id)?.bDone === true && !aAnnounced.includes(goal.id));
}
