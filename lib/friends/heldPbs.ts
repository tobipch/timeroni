import * as z from "zod/mini";
import { eventSchema, pbsSchema, penaltySchema, solveIdSchema, timeSchema } from "@/lib/play/protocol";
import type { Solve } from "@/lib/db/schema";

/*
 * PBs wait a moment before the friends hear of them (user request 2027-01-01): a wrong stop is deleted or made a DNF
 * meanwhile, and nobody is told. Kept on the device, so a PB just before the app is closed is told at the next start.
 */

export const N_HOLD_MS = 30_000;
/** Older than this at the next start: no news any more. */
const N_STALE_MS = 86_400_000;
const S_KEY = "timeroni.friends.pbs";

const heldSchema = z.object({
  id: solveIdSchema,
  event: eventSchema,
  pbs: pbsSchema,
  nDueAt: z.number(),
  /** The stored solve, looked up again before it is told; null = from a race, which has ids of its own. */
  solve: z.nullable(z.object({ sessionId: z.string(), createdAt: z.number(), timeMs: timeSchema, penalty: penaltySchema })),
});
export type HeldPb = z.infer<typeof heldSchema>;
/** `sMe`: whose PBs they are (another account may sign in on this device). */
const storedSchema = z.object({ sMe: z.string(), aHeld: z.array(heldSchema) });

/** With the PBs the solve has now: none = not told at all. A changed solve does not wait longer. */
export function holdPb(aHeld: readonly HeldPb[], next: Omit<HeldPb, "nDueAt">, nNow: number): HeldPb[] {
  const nDueAt = aHeld.find((h) => h.id === next.id)?.nDueAt ?? nNow + N_HOLD_MS;
  const aOthers = aHeld.filter((h) => h.id !== next.id);
  return next.pbs.length > 0 ? [...aOthers, { ...next, nDueAt }] : aOthers;
}

/** Whether the solve is still stored as it was judged. */
export const isUnchanged = ({ id, solve }: HeldPb, aSolves: readonly Solve[]): boolean => solve === null || aSolves.some((s) => s.id === id && s.timeMs === solve.timeMs && s.penalty === solve.penalty);

export function readHeld(sMe: string, nNow: number): HeldPb[] {
  try {
    const parsed = storedSchema.safeParse(JSON.parse(localStorage.getItem(S_KEY) ?? "null"));
    return parsed.success && parsed.data.sMe === sMe ? parsed.data.aHeld.filter((h) => nNow - h.nDueAt < N_STALE_MS) : [];
  } catch (cause: unknown) {
    // Storage blocked or damaged: only the PBs of this visit are told.
    console.warn("Friends: held PBs not readable", cause);
    return [];
  }
}

export function writeHeld(sMe: string, aHeld: readonly HeldPb[]): void {
  try {
    if (aHeld.length > 0) localStorage.setItem(S_KEY, JSON.stringify({ sMe, aHeld }));
    else localStorage.removeItem(S_KEY);
  } catch (cause: unknown) {
    // Storage blocked: they are told as long as the app stays open.
    console.warn("Friends: held PBs not stored", cause);
  }
}
