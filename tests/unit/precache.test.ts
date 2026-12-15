import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { collectPrecache } from "@/lib/pwa/precache";
import { serviceWorkerSource } from "@/lib/pwa/serviceWorkerSource";

function fixture(): string {
  const sRoot = mkdtempSync(path.join(tmpdir(), "precache-"));
  mkdirSync(path.join(sRoot, ".next/static/chunks"), { recursive: true });
  mkdirSync(path.join(sRoot, "public/vendor/cubing"), { recursive: true });
  writeFileSync(path.join(sRoot, ".next/static/chunks/a.js"), "a");
  writeFileSync(path.join(sRoot, ".next/static/chunks/a.js.map"), "map");
  writeFileSync(path.join(sRoot, "public/vendor/cubing/scramble.js"), "s");
  writeFileSync(path.join(sRoot, "public/vendor/cubing/chunk.js.LICENSE.txt"), "l");
  return sRoot;
}

describe("precache manifest", () => {
  it("lists pages, manifest and built assets without source maps; missing folders are fine", () => {
    const { aUrls, sVersion } = collectPrecache(fixture());
    expect(aUrls).toEqual(["/", "/times", "/stats", "/sessions", "/settings", "/tools", "/export", "/import", "/manifest.webmanifest", "/_next/static/chunks/a.js", "/vendor/cubing/scramble.js"]);
    expect(sVersion).toMatch(/^[0-9a-f]{16}$/);
  });

  it("changes the version when an asset changes", () => {
    const sRoot = fixture();
    const sBefore = collectPrecache(sRoot).sVersion;
    writeFileSync(path.join(sRoot, ".next/static/chunks/a.js"), "changed");
    expect(collectPrecache(sRoot).sVersion).not.toBe(sBefore);
  });

  it("embeds version and URLs in the worker source", () => {
    const sSource = serviceWorkerSource("abc", ["/", "/x.js"]);
    expect(sSource).toContain('const CACHE = "timeroni-abc";');
    expect(sSource).toContain('const PRECACHE = ["/","/x.js"];');
    expect(sSource).toContain("SKIP_WAITING");
    // Tab switches (RSC requests) wait 3 s at most, then skip the network for 30 s.
    expect(sSource).toContain("const RSC_TIMEOUT_MS = 3000;");
    expect(sSource).toContain("const RSC_PAUSE_MS = 30000;");
    expect(() => new Function(sSource)).not.toThrow();
  });
});
