/**
 * Swipe recognition for the timer surface (pure, no DOM).
 * A press that moves further than N_SWIPE_START_PX is a swipe, never a hold.
 * The direction is the dominant axis of the total movement at release.
 */

export type SwipeDirection = "left" | "right" | "up" | "down";

/** CubeTime's "Gesture Activation Distance" default (setting range 20 ... 300 px). */
export const N_DEFAULT_GESTURE_PX = 50;
/** Minimum distance along the dominant axis for a swipe to trigger an action (default). */
export const N_SWIPE_MIN_PX = N_DEFAULT_GESTURE_PX;
/** Movement after which a press counts as a swipe and cancels the hold: half the activation distance. */
export const N_SWIPE_START_PX = N_DEFAULT_GESTURE_PX / 2;

export function isSwipeStarted(nDx: number, nDy: number, nDistancePx: number = N_DEFAULT_GESTURE_PX): boolean {
  return Math.hypot(nDx, nDy) >= nDistancePx / 2;
}

export function classifySwipe(nDx: number, nDy: number, nDistancePx: number = N_DEFAULT_GESTURE_PX): SwipeDirection | null {
  const nAbsX = Math.abs(nDx);
  const nAbsY = Math.abs(nDy);
  if (Math.max(nAbsX, nAbsY) < nDistancePx) return null;
  // Diagonal movements are ambiguous: require the dominant axis to be clearly larger.
  if (nAbsX >= nAbsY * 1.2) return nDx < 0 ? "left" : "right";
  if (nAbsY >= nAbsX * 1.2) return nDy < 0 ? "up" : "down";
  return null;
}
