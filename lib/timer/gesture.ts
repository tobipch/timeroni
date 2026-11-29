/**
 * Swipe recognition for the timer surface (pure, no DOM).
 * A press that moves further than N_SWIPE_START_PX is a swipe, never a hold.
 * The direction is the dominant axis of the total movement at release.
 */

export type SwipeDirection = "left" | "right" | "up" | "down";

/** Movement after which a press counts as a swipe (cancels the hold). */
export const N_SWIPE_START_PX = 24;
/** Minimum distance along the dominant axis for a swipe to trigger an action. */
export const N_SWIPE_MIN_PX = 48;

export function isSwipeStarted(nDx: number, nDy: number): boolean {
  return Math.hypot(nDx, nDy) >= N_SWIPE_START_PX;
}

export function classifySwipe(nDx: number, nDy: number): SwipeDirection | null {
  const nAbsX = Math.abs(nDx);
  const nAbsY = Math.abs(nDy);
  if (Math.max(nAbsX, nAbsY) < N_SWIPE_MIN_PX) return null;
  // Diagonal movements are ambiguous: require the dominant axis to be clearly larger.
  if (nAbsX >= nAbsY * 1.2) return nDx < 0 ? "left" : "right";
  if (nAbsY >= nAbsX * 1.2) return nDy < 0 ? "up" : "down";
  return null;
}
