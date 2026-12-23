import { collectPrecache } from "@/lib/pwa/precache";
import { serviceWorkerSource } from "@/lib/pwa/serviceWorkerSource";

// Generated once at build time (like other static files); reads the built assets from disk.
export const dynamic = "force-static";

export function GET(): Response {
  const sSource =
    process.env.NODE_ENV === "production"
      ? (() => {
          const { sVersion, aUrls, M_hashes } = collectPrecache(process.cwd());
          return serviceWorkerSource(sVersion, aUrls, M_hashes);
        })()
      : "/* Development: no service worker caching. */\n";
  return new Response(sSource, {
    headers: { "Content-Type": "application/javascript; charset=utf-8" },
  });
}
