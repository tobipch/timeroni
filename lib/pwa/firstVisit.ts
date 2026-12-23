import { readFileSync } from "node:fs";
import path from "node:path";

export interface PreloadList {
  /** Modules of the page itself. */
  aPage: string[];
  /** Modules that only the search worker imports. */
  aWorker: string[];
}

/** Files of the first 3x3x3 scramble and its image, written by scripts/build-cubing.mjs. */
export function readPreloadList(sRoot: string): PreloadList {
  try {
    return JSON.parse(readFileSync(path.join(sRoot, "public", "vendor", "cubing", "preload.json"), "utf8")) as PreloadList;
  } catch (error) {
    // Only a shortcut: without the list the files load one after the other, as they are imported.
    console.warn("No preload list for cubing.js", error);
    return { aPage: [], aWorker: [] };
  }
}

/**
 * Inline script of the first visit to the timer (no service worker yet, so nothing is cached): asks for the
 * scramble code while the app still loads. Low priority, so the app itself comes first.
 * The worker's files only go into the HTTP cache: a module preload counts for the page alone.
 */
export function firstVisitScript({ aPage, aWorker }: PreloadList): string {
  return (
    `if(location.pathname==="/"&&!(navigator.serviceWorker&&navigator.serviceWorker.controller)){` +
    `${JSON.stringify(aPage)}.forEach(function(u){var l=document.createElement("link");l.rel="modulepreload";l.href=u;l.setAttribute("fetchpriority","low");document.head.append(l)});` +
    // A failed request does not matter here: the worker asks for the file itself.
    `${JSON.stringify(aWorker)}.forEach(function(u){fetch(u,{priority:"low"}).then(function(r){return r.arrayBuffer()}).catch(function(){})})}`
  );
}
