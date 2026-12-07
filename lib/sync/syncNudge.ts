import * as z from "zod/mini";
import { N_DAY_MS } from "@/lib/export/backupReminder";

/*
 * Sync nudge (user request, approved mock-up "Sync Nudge"): regular users without an account get a card
 * after a real new best single, suggesting WCA sync. Rare on purpose: once, then again at the earliest 30
 * days after it was last shown, never after three "Not now"; not in the same week as the backup reminder.
 * State on this device only (localStorage).
 */

export const N_NUDGE_MIN_SOLVES = 100;
const N_NUDGE_MIN_SESSION_SOLVES = 25;
const N_NUDGE_MIN_AGE_MS = 7 * N_DAY_MS;
const N_NUDGE_PAUSE_MS = 30 * N_DAY_MS;
const N_NUDGE_MAX_DISMISSALS = 3;
const N_NUDGE_BACKUP_GAP_MS = 7 * N_DAY_MS;
/** The card follows the confetti after this delay. */
export const N_NUDGE_DELAY_MS = 1500;

const S_KEY = "timeroni.syncNudge.v1";

const nudgeStateSchema = z.object({
  nShownAt: z.catch(z.number().check(z.int(), z.gte(0)), 0),
  nDismissed: z.catch(z.number().check(z.int(), z.gte(0)), 0),
});
export type NudgeState = z.infer<typeof nudgeStateSchema>;

export interface NudgeInput {
  state: NudgeState;
  nNow: number;
  /** Sync is configured on the server and nobody is signed in. */
  bSignInOffered: boolean;
  bOnline: boolean;
  bZen: boolean;
  /** The new solve is a best single of its session. */
  bBest: boolean;
  /** Solves of the session before the new one. */
  nSessionSolvesBefore: number;
  /** When the app was first used on this device (oldest session). */
  nFirstUseAt: number;
  /** The backup reminder's due time (settings; 0 = not started). */
  nBackupReminderAt: number;
}

/** Every condition that needs no database read; the total solve count is checked after it. */
export function isSyncNudgeDue(input: NudgeInput): boolean {
  const { state, nNow } = input;
  if (!input.bSignInOffered || !input.bOnline || input.bZen || !input.bBest) return false;
  if (input.nSessionSolvesBefore < N_NUDGE_MIN_SESSION_SOLVES) return false;
  if (input.nFirstUseAt <= 0 || nNow - input.nFirstUseAt < N_NUDGE_MIN_AGE_MS) return false;
  if (state.nDismissed >= N_NUDGE_MAX_DISMISSALS) return false;
  if (state.nShownAt > 0 && nNow - state.nShownAt < N_NUDGE_PAUSE_MS) return false;
  // Not in the same week as the backup reminder (due within a week, or due / snoozed within the last one).
  return input.nBackupReminderAt <= 0 || Math.abs(nNow - input.nBackupReminderAt) >= N_NUDGE_BACKUP_GAP_MS;
}

/** The backup reminder waits while the nudge was shown within the last week. */
export function isNudgeRecent(state: NudgeState, nNow: number): boolean {
  return state.nShownAt > 0 && nNow - state.nShownAt < N_NUDGE_BACKUP_GAP_MS;
}

export function readNudgeState(): NudgeState {
  try {
    return nudgeStateSchema.parse(JSON.parse(localStorage.getItem(S_KEY) ?? "{}"));
  } catch (error) {
    // Unreadable (private mode, broken JSON): start over; the next write replaces it.
    console.warn("Sync nudge: state not readable", error);
    return { nShownAt: 0, nDismissed: 0 };
  }
}

function writeNudgeState(state: NudgeState): void {
  try {
    localStorage.setItem(S_KEY, JSON.stringify(state));
  } catch (error) {
    // Storage full or blocked: the card may come back sooner, nothing else.
    console.warn("Sync nudge: state not saved", error);
  }
}

export function markNudgeShown(nNow: number): void {
  writeNudgeState({ ...readNudgeState(), nShownAt: nNow });
}

export function markNudgeDismissed(): void {
  const state = readNudgeState();
  writeNudgeState({ ...state, nDismissed: state.nDismissed + 1 });
}
