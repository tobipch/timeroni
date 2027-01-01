import { getDataStore } from "@/lib/data/client";
import type { Solve } from "@/lib/db/schema";
import { effectiveMs } from "@/lib/stats/average";
import { dayKey, dayStartMs } from "@/lib/stats/daily";
import { getSettings } from "@/lib/settings/settings";
import { goalProgress, newlyDone, type Goal, type GoalProgress } from "./goals";
import { goalDays, solvesToReach, type GoalDay } from "./history";

/*
 * Browser side of the goals: today's solves of the linked sessions (only the goal's event: playground
 * sessions mix events) and the goals already announced today (localStorage, device state).
 */

const S_KEY = "timeroni.goals.v1";

interface Announced {
  sDay: string;
  aIds: string[];
}

function readAnnounced(sDay: string): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(S_KEY) ?? "null");
    if (typeof raw === "object" && raw !== null && "sDay" in raw && raw.sDay === sDay && "aIds" in raw && Array.isArray(raw.aIds)) {
      return raw.aIds.filter((s): s is string => typeof s === "string");
    }
  } catch (error) {
    // Unreadable (private mode, broken JSON): nothing announced yet; the next write replaces it.
    console.warn("Goals: announced list not readable", error);
  }
  return [];
}

function writeAnnounced(value: Announced): void {
  try {
    localStorage.setItem(S_KEY, JSON.stringify(value));
  } catch (error) {
    // Storage full or blocked: a goal may be announced twice today, nothing else.
    console.warn("Goals: announced list not saved", error);
  }
}

export interface GoalToday extends GoalProgress {
  nSolves: number;
  /** Time goals: the solve of the day that first reached it. */
  nReachedAfter: number | null;
}

const solvesOf = async (goal: Goal, nSince: number): Promise<Solve[]> => (await getDataStore().getSolvesSince(goal.aSessionIds, nSince)).filter((s) => s.event === goal.event);

/** Every day of a goal since its sessions' first solve, oldest first. */
export async function loadGoalDays(goal: Goal): Promise<GoalDay[]> {
  return goalDays(goal, await solvesOf(goal, 0), getSettings().nDayStartHour);
}

/** Progress of every goal for today. */
export async function loadProgress(aGoals: readonly Goal[], nNow: number = Date.now()): Promise<Map<string, GoalToday>> {
  const nSince = dayStartMs(nNow, getSettings().nDayStartHour);
  const mOut = new Map<string, GoalToday>();
  for (const goal of aGoals) {
    const aSolves = (await solvesOf(goal, nSince)).sort((a, b) => a.createdAt - b.createdAt);
    mOut.set(goal.id, { ...goalProgress(goal, aSolves), nSolves: aSolves.length, nReachedAfter: solvesToReach(goal, aSolves.map(effectiveMs)) });
  }
  return mOut;
}

export interface GoalNews {
  aDone: Goal[];
  nDoneToday: number;
  nTotal: number;
  /** Solves the first of them took today (time goals only). */
  nReachedAfter: number | null;
}

/** After a saved solve: goals of this session reached by it (each announced once a day). */
export async function checkGoals(sSessionId: string, nNow: number = Date.now()): Promise<GoalNews | null> {
  const aGoals = getSettings().goals;
  if (!aGoals.some((g) => g.aSessionIds.includes(sSessionId))) return null;
  const mProgress = await loadProgress(aGoals, nNow);
  const sDay = dayKey(nNow, getSettings().nDayStartHour);
  const aAnnounced = readAnnounced(sDay);
  const aDone = newlyDone(aGoals.filter((g) => g.aSessionIds.includes(sSessionId)), mProgress, aAnnounced);
  if (aDone.length === 0) return null;
  writeAnnounced({ sDay, aIds: [...aAnnounced, ...aDone.map((g) => g.id)] });
  return { aDone, nDoneToday: aGoals.filter((g) => mProgress.get(g.id)?.bDone).length, nTotal: aGoals.length, nReachedAfter: mProgress.get(aDone[0]?.id ?? "")?.nReachedAfter ?? null };
}
