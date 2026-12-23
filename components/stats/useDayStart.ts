"use client";
import { useCallback, useSyncExternalStore } from "react";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import { dayStartMs } from "@/lib/stats/daily";

/** Longest wait before the clock is looked at again (a timer over days is not reliable on phones). */
const N_RECHECK_MS = 10 * 60_000;

/** Start of the current day ("Day Starts At"); changes when a new day begins, also with the app left open. */
export function useDayStart(): number {
  const nHour = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings).nDayStartHour;
  const subscribe = useCallback((listener: () => void) => {
    const id = window.setInterval(listener, N_RECHECK_MS);
    document.addEventListener("visibilitychange", listener);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", listener);
    };
  }, []);
  return useSyncExternalStore(subscribe, () => dayStartMs(Date.now(), nHour), () => Infinity);
}
