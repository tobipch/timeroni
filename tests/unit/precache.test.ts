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

  it("hashes every asset by content; pages have no hash", () => {
    const sRoot = fixture();
    const { M_hashes } = collectPrecache(sRoot);
    expect(Object.keys(M_hashes)).toEqual(["/_next/static/chunks/a.js", "/vendor/cubing/scramble.js"]);
    writeFileSync(path.join(sRoot, "public/vendor/cubing/scramble.js"), "changed");
    const after = collectPrecache(sRoot).M_hashes;
    expect(after["/_next/static/chunks/a.js"]).toBe(M_hashes["/_next/static/chunks/a.js"]);
    expect(after["/vendor/cubing/scramble.js"]).not.toBe(M_hashes["/vendor/cubing/scramble.js"]);
  });

  it("changes the version when an asset changes", () => {
    const sRoot = fixture();
    const sBefore = collectPrecache(sRoot).sVersion;
    writeFileSync(path.join(sRoot, ".next/static/chunks/a.js"), "changed");
    expect(collectPrecache(sRoot).sVersion).not.toBe(sBefore);
  });

  it("embeds version and URLs in the worker source", () => {
    const sSource = serviceWorkerSource("abc", ["/", "/x.js"], { "/x.js": "h1" });
    expect(sSource).toContain('const CACHE = "timeroni-abc";');
    expect(sSource).toContain('const PRECACHE = ["/","/x.js"];');
    expect(sSource).toContain("SKIP_WAITING");
    // Tab switches (RSC requests) wait 3 s at most, then skip the network for 30 s.
    expect(sSource).toContain("const RSC_TIMEOUT_MS = 3000;");
    expect(sSource).toContain("const RSC_PAUSE_MS = 30000;");
    expect(() => new Function(sSource)).not.toThrow();
  });
});

/** Runs a worker's install step with fake caches (name -> URL -> text) and a fake server. */
async function install(sVersion: string, M_hashes: Record<string, string>, caches: Map<string, Map<string, string>>, sFailing = "") {
  const aFetched: string[] = [];
  const cacheOf = (sName: string) => {
    const m = caches.get(sName) ?? new Map<string, string>();
    caches.set(sName, m);
    return {
      match: async (sUrl: string) => (m.has(sUrl) ? new Response(m.get(sUrl)) : undefined),
      put: async (sUrl: string, response: Response) => void m.set(sUrl, await response.text()),
    };
  };
  let pInstall: Promise<unknown> = Promise.resolve();
  const self = {
    addEventListener: (sType: string, fn: (e: { waitUntil: (p: Promise<unknown>) => void }) => void) => {
      if (sType === "install") fn({ waitUntil: (p) => (pInstall = p) });
    },
  };
  const fetchFake = async (sUrl: string, init: RequestInit) => {
    // The pages' RSC answers are not part of this test.
    if (init.headers) return new Response("", { status: 404 });
    aFetched.push(`${sUrl} ${init.cache}`);
    return new Response(`${sUrl} of ${sVersion}`, { status: sUrl === sFailing ? 500 : 200 });
  };
  const sSource = serviceWorkerSource(sVersion, ["/", ...Object.keys(M_hashes)], M_hashes);
  new Function("self", "caches", "fetch", "console", sSource)(self, { keys: async () => [...caches.keys()], open: async (s: string) => cacheOf(s) }, fetchFake, { info: () => undefined });
  await pInstall;
  return aFetched;
}

describe("service worker install", () => {
  const S_CHUNK = "/_next/static/chunks/a.js";
  const S_ENTRY = "/vendor/cubing/scramble.js";

  it("takes unchanged files from the installed version and loads pages and changed files", async () => {
    const caches = new Map<string, Map<string, string>>([["share-inbox", new Map()]]);
    expect(await install("v1", { [S_CHUNK]: "1", [S_ENTRY]: "1" }, caches)).toEqual(["/ reload", `${S_CHUNK} default`, `${S_ENTRY} reload`]);
    expect(await install("v2", { [S_CHUNK]: "1", [S_ENTRY]: "2" }, caches)).toEqual(["/ reload", `${S_ENTRY} reload`]);
    expect(caches.get("timeroni-v2")?.get(S_CHUNK)).toBe(`${S_CHUNK} of v1`);
    expect(caches.get("timeroni-v2")?.get(S_ENTRY)).toBe(`${S_ENTRY} of v2`);
  });

  it("loads everything next to a version without hashes, and fails as a whole", async () => {
    const caches = new Map([["timeroni-old", new Map([[S_CHUNK, "old"]])]]);
    await expect(install("v1", { [S_CHUNK]: "1" }, caches, S_CHUNK)).rejects.toThrow("HTTP 500");
    // The incomplete version is not used as a source.
    expect(await install("v2", { [S_CHUNK]: "1" }, caches)).toEqual(["/ reload", `${S_CHUNK} default`]);
  });
});
