// Bundled by scripts/build-cubing.mjs into public/vendor/cubing/ (see CLAUDE.md).
import { setSearchDebug } from "cubing/search";

// In the esbuild bundle only the esbuild worker workaround works; try it first so
// the browser does not log failed requests for the other strategies.
setSearchDebug({
  logPerf: false,
  allowLegacyPatternsForWorkerInstantiation: true,
  prioritizeEsbuildWorkaroundForWorkerInstantiation: true,
  showWorkerInstantiationWarnings: false,
});

export { randomScrambleForEvent } from "cubing/scramble";
