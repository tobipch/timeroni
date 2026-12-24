/**
 * A signal that aborts a request after nMs. On a phone between two networks a request can hang for minutes
 * without an error. (AbortSignal.timeout is missing in Safari before 16.)
 */
export function timeoutSignal(nMs: number): AbortSignal {
  const controller = new AbortController();
  setTimeout(() => controller.abort(new DOMException(`No answer after ${Math.round(nMs / 1000)} s`, "TimeoutError")), nMs);
  return controller.signal;
}
