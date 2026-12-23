"use client";
import { useEffect } from "react";
import { releaseWakeLock, requestWakeLock } from "@/lib/platform/wakeLock";

/** Mounted users: on a page change the next one may be there before the last one is gone. */
let nUsers = 0;

/** Keeps the screen on while the component is mounted; asked for again when the app comes back to the front. */
export function useWakeLock(): void {
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") void requestWakeLock();
    };
    document.addEventListener("visibilitychange", onVisibility);
    nUsers++;
    void requestWakeLock();
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (--nUsers === 0) void releaseWakeLock();
    };
  }, []);
}
