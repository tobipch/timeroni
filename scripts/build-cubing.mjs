// Bundles cubing.js with esbuild into public/vendor/cubing/.
// Turbopack cannot bundle the cubing.js search worker; esbuild can (cubing.js
// ships an explicit esbuild workaround). The app loads this bundle at runtime
// with a native dynamic import.
import { build } from "esbuild";
import { rm } from "node:fs/promises";

const sOutDir = "public/vendor/cubing";
await rm(sOutDir, { recursive: true, force: true });
await build({
  entryPoints: { scramble: "scripts/cubing-scramble-entry.ts", twisty: "scripts/cubing-twisty-entry.ts", "square1-worker": "scripts/square1-worker-entry.ts" },
  bundle: true,
  splitting: true,
  format: "esm",
  target: "es2022",
  minify: true,
  outdir: sOutDir,
  chunkNames: "chunk-[hash]",
  logLevel: "warning",
  legalComments: "linked",
});
