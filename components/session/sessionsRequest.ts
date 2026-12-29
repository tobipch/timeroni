/** Something another page asks the Sessions tab to open once it is shown: "New" in the quick switch, "Merge Sessions" after an import. */
type SessionsRequest = "new" | "merge";
const S_EVENT = "timeroni:sessions-request";
let pending: SessionsRequest | null = null;

export function requestOnSessions(request: SessionsRequest): void {
  pending = request;
  window.dispatchEvent(new Event(S_EVENT));
}

/** Calls `onRequest` for a pending request now and for later ones; returns the unsubscribe function. */
export function onSessionsRequest(onRequest: (request: SessionsRequest) => void): () => void {
  const check = () => {
    if (pending === null) return;
    const request = pending;
    pending = null;
    onRequest(request);
  };
  check();
  window.addEventListener(S_EVENT, check);
  return () => window.removeEventListener(S_EVENT, check);
}
