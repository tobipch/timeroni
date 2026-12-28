"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { getServerSettings, getSettings, subscribeSettings, themeOf } from "@/lib/settings/settings";

/** After the fade of a tab change (160 ms). */
const N_DELAY_MS = 250;
const N_SHOW_MS = 300;

/**
 * Installed iPhone apps (iOS 26+) colour the status bar from the fixed element at the top of the page, but look again
 * only when a fixed element appears or disappears, and kept the colour of the timer's background picture on the other
 * tabs (user reports 2026-12-24 and 2026-12-28). So after a tab or colour change a strip in the page's background
 * colour stands at the top for a moment: nobody sees it there, and iOS looks twice. Never on the timer (its picture
 * may show there, and nothing may lie over it) nor while the picture is behind every tab.
 */
export function StatusBarRefresh() {
  const sPath = usePathname();
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const bPicture = sPath === "/" || (settings.bBgImage && settings.bgScope === "all");
  const sLook = `${sPath} ${themeOf(settings) ?? ""} ${settings.themePreset}`;
  const [sShown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (bPicture) return;
    const nShow = window.setTimeout(() => setShown(sLook), N_DELAY_MS);
    const nHide = window.setTimeout(() => setShown(null), N_DELAY_MS + N_SHOW_MS);
    return () => {
      window.clearTimeout(nShow);
      window.clearTimeout(nHide);
      setShown(null);
    };
  }, [bPicture, sLook]);
  // iOS takes only full-width, opaque elements of more than 10 px.
  return sShown === sLook && !bPicture ? <div aria-hidden="true" data-testid="status-bar-refresh" className="fixed inset-x-0 top-0 z-30 h-3 bg-bg" /> : null;
}
