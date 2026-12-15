// Bundles cubing.js with esbuild into public/vendor/cubing/ (also the smart cube libraries, smartcube.js).
// Turbopack cannot bundle the cubing.js search worker; esbuild can (cubing.js
// ships an explicit esbuild workaround). The app loads this bundle at runtime
// with a native dynamic import.
import { build } from "esbuild";
import { rm } from "node:fs/promises";

const sOutDir = "public/vendor/cubing";
await rm(sOutDir, { recursive: true, force: true });
await build({
  entryPoints: { scramble: "scripts/cubing-scramble-entry.ts", twisty: "scripts/cubing-twisty-entry.ts", "solver-worker": "scripts/solver-worker-entry.ts", smartcube: "scripts/smartcube-entry.ts" },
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
