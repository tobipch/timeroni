/*
 * When somebody last touched this page: what asks the server regularly does it rarely while nobody is there (a tab
 * left open on a second screen, a phone kept awake by a room).
 */

const A_TYPES = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;
let nLastAt = 0;
const M_LISTENERS = new Set<() => void>();

/** Also called for what happens without a touch (Stackmat, Bluetooth timer, back from another tab). */
export function noteInput(): void {
  nLastAt = Date.now();
  for (const listener of M_LISTENERS) listener();
}
export const quietMs = (): number => Date.now() - nLastAt;

/** `listener` hears of every input until the returned function is called; cheap things only. */
export function watchInput(listener: () => void): () => void {
  if (M_LISTENERS.size === 0) {
    nLastAt = Date.now();
    for (const sType of A_TYPES) window.addEventListener(sType, noteInput, { capture: true, passive: true });
  }
  M_LISTENERS.add(listener);
  return () => {
    M_LISTENERS.delete(listener);
    if (M_LISTENERS.size === 0) for (const sType of A_TYPES) window.removeEventListener(sType, noteInput, { capture: true });
  };
}
