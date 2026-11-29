"use client";
import { useEffect, useSyncExternalStore } from "react";
import { getServerSettings, getSettings, subscribeSettings, themeOf } from "@/lib/settings/settings";

const M_THEME_COLOR = { light: "#f0f2fa", dark: "#000000" } as const;

/** Keeps html[data-theme] and the theme-color metas in sync with the appearance settings. */
export function useAppearance() {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const theme = themeOf(settings);
  const nFontWeight = settings.nFontWeight;
  useEffect(() => {
    // CubeTime "Font Weight" for Recursive texts (the timer adds 200, see globals.css).
    document.documentElement.style.setProperty("--font-weight-recursive", String(nFontWeight));
  }, [nFontWeight]);
  useEffect(() => {
    const elRoot = document.documentElement;
    if (theme) elRoot.dataset.theme = theme;
    else delete elRoot.dataset.theme;
    for (const elMeta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      // Without an override each meta keeps the colour of its own media query.
      const sMedia = elMeta.media.includes("light") ? "light" : "dark";
      elMeta.content = M_THEME_COLOR[theme ?? sMedia];
    }
  }, [theme]);
}
