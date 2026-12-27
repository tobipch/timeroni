import { dayKey } from "@/lib/stats/daily";

/*
 * When the recap "Your early days" is out and when the timer invites to it (small: the timer page loads this,
 * the recap itself only when it is needed).
 */

/** Last day of the recap and the day it comes out. */
export const S_RECAP_DAY = "2026-12-31";
/** The invitation on the timer comes until this day; the card on the account page stays. */
const S_INVITE_UNTIL = "2027-01-14";
const S_KEY = "timeroni.recap2026";

/** By the device's local date. */
export const isRecapOut = (nNow: number): boolean => dayKey(nNow, 0) >= S_RECAP_DAY;

function isInviteSeen(): boolean {
  try {
    return localStorage.getItem(S_KEY) !== null;
  } catch (error: unknown) {
    // Blocked storage: it would come back on every start.
    console.warn("Recap: not readable", error);
    return true;
  }
}

export const isInviteDue = (nNow: number): boolean => isRecapOut(nNow) && dayKey(nNow, 0) <= S_INVITE_UNTIL && !isInviteSeen();

export function markInviteSeen(): void {
  try {
    localStorage.setItem(S_KEY, "1");
  } catch (error: unknown) {
    console.warn("Recap: not saved", error);
  }
}
