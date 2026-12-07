import { A_APP_PAGES } from "./precache";
import { S_SHARE_ACTION, S_SHARE_CACHE, S_SHARE_ENTRY, S_SHARE_FIELD, S_SHARE_PARAM } from "./shareTarget";

/**
 * Source of the service worker (plain JS, no imports). App-shell model:
 * - install: precache every asset of this build into "timeroni-<version>"
 *   (all or nothing); the new worker then WAITS until the user accepts the update
 * - activate: drop caches of older versions, take control of open pages
 * - fetch: precached URLs and app pages come from the cache (offline start);
 *   everything else goes to the network untouched (e.g. future sync API calls)
 * - share target: a POST to the share action keeps the file in its own cache for /import
 */
export function serviceWorkerSource(sVersion: string, aUrls: readonly string[]): string {
  return `/* Timeroni service worker, generated at build time. */
const CACHE = ${JSON.stringify(`timeroni-${sVersion}`)};
const PRECACHE = ${JSON.stringify(aUrls)};
const PAGES = ${JSON.stringify(A_APP_PAGES)};
const PRECACHED = new Set(PRECACHE);
const SHARE = ${JSON.stringify({ sAction: S_SHARE_ACTION, sField: S_SHARE_FIELD, sCache: S_SHARE_CACHE, sEntry: S_SHARE_ENTRY, sParam: S_SHARE_PARAM })};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: "reload" })))),
  );
});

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
  if (!url.search && PRECACHED.has(url.pathname)) event.respondWith(fromCache(request));
});
`;
}
