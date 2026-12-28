/**
 * A touch that begins on the timer surface belongs to the timer. The stop brings the hidden controls back
 * while the finger is still down, and browsers send the click of the touch to whatever is under the finger
 * when it lifts (a tab, the scramble). Cancelling the end of the touch, which always goes to the element it
 * began on, suppresses that click. (preventDefault on pointerdown does not.) Returns the removal.
 */
export function preventGhostClicks(elSurface: HTMLElement): () => void {
  const onTouchEnd = (e: TouchEvent) => {
    if (e.cancelable) e.preventDefault();
  };
  elSurface.addEventListener("touchend", onTouchEnd, { passive: false });
  return () => elSurface.removeEventListener("touchend", onTouchEnd);
}
