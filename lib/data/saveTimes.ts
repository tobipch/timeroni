import * as z from "zod/mini";
import type { Session, Solve } from "@/lib/db/schema";
import { averageOfValues, DNF, effectiveMs, meanOfValues } from "@/lib/stats/average";

/**
 * Times of a tool (Cube Battle, Weekly Competition, Battle royale, a race) into a normal session (user request): off by
 * default (on in Battle royale, stored as "playground", and in the races between friends), a
 * per-device choice of its own for each tool. The target session is remembered per event.
 */
export type SaveTool = "battle" | "weekly" | "playground" | "race";
const storageKey = (tool: SaveTool): string => `timeroni.${tool}.save.v1`;
/** Chosen instead of a session: the next save makes a new one. */
export const S_NEW_SESSION = "new";

const saveChoiceSchema = z.object({
  bOn: z.catch(z.boolean(), false),
  /** Event -> session id. */
  mSessions: z.catch(z.record(z.string(), z.string()), {}),
});
export type SaveChoice = z.infer<typeof saveChoiceSchema>;

export function loadSaveChoice(tool: SaveTool): SaveChoice {
  // A race goes where the timer's solves go: nothing to choose, nothing stored.
  if (tool === "race") return { bOn: true, mSessions: {} };
  try {
    const sRaw = localStorage.getItem(storageKey(tool));
    const parsed = sRaw ? saveChoiceSchema.safeParse(JSON.parse(sRaw)) : null;
    if (parsed?.success) return parsed.data;
  } catch (cause: unknown) {
    // Broken JSON or storage blocked: off, as on a new device.
    console.warn("Choice 'Add to my session' not readable:", cause);
  }
  return { bOn: tool === "playground", mSessions: {} };
}

export function storeSaveChoice(tool: SaveTool, choice: SaveChoice): void {
  try {
    localStorage.setItem(storageKey(tool), JSON.stringify(choice));
  } catch (cause: unknown) {
    // Storage blocked: the choice lasts for this visit.
    console.warn("Choice 'Add to my session' not saved:", cause);
  }
}

/** Sessions a time of this event can go to: standard sessions of the event (no comp sim, phases, Timer Only). */
export function sessionsFor(aSessions: readonly Session[], sEvent: string): Session[] {
  return aSessions.filter((s) => !s.deleted && s.type === "standard" && s.event === sEvent);
}

/**
 * The session for the event: the one chosen before while it still fits, else the active session when it
 * fits, else the first fitting one; null when there is none or a new one is wanted (made on the first save).
 */
export function targetSession(aSessions: readonly Session[], active: Session | null, sEvent: string, sChosen: string | undefined): Session | null {
  if (sChosen === S_NEW_SESSION) return null;
  const aFit = sessionsFor(aSessions, sEvent);
  return aFit.find((s) => s.id === sChosen) ?? aFit.find((s) => s.id === active?.id) ?? aFit[0] ?? null;
}

const N_AVERAGE_OF = 12;
const N_AVERAGE_MIN = 3;

/** The player's average for the draw of a tournament: ao12 of the newest solves, else their mean; null below three. */
export function recentAverageMs(aSolves: readonly Solve[], sEvent: string): number | null {
  const aNewest = aSolves
    .filter((s) => s.event === sEvent && !s.deleted)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, N_AVERAGE_OF)
    .map(effectiveMs);
  const nAo12 = aNewest.length === N_AVERAGE_OF ? averageOfValues(aNewest) : null;
  if (nAo12 !== null && nAo12 !== DNF) return Math.round(nAo12);
  const aOk = aNewest.filter((n) => n !== DNF);
  return aOk.length < N_AVERAGE_MIN ? null : Math.round(meanOfValues(aOk) ?? 0) || null;
}
