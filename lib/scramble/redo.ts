/**
 * "Redo scramble" in the Time Detail: the scramble to show on the timer once it opens for this
 * session (kept in memory only; the timer takes it once). The timer may already be open (Time
 * Detail from the timer's stats card), so it also listens.
 */
let pending: { sSessionId: string; sScramble: string } | null = null;
const M_LISTENERS = new Set<() => void>();

export function requestRedo(sSessionId: string, sScramble: string): void {
  pending = { sSessionId, sScramble };
  for (const listener of M_LISTENERS) listener();
}

/** The pending scramble for this session, removed on reading; null when there is none. */
export function takeRedo(sSessionId: string): string | null {
  if (!pending || pending.sSessionId !== sSessionId) return null;
  const sScramble = pending.sScramble;
  pending = null;
  return sScramble;
}

/** Calls `listener` after every request; returns the unsubscribe function. */
export function subscribeRedo(listener: () => void): () => void {
  M_LISTENERS.add(listener);
  return () => {
    M_LISTENERS.delete(listener);
  };
}
