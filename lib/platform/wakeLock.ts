/**
 * Screen Wake Lock with a silent fallback where the API is missing.
 * The browser releases the lock when the page is hidden, so callers request it
 * again on visibilitychange.
 */
let sentinel: WakeLockSentinel | null = null;
let pPending: Promise<boolean> | null = null;
let bWanted = false;

export function isWakeLockSupported(): boolean {
  return typeof navigator !== "undefined" && "wakeLock" in navigator;
}

async function acquire(): Promise<boolean> {
  try {
    const next = await navigator.wakeLock.request("screen");
    // Released (or superseded) while the request was pending.
    if (!bWanted || (sentinel && !sentinel.released)) {
      await next.release();
      return bWanted;
    }
    sentinel = next;
    return true;
  } catch (error: unknown) {
    // Expected when e.g. battery saver or permissions block it; the timer works without it.
    console.info("Wake lock unavailable:", error instanceof Error ? error.message : error);
    return false;
  }
}

export function requestWakeLock(): Promise<boolean> {
  bWanted = true;
  if (!isWakeLockSupported() || document.visibilityState !== "visible") return Promise.resolve(false);
  if (sentinel && !sentinel.released) return Promise.resolve(true);
  pPending ??= acquire().finally(() => {
    pPending = null;
  });
  return pPending;
}

export async function releaseWakeLock(): Promise<void> {
  bWanted = false;
  const current = sentinel;
  sentinel = null;
  if (current && !current.released) await current.release();
}
