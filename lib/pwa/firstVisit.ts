import { readFileSync } from "node:fs";
import path from "node:path";

/** Files of the first 3x3x3 scramble and its image, written by scripts/build-cubing.mjs. */
export function readPreloadList(sRoot: string): string[] {
  try {
    return JSON.parse(readFileSync(path.join(sRoot, "public", "vendor", "cubing", "preload.json"), "utf8")) as string[];
  } catch (error) {
    // Only a shortcut: without the list the files load one after the other, as they are imported.
    console.warn("No preload list for cubing.js", error);
    return [];
  }
}

/**
 * Inline script of the first visit to the timer (no service worker yet, so nothing is cached): asks for the
 * scramble code while the app still loads. Low priority, so the app itself comes first.
 */
export function firstVisitScript(aUrls: readonly string[]): string {
  return `if(location.pathname==="/"&&!(navigator.serviceWorker&&navigator.serviceWorker.controller))${JSON.stringify(aUrls)}.forEach(function(u){var l=document.createElement("link");l.rel="modulepreload";l.href=u;l.setAttribute("fetchpriority","low");document.head.append(l)})`;
}
