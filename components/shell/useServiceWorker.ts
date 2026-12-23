"use client";
import { useEffect, useSyncExternalStore } from "react";
import { getDataStore } from "@/lib/data/client";
import { S_SCRAMBLE_MARK } from "@/lib/vitals/collect";
import { SwClient, type UpdateState } from "@/lib/pwa/swClient";

/** A first visit waits this long for the first scramble before the worker downloads the whole app. */
const N_FIRST_VISIT_WAIT_MS = 10_000;
/** ... and then until the page has settled (scramble image, tabs); the download would make it stutter. */
const N_SETTLE_MS = 3000;

/**
 * Runs fn once the page has what it needs: at once with an installed worker; on a first visit after the first
 * scramble, because storing the whole app for offline use competes with it for a slow connection.
 */
function afterFirstScramble(fn: () => void): () => void {
  if (navigator.serviceWorker.controller || typeof PerformanceObserver === "undefined") {
    fn();
    return () => undefined;
  }
  let bDone = false;
  const stop = () => {
    bDone = true;
    observer.disconnect();
    window.clearTimeout(nTimeout);
  };
  const run = () => {
    if (bDone) return;
    stop();
    fn();
  };
  const observer = new PerformanceObserver((list) => {
    if (list.getEntriesByName(S_SCRAMBLE_MARK).length === 0) return;
    observer.disconnect();
    window.clearTimeout(nTimeout);
    nTimeout = window.setTimeout(run, N_SETTLE_MS);
  });
  let nTimeout = window.setTimeout(run, N_FIRST_VISIT_WAIT_MS);
  observer.observe({ type: "mark", buffered: true });
  return stop;
}

let client: SwClient | null = null;
const noUpdate: UpdateState = { bUpdateReady: false };
const noopSubscribe = () => () => undefined;

function getClient(): SwClient | null {
  if (client) return client;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  client = new SwClient({
    container: navigator.serviceWorker,
    reload: () => window.location.reload(),
    onError: (sMessage) => getDataStore().logError("pwa", sMessage),
  });
  return client;
}

/** Registers the service worker once (production only) and exposes the update state. */
export function useServiceWorker(): { bUpdateReady: boolean; applyUpdate: () => void } {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      // A worker left over from a production build on the same origin would serve stale files.
      void navigator.serviceWorker?.getRegistrations().then((aRegs) => aRegs.forEach((r) => void r.unregister()));
      return;
    }
    const sw = getClient();
    if (!sw) return;
    const cancel = afterFirstScramble(() => void sw.register());
    const onVisible = () => {
      if (document.visibilityState === "visible") sw.checkForUpdate();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancel();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const sw = typeof window === "undefined" ? null : getClient();
  const state = useSyncExternalStore(sw?.subscribe ?? noopSubscribe, sw?.getSnapshot ?? (() => noUpdate), () => noUpdate);
  return { bUpdateReady: state.bUpdateReady, applyUpdate: () => sw?.applyUpdate() };
}
