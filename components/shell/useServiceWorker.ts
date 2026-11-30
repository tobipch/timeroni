"use client";
import { useEffect, useSyncExternalStore } from "react";
import { getDataStore } from "@/lib/data/client";
import { SwClient, type UpdateState } from "@/lib/pwa/swClient";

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
    void sw.register();
    const onVisible = () => {
      if (document.visibilityState === "visible") sw.checkForUpdate();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const sw = typeof window === "undefined" ? null : getClient();
  const state = useSyncExternalStore(sw?.subscribe ?? noopSubscribe, sw?.getSnapshot ?? (() => noUpdate), () => noUpdate);
  return { bUpdateReady: state.bUpdateReady, applyUpdate: () => sw?.applyUpdate() };
}
