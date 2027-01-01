import { A_APP_PAGES } from "./precache";
import { S_SHARE_ACTION, S_SHARE_CACHE, S_SHARE_ENTRY, S_SHARE_FIELD, S_SHARE_PARAM } from "./shareTarget";

/**
 * Source of the service worker (plain JS, no imports). App-shell model:
 * - install: precache every asset of this build into "timeroni-<version>"
 *   (all or nothing); the new worker then WAITS until the user accepts the update. Files that are the same
 *   as in the installed version are copied from its cache, so an update downloads only what changed
 * - activate: drop caches of older versions, take control of open pages
 * - fetch: precached URLs and app pages come from the cache (offline start);
 *   everything else goes to the network untouched (e.g. future sync API calls)
 * - tab switches (Next.js RSC requests) of the app pages: from the cache too (stored at install next to the
 *   pages, so they always fit this build). Next.js forgets its prefetched pages after 5 minutes; without
 *   this every tab tap after a few solves would wait for the network
 * - other RSC requests: network with a time limit; on a failure or timeout the
 *   request fails at once, so Next.js loads the page itself (from the cache) instead of waiting on a
 *   connection that hangs (weak signal, captive wifi); after a timeout the network is skipped for a while
 * - share target: a POST to the share action keeps the file in its own cache for /import
 */
/** A tab switch waits this long for the network before Next.js loads the cached page instead. */
const N_RSC_TIMEOUT_MS = 3000;
/** After a timeout, tab switches skip the network this long (each would wait again otherwise). */
const N_RSC_PAUSE_MS = 30_000;

/** Written after the build, so it is not part of the precache list. */
const S_PAGE_DATA = "/page-data.json";

