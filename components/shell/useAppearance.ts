"use client";
import { useEffect, useSyncExternalStore } from "react";
import { currentGradient } from "@/lib/settings/gradient";
import { getServerSettings, getSettings, subscribeSettings, themeOf } from "@/lib/settings/settings";
import { A_THEME_PROPERTY_NAMES, themeBackground, themeProperties } from "@/lib/settings/themes";

/** How often a dynamic gradient checks the clock (it changes at full hours). */
const N_GRADIENT_CHECK_MS = 60_000;


/** Keeps html[data-theme] and the theme-color metas in sync with the appearance settings. */
export function useAppearance() {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const theme = themeOf(settings);
  const nFontWeight = settings.nFontWeight;
  useEffect(() => {
    // CubeTime "Font Weight" for Recursive texts (the timer adds 200, see globals.css).
    document.documentElement.style.setProperty("--font-weight-recursive", String(nFontWeight));
  }, [nFontWeight]);
  const nFontCasual = settings.nFontCasual;
  const bFontCursive = settings.bFontCursive;
  useEffect(() => {
    // CubeTime "Font Casualness" / "Cursive Font": the full Recursive file is only used (and loaded) when needed.
    const elRoot = document.documentElement;
    elRoot.style.setProperty("--font-casual", String(nFontCasual));
    elRoot.style.setProperty("--font-cursive", bFontCursive ? "1" : "0");
    if (nFontCasual > 0 || bFontCursive) elRoot.dataset.fontFull = "";
    else delete elRoot.dataset.fontFull;
  }, [nFontCasual, bFontCursive]);
  const themePreset = settings.themePreset;
  useEffect(() => {
    // Theme preset: its colours as --p-* custom properties (globals.css falls back to the original look).
    const elRoot = document.documentElement;
    for (const sName of A_THEME_PROPERTY_NAMES) elRoot.style.removeProperty(sName);
    for (const [sName, sValue] of Object.entries(themeProperties(themePreset))) elRoot.style.setProperty(sName, sValue);
  }, [themePreset]);
  const bStaticGradient = settings.bStaticGradient;
  useEffect(() => {
    // CubeTime "Gradient": static = the theme's blue gradient; dynamic = follows the time of day.
    const elRoot = document.documentElement;
    if (bStaticGradient) {
      elRoot.style.removeProperty("--color-gradient-from");
      elRoot.style.removeProperty("--color-gradient-to");
      return;
    }
    const apply = () => {
      const [sFrom, sTo] = currentGradient(false, new Date());
      elRoot.style.setProperty("--color-gradient-from", sFrom);
      elRoot.style.setProperty("--color-gradient-to", sTo);
    };
    apply();
    const nTimer = window.setInterval(apply, N_GRADIENT_CHECK_MS);
    return () => window.clearInterval(nTimer);
  }, [bStaticGradient]);
  useEffect(() => {
    const elRoot = document.documentElement;
    if (theme) elRoot.dataset.theme = theme;
    else delete elRoot.dataset.theme;
    for (const elMeta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      // Without an override each meta keeps the colour of its own media query.
      const sMedia = elMeta.media.includes("light") ? "light" : "dark";
      elMeta.content = themeBackground(themePreset, theme ?? sMedia);
    }
  }, [theme, themePreset]);
}
