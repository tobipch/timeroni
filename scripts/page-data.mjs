// Packs the prefetch answers (RSC) of the app pages into one file for the service worker: one request per update
// instead of 64 (four parts per page, and each of them redirected once). Runs after `next build`.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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

/** On Vercel `next build` ends with Vercel's own step, which moves the files out of .next into its output folder. */
const A_OUTPUTS = [path.join(process.cwd(), ".vercel", "output"), "/vercel/output", path.join(process.cwd(), ".next", "output")].map((sDir) => path.join(sDir, "functions"));
const fileOf = (sFile) => {
  const sName = path.relative(S_APP, sFile);
  return [sFile, ...A_OUTPUTS.flatMap((sDir) => [`${sName}.prerender-fallback.rsc`, sName.replace(/\.rsc$/, ".prerender-fallback.rsc"), sName].map((s) => path.join(sDir, s)))].find((s) => existsSync(s));
};

const pages = {};
for (const sPage of A_PAGES) {
  for (const [sPart, sFile] of Object.entries(filesOf(sPage))) {
    // A missing part is asked for by the worker itself.
    const sFound = fileOf(sFile);
    const sData = sFound ? readFileSync(sFound, "utf8") : "";
    // Every RSC answer starts with a row id ("0:", ":HL"); anything else in a moved file is not taken.
    if (/^[0-9a-f]*:/.test(sData)) (pages[sPage] ??= {})[sPart] = sData;
    else console.warn(`page-data: ${path.relative(process.cwd(), sFile)} is missing`);
  }
}
writeFileSync(path.join(process.cwd(), "public", "page-data.json"), JSON.stringify(pages));
console.log(`page-data: ${Object.values(pages).reduce((n, parts) => n + Object.keys(parts).length, 0)} parts of ${A_PAGES.length} pages`);
// The place changed again: show where the files are now.
if (Object.keys(pages).length < A_PAGES.length) {
  for (const sDir of [S_APP, ...A_OUTPUTS].filter((s) => existsSync(s))) {
    console.warn(`page-data: ${sDir}: ${readdirSync(sDir, { recursive: true }).filter((s) => s.includes("times")).slice(0, 12).join(", ")}`);
  }
}
