"use client";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { backgroundVersion, loadBackground, subscribeBackground } from "@/lib/platform/backgroundImage";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";

/**
 * The background image (Settings > Appearance > Background Image) behind the timer, or every tab. Fixed
 * below the page; while it shows, html[data-bg-on] makes the body transparent and cards translucent
 * (globals.css). The picture comes from IndexedDB as an object URL.
 */
export function BackgroundLayer() {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const nVersion = useSyncExternalStore(subscribeBackground, backgroundVersion, () => 0);
  const sPath = usePathname();
  const [sUrl, setUrl] = useState<string | null>(null);
  const bWanted = settings.bBgImage;

  useEffect(() => {
    if (!bWanted) return;
    let bCancelled = false;
    let sCreated: string | null = null;
    loadBackground().then(
      (blob) => {
        if (bCancelled) return;
        sCreated = blob ? URL.createObjectURL(blob) : null;
        setUrl(sCreated);
      },
      (cause: unknown) => {
        // No IndexedDB (private mode): the app shows its normal background.
        console.warn("Background image not loaded:", cause);
      },
    );
    return () => {
      bCancelled = true;
      if (sCreated) URL.revokeObjectURL(sCreated);
      setUrl(null);
    };
  }, [bWanted, nVersion]);

  const bOn = bWanted && sUrl !== null && (settings.bgScope === "all" || sPath === "/");
  const nDim = settings.nBgDim;
  const nCards = settings.nBgCardOpacity;
  // Before the first paint of the new tab: iOS picks the status bar's colour when its frame appears (PageMain).
  useLayoutEffect(() => {
    const elRoot = document.documentElement;
    if (!bOn) {
      delete elRoot.dataset.bgOn;
      return;
    }
    elRoot.dataset.bgOn = "";
    elRoot.style.setProperty("--bg-dim", String(nDim / 100));
    elRoot.style.setProperty("--bg-card-opacity", `${nCards}%`);
    return () => {
      delete elRoot.dataset.bgOn;
    };
  }, [bOn, nDim, nCards]);

  if (!bOn || !sUrl) return null;
  return (
    <div className="bg-layer" aria-hidden="true" data-testid="bg-layer">
      <div className="bg-layer-img" style={{ backgroundImage: `url("${sUrl}")`, filter: settings.nBgBlur ? `blur(${settings.nBgBlur}px)` : undefined }} />
      <div className="bg-layer-dim" />
    </div>
  );
}
