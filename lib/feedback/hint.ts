import * as z from "zod/mini";

/*
 * When the feedback banner asks (user request, proposal accepted 2026-12-22): on opening the timer, for people
 * who know the app (7 days, 100 solves), at the earliest 90 days after the last answer, never after two X.
 * State on this device only (localStorage).
 */

const N_DAY_MS = 86_400_000;
export const N_FEEDBACK_MIN_SOLVES = 100;
export const N_FEEDBACK_MIN_AGE_MS = 7 * N_DAY_MS;
export const N_FEEDBACK_PAUSE_MS = 90 * N_DAY_MS;
export const N_FEEDBACK_MAX_DISMISSALS = 2;

const S_KEY = "timeroni.feedback.v1";

const stateSchema = z.object({
  /** Last X or sent feedback. */
  nAnsweredAt: z.catch(z.number().check(z.int(), z.gte(0)), 0),
  nDismissed: z.catch(z.number().check(z.int(), z.gte(0)), 0),
  sDeviceId: z.catch(z.string().check(z.regex(/^[\w-]{8,64}$/)), ""),
});
export type FeedbackState = z.infer<typeof stateSchema>;

/** Every condition that needs no database read; the total solve count is checked after it. */
export function isFeedbackDue(state: Pick<FeedbackState, "nAnsweredAt" | "nDismissed">, nFirstUseAt: number, nNow: number): boolean {
  if (nFirstUseAt <= 0 || nNow - nFirstUseAt < N_FEEDBACK_MIN_AGE_MS) return false;
  if (state.nDismissed >= N_FEEDBACK_MAX_DISMISSALS) return false;
  return state.nAnsweredAt === 0 || nNow - state.nAnsweredAt >= N_FEEDBACK_PAUSE_MS;
}

export function readFeedbackState(): FeedbackState {
  try {
    return stateSchema.parse(JSON.parse(localStorage.getItem(S_KEY) ?? "{}"));
  } catch (error) {
    // Unreadable (private mode, broken JSON): start over; the next write replaces it.
    console.warn("Feedback: state not readable", error);
    return { nAnsweredAt: 0, nDismissed: 0, sDeviceId: "" };
  }
}

function patchState(patch: Partial<FeedbackState>): void {
  try {
    localStorage.setItem(S_KEY, JSON.stringify({ ...readFeedbackState(), ...patch }));
  } catch (error) {
    // Storage full or blocked: the banner may come back sooner, nothing else.
    console.warn("Feedback: state not saved", error);
  }
}

export function markFeedbackDismissed(nNow: number): void {
  patchState({ nAnsweredAt: nNow, nDismissed: readFeedbackState().nDismissed + 1 });
}

export function markFeedbackSent(nNow: number): void {
  patchState({ nAnsweredAt: nNow });
}

/** This device's random id for the daily limit (made on the first feedback). */
export function feedbackDeviceId(): string {
  const sStored = readFeedbackState().sDeviceId;
  if (sStored) return sStored;
  const sDeviceId = crypto.randomUUID();
  patchState({ sDeviceId });
  return sDeviceId;
}

let bVisible = false;
const listeners = new Set<() => void>();

/** Shown on opening the app; the timer hides it with the next solve (it never follows a solve). */
export function setFeedbackHint(bNext: boolean): void {
  if (bVisible === bNext) return;
  bVisible = bNext;
  for (const listener of listeners) listener();
}

export function subscribeFeedbackHint(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getFeedbackHint = (): boolean => bVisible;
