import type { NextConfig } from "next";

const bProduction = process.env.NODE_ENV === "production";

/*
 * Static CSP (no nonces, so pages stay statically prerendered and precachable).
 * Inline scripts are needed for the Next.js bootstrap; everything else is locked
 * to this origin. 'wasm-unsafe-eval' is needed by the cubing.js scramble search.
 * Only in production: the dev server needs eval for hot reloading.
 */
const S_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  // WCA avatars (signed-in account): uploaded pictures (the default one is drawn by WcaAvatar).
  "img-src 'self' data: blob: https://avatars.worldcubeassociation.org https://www.worldcubeassociation.org",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** Build shown with problems on the admin page: "2026-12-23 397c3b5" on Vercel. */
const S_COMMIT = process.env.VERCEL_GIT_COMMIT_SHA;
const S_VERSION = S_COMMIT ? `${new Date().toISOString().slice(0, 10)} ${S_COMMIT.slice(0, 7)}` : "dev";

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: S_VERSION },
  reactStrictMode: true,
  poweredByHeader: false,
  // Do not let `next dev` write AGENTS.md into the repo; CLAUDE.md is the project guide.
  agentRules: false,
  // Weekly Competition: cubing.js starts its search worker from its own files, which Turbopack cannot bundle.
  serverExternalPackages: ["cubing"],
  outputFileTracingIncludes: { "/api/weekly": ["./node_modules/cubing/dist/**/*.js", "./node_modules/cubing/package.json", "./node_modules/random-uint-below/**/*", "./node_modules/@cubing/lazy-promise/**/*"] },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(self), geolocation=(), payment=(), usb=(), screen-wake-lock=(self)",
          },
          ...(bProduction ? [{ key: "Content-Security-Policy", value: S_CSP }] : []),
        ],
      },
      {
        // Content hash in the name (esbuild): never asked for again, also not by the search worker.
        source: "/vendor/cubing/:sFile(chunk-[A-Z0-9]+\\.js)",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        // The browser must always check for a new service worker.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
