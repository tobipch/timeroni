// Packs the prefetch answers (RSC) of the app pages into one file for the service worker: one request per update
// instead of 64 (four parts per page, and each of them redirected once). Runs after `next build`.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const S_APP = path.join(process.cwd(), ".next", "server", "app");
/** As in lib/pwa/precache.ts (A_APP_PAGES); tests/unit/precache.test.ts compares them. */
const A_PAGES = ["/", "/times", "/stats", "/sessions", "/settings", "/tools", "/export", "/import"];
/** Part -> file; the names of lib/pwa/serviceWorkerSource.ts (RSC_PARTS). */
const filesOf = (sPage) => {
  const sName = sPage === "/" ? "index" : sPage.slice(1);
  const sSegments = path.join(S_APP, `${sName}.segments`);
  return {
    "": path.join(S_APP, `${sName}.rsc`),
    "/_tree": path.join(sSegments, "_tree.segment.rsc"),
    "/_index": path.join(sSegments, "_index.segment.rsc"),
    "/__PAGE__": path.join(sSegments, sPage === "/" ? "" : sName, "__PAGE__.segment.rsc"),
  };
};

const pages = {};
for (const sPage of A_PAGES) {
  for (const [sPart, sFile] of Object.entries(filesOf(sPage))) {
    // A missing part is asked for by the worker itself.
    if (existsSync(sFile)) (pages[sPage] ??= {})[sPart] = readFileSync(sFile, "utf8");
    else console.warn(`page-data: ${path.relative(process.cwd(), sFile)} is missing`);
  }
}
writeFileSync(path.join(process.cwd(), "public", "page-data.json"), JSON.stringify(pages));
console.log(`page-data: ${Object.values(pages).reduce((n, parts) => n + Object.keys(parts).length, 0)} parts of ${A_PAGES.length} pages`);
