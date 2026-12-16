/** "New" in the session quick switch: the Sessions tab opens "Add New Session" once it is shown. */
const S_EVENT = "timeroni:new-session";
let bPending = false;

export function requestNewSession(): void {
  bPending = true;
  window.dispatchEvent(new Event(S_EVENT));
}

/** Calls `onRequest` for a pending request now and for later ones; returns the unsubscribe function. */
export function onNewSessionRequest(onRequest: () => void): () => void {
  const check = () => {
    if (!bPending) return;
    bPending = false;
    onRequest();
  };
  check();
  window.addEventListener(S_EVENT, check);
  return () => window.removeEventListener(S_EVENT, check);
}
