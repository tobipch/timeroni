import { trainSetName } from "@/lib/algs/setNames";
import { recentMean, type TrainerState } from "@/lib/algs/trainer";
import type { GoalProgress } from "@/lib/goals/goals";
import { codeSchema } from "@/lib/prestige/protocol";
import { score, sessionWinners, type VersusSession } from "@/lib/versus/model";

/*
 * The live line of a tile in the Tools list (user decision 2026-12-17: tiles C with the state of list B).
 * Each helper returns null when there is nothing to show; the tile then shows its short description.
 */

/** The set in use and the mean of its cases' recent means, once the set has times. */
export function algTrainerStatus(state: TrainerState): { sSet: string; nMeanMs: number } | null {
  const sPrefix = `${state.sSet}:`;
  const aMeans = Object.entries(state.mTimes)
    // PLL keeps its times under the bare case name, the other sets under "set:case".
    .filter(([sKey]) => (state.sSet === "pll" ? !sKey.includes(":") : sKey.startsWith(sPrefix)))
    .map(([, aTimes]) => recentMean(aTimes))
    .filter((n): n is number => n !== null);
  if (aMeans.length === 0) return null;
  return { sSet: trainSetName(state.sSet), nMeanMs: aMeans.reduce((a, b) => a + b, 0) / aMeans.length };
}

/** The newest Versus game with rounds that nobody has won yet, with its score. */
export function versusStatus(aSessions: readonly VersusSession[]): { sId: string; sText: string } | null {
  const open = aSessions.filter((s) => s.rounds.length > 0 && sessionWinners(s) === null).sort((a, b) => b.updatedAt - a.updatedAt)[0];
  if (!open) return null;
  const aScore = score(open);
  const sText = open.players.length === 2 ? `${open.players[0]} ${aScore[0]} : ${aScore[1]} ${open.players[1]}` : open.players.map((s, i) => `${s} ${aScore[i]}`).join(", ");
  return { sId: open.id, sText };
}

export function goalsStatus(nGoals: number, mProgress: ReadonlyMap<string, GoalProgress>): string | null {
  if (nGoals === 0) return null;
  const nDone = [...mProgress.values()].filter((p) => p.bDone).length;
  return `${nDone} of ${nGoals} done today`;
}

/** The room code stored in a rooms tool's identity (the tool goes back into it when opened). */
export function storedRoom(sRaw: string | null): string | null {
  if (!sRaw) return null;
  try {
    const raw: unknown = JSON.parse(sRaw);
    const room = typeof raw === "object" && raw !== null && "room" in raw ? raw.room : null;
    const parsed = codeSchema.safeParse(room);
    return parsed.success ? parsed.data : null;
  } catch (error) {
    // Broken JSON: the tool itself starts a new identity; the tile shows its description.
    console.warn("Tools: stored room not readable", error);
    return null;
  }
}
