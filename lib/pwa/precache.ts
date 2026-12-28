import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/** App pages; all are statically prerendered and precached as the offline app shell. */
export const A_APP_PAGES = ["/", "/times", "/stats", "/sessions", "/settings", "/tools", "/export", "/import"] as const;

export interface PrecacheManifest {
  sVersion: string;
  aUrls: string[];
  /** Content hash per asset (pages have none): an update takes unchanged files from the installed version. */
  M_hashes: Record<string, string>;
}

function listFiles(sDir: string): string[] {
  let aEntries: string[];
  try {
    aEntries = readdirSync(sDir);
  } catch {
    // Directory absent (e.g. vendor bundle not built): nothing to precache from it.
    return [];
  }
  return aEntries.flatMap((sName) => {
    const sPath = path.join(sDir, sName);
    return statSync(sPath).isDirectory() ? listFiles(sPath) : [sPath];
  });
}

/**
 * Collects everything the app needs offline: built Next.js assets, the cubing.js
 * bundle, icons, the tool tutorial screenshots, the audio worklet, the manifest and the prerendered pages. The version is a hash
 * over all asset contents, so every deployment with changed files gets a new
 * service worker (and therefore a new cache).
 */
export function collectPrecache(sRoot: string): PrecacheManifest {
  const hash = createHash("sha256");
  const M_hashes: Record<string, string> = {};
  const aAssets: { sUrl: string; sFile: string }[] = [
    ...listFiles(path.join(sRoot, ".next", "static")).map((sFile) => ({
      sFile,
      sUrl: `/_next/static/${path.relative(path.join(sRoot, ".next", "static"), sFile).split(path.sep).join("/")}`,
    })),
    ...["vendor", "icons", "tutorials", "worklets"].flatMap((sSub) =>
      listFiles(path.join(sRoot, "public", sSub)).map((sFile) => ({
        sFile,
        sUrl: `/${path.relative(path.join(sRoot, "public"), sFile).split(path.sep).join("/")}`,
      })),
    ),
  ]
    .filter((a) => !a.sUrl.endsWith(".map") && !a.sUrl.endsWith(".LICENSE.txt"))
    .sort((a, b) => a.sUrl.localeCompare(b.sUrl));

  for (const asset of aAssets) {
    const content = readFileSync(asset.sFile);
    hash.update(asset.sUrl);
    hash.update(content);
    M_hashes[asset.sUrl] = createHash("sha256").update(content).digest("hex").slice(0, 12);
  }
  return {
    sVersion: hash.digest("hex").slice(0, 16),
    aUrls: [...A_APP_PAGES, "/manifest.webmanifest", ...aAssets.map((a) => a.sUrl)],
    M_hashes,
  };
}