export function serviceWorkerSource(sVersion: string, aUrls: readonly string[], M_hashes: Readonly<Record<string, string>>): string {
  return `/* Timeroni service worker, generated at build time. */
const CACHE = ${JSON.stringify(`timeroni-${sVersion}`)};
const PRECACHE = ${JSON.stringify(aUrls)};
const PAGES = ${JSON.stringify(A_APP_PAGES)};
const PRECACHED = new Set(PRECACHE);
const HASHES = ${JSON.stringify(M_hashes)};
/** Cache entry with the HASHES of a completely stored version. */
const HASH_ENTRY = "/__hashes";
/** The content is part of these names: the browser's own copy (the page just loaded it) is always right. */
const IMMUTABLE = /^\\/(_next\\/static|vendor\\/cubing\\/chunk-)/;
const RSC_PARTS = ["", "/_tree", "/_index", "/__PAGE__"];
const SHARE = ${JSON.stringify({ sAction: S_SHARE_ACTION, sField: S_SHARE_FIELD, sCache: S_SHARE_CACHE, sEntry: S_SHARE_ENTRY, sParam: S_SHARE_PARAM })};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      const installed = await installedVersions();
      await Promise.all(PRECACHE.map((url) => storeFile(cache, installed, url)));
      await cache.put(HASH_ENTRY, new Response(JSON.stringify(HASHES)));
      const packed = await packedPages();
      await Promise.all(PAGES.flatMap((page) => RSC_PARTS.map((part) => storePacked(cache, packed, page, part))));
    }),
  );
});

/** The other versions on this device with the hashes of their files. */
async function installedVersions() {
  const names = (await caches.keys()).filter((name) => name.startsWith("timeroni-") && name !== CACHE);
  const versions = await Promise.all(
    names.map(async (name) => {
      const cache = await caches.open(name);
      const entry = await cache.match(HASH_ENTRY);
      return entry && { cache, hashes: await entry.json() };
    }),
  );
  return versions.filter(Boolean);
}

async function storeFile(cache, installed, url) {
  const same = HASHES[url] && installed.find((version) => version.hashes[url] === HASHES[url]);
  const copy = same && (await same.cache.match(url));
  if (copy) return cache.put(url, copy);
  const response = await fetch(url, { cache: IMMUTABLE.test(url) ? "default" : "reload" });
  if (!response.ok) throw new Error("Could not store " + url + ": HTTP " + response.status);
  return cache.put(url, response);
}

/** Cache key of an app page's RSC answer: "" = the whole page, else the prefetched part. */
const rscKey = (page, part) => "/__rsc" + page + "?part=" + part;

/** The part as Next.js names it in the request header. */
const segmentOf = (page, part) => (part === "/__PAGE__" && page !== "/" ? page + part : part);

/** All parts of all pages in one file (scripts/page-data.mjs); {} = not there, then each is asked for. */
async function packedPages() {
  try {
    const response = await fetch(${JSON.stringify(S_PAGE_DATA)}, { cache: "no-store" });
    return response.ok ? await response.json() : {};
  } catch (error) {
    console.info("Page data not packed:", error);
    return {};
  }
}

function storePacked(cache, packed, page, part) {
  const body = packed[page] && packed[page][part];
  if (typeof body !== "string") return storeRsc(cache, page, part);
  // The headers Next.js reads: a part counts as prefetched only with "postponed: 2".
  const headers = { "content-type": "text/x-component", "x-nextjs-prerender": "1", ...(part ? { "x-nextjs-postponed": "2" } : { "x-nextjs-stale-time": "300" }) };
  return cache.put(rscKey(page, part), new Response(body, { headers }));
}

async function storeRsc(cache, page, part) {
  try {
    const headers = { RSC: "1" };
    if (part) Object.assign(headers, { "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": segmentOf(page, part) });
    // no-store: the same URL gives different answers per header. Without the "_rsc" hash the Next.js server
    // redirects once to the right one.
    const response = await fetch(page, { headers, cache: "no-store" });
    if (response.status !== 200 || !(response.headers.get("content-type") || "").startsWith("text/x-component")) return;
    // Stored as a new response: no redirect mark, and the body is already decoded.
    const stored = new Headers(response.headers);
    for (const name of ["content-encoding", "content-length", "vary"]) stored.delete(name);
    await cache.put(rscKey(page, part), new Response(await response.blob(), { headers: stored }));
  } catch (error) {
    // Not required for the app to work: this request then goes to the network as before.
    console.info("Page data not stored:", page, part, error);
  }
}

async function storedRsc(request, url) {
  const page = url.pathname.length > 1 ? url.pathname.replace(/\\/$/, "") : url.pathname;
  if (!PAGES.includes(page) || [...url.searchParams.keys()].some((key) => key !== "_rsc")) return undefined;
  const segment = request.headers.get("Next-Router-Segment-Prefetch") || "";
  if (!segment && request.headers.get("Next-Router-Prefetch")) return undefined;
  const part = RSC_PARTS.find((p) => segmentOf(page, p) === segment);
  if (part === undefined) return undefined;
  return (await caches.open(CACHE)).match(rscKey(page, part));
}

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key.startsWith("timeroni-") && key !== CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

async function fromCache(request, fallbackUrl) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(fallbackUrl || request, { ignoreSearch: !!fallbackUrl });
  if (cached) return cached;
  return fetch(request);
}

async function navigate(request, url) {
  const path = url.pathname.length > 1 ? url.pathname.replace(/\\/$/, "") : url.pathname;
  if (PAGES.includes(path)) return fromCache(request, path);
  try {
    return await fetch(request);
  } catch (error) {
    // Offline on an unknown path: show the timer instead of a browser error page.
    const cache = await caches.open(CACHE);
    const shell = await cache.match("/");
    if (shell) return shell;
    throw error;
  }
}

const RSC_TIMEOUT_MS = ${N_RSC_TIMEOUT_MS};
const RSC_PAUSE_MS = ${N_RSC_PAUSE_MS};
let nRscSkipUntil = 0;

async function rsc(request, url) {
  const stored = await storedRsc(request, url);
  if (stored) return stored;
  if (Date.now() < nRscSkipUntil) return Response.error();
  const controller = new AbortController();
  const abort = () => controller.abort();
  request.signal?.addEventListener("abort", abort);
  const timer = setTimeout(abort, RSC_TIMEOUT_MS);
  try {
    return await fetch(request, { signal: controller.signal });
  } catch (error) {
    // The page cancelled it (a newer tap): nothing wrong with the network.
    if (request.signal?.aborted) throw error;
    nRscSkipUntil = Date.now() + RSC_PAUSE_MS;
    return Response.error();
  } finally {
    clearTimeout(timer);
    request.signal?.removeEventListener("abort", abort);
  }
}

async function receiveShare(request) {
  try {
    const file = (await request.formData()).get(SHARE.sField);
    if (file && typeof file !== "string") {
      const cache = await caches.open(SHARE.sCache);
      await cache.put(SHARE.sEntry, new Response(file, { headers: { "x-file-name": encodeURIComponent(file.name) } }));
    }
  } catch (error) {
    // The import page then says that nothing arrived.
    console.error("Share target failed:", error);
  }
  return Response.redirect("/import?" + SHARE.sParam + "=1", 303);
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.method === "POST" && url.pathname === SHARE.sAction) {
    event.respondWith(receiveShare(request));
    return;
  }
  if (request.method !== "GET") return;
  if (request.mode === "navigate") {
    event.respondWith(navigate(request, url));
    return;
  }
  if (request.headers.get("RSC") === "1") {
    event.respondWith(rsc(request, url));
    return;
  }
  if (!url.search && PRECACHED.has(url.pathname)) event.respondWith(fromCache(request));
});
`;
}
