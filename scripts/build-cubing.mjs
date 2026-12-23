// Bundles cubing.js with esbuild into public/vendor/cubing/ (also the smart cube libraries, smartcube.js).
// Turbopack cannot bundle the cubing.js search worker; esbuild can (cubing.js
// ships an explicit esbuild workaround). The app loads this bundle at runtime
// with a native dynamic import.
import { build } from "esbuild";
import { rm, writeFile } from "node:fs/promises";

const sOutDir = "public/vendor/cubing";

// The TwistyPlayer's 3D code (three.js, 0.5 MB) is never used: every scramble image is 2D.
const no3d = {
  name: "no-3d",
  setup(b) {
    b.onResolve({ filter: /\/twisty-dynamic-3d-/ }, () => ({ path: "twisty-3d", namespace: "no-3d" }));
    b.onLoad({ filter: /.*/, namespace: "no-3d" }, () => ({ contents: 'throw new Error("The 3D view is not part of the bundle");' }));
  },
};
await rm(sOutDir, { recursive: true, force: true });
const { metafile } = await build({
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
  metafile: true,
  plugins: [no3d],
});

// What a first visit needs for a 3x3x3 scramble and its image. The files import each other several levels
// deep; the page asks for all of them at once instead of one level per round trip (lib/pwa/firstVisit.ts).
const M_outputs = metafile.outputs;
/** The outputs of these entry points and everything they import statically. */
function filesOf(aEntries) {
  const setFiles = new Set(
    aEntries.map((re) => {
      const sFile = Object.keys(M_outputs).find((s) => re.test(`/${M_outputs[s].entryPoint ?? ""}`));
      if (!sFile) throw new Error(`cubing.js changed: no output for ${re}`);
      return sFile;
    }),
  );
  for (const sFile of setFiles) for (const i of M_outputs[sFile].imports) if (i.kind === "import-statement") setFiles.add(i.path);
  return [...setFiles].filter((s) => M_outputs[s].bytes > 0).map((s) => s.replace(/^public/, ""));
}
const aPage = filesOf([/\/cubing-scramble-entry/, /\/cubing-twisty-entry/, /\/search-worker-entry/, /\/puzzles-dynamic-3x3x3/]);
// Only the search worker imports these; the page must not preload them as its own modules (WebKit warns).
const aWorker = filesOf([/\/inside-/, /\/search-dynamic-solve-3x3x3/]).filter((s) => !aPage.includes(s));
await writeFile(`${sOutDir}/preload.json`, JSON.stringify({ aPage, aWorker }));
