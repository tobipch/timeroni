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

import { KPattern } from "cubing/kpuzzle";
import { cube2x2x2, cube3x3x3, puzzles } from "cubing/puzzles";
import { experimentalSolve2x2x2, experimentalSolve3x3x3IgnoringCenters, solveMegaminx, solvePyraminx, solveSkewb } from "cubing/search";

/**
 * Subset scrambles (lib/scramble/subsets.ts builds the state): solves a 3x3x3 state given as edge and
 * corner arrays (centers solved) and returns the inverted solution, i.e. a scramble that produces it.
 */
export async function scrambleFor3x3x3State(data: { EDGES: { pieces: number[]; orientation: number[] }; CORNERS: { pieces: number[]; orientation: number[] } }): Promise<string> {
  const kpuzzle = await cube3x3x3.kpuzzle();
  const solved = kpuzzle.defaultPattern();
  const pattern = new KPattern(kpuzzle, { ...solved.patternData, EDGES: data.EDGES, CORNERS: data.CORNERS });
  const solution = await experimentalSolve3x3x3IgnoringCenters(pattern);
  // Inverting turns "B2" into "B2'": the same move, written the usual way.
  return solution.invert().toString().replace(/2'/g, "2");
}

/** The same for a 2x2x2 state (corners only). */
export async function scrambleFor2x2x2State(corners: { pieces: number[]; orientation: number[] }): Promise<string> {
  const kpuzzle = await cube2x2x2.kpuzzle();
  const pattern = new KPattern(kpuzzle, { CORNERS: corners });
  const solution = await experimentalSolve2x2x2(pattern);
  return solution.invert().toString().replace(/2'/g, "2");
}

/** Pyraminx state (lib/scramble/pyraminx.ts: EDGES, CORNERS = centers, CORNERS2 = tips). */
export async function scrambleForPyraminxState(data: Record<"EDGES" | "CORNERS" | "CORNERS2", { pieces: number[]; orientation: number[] }>): Promise<string> {
  const kpuzzle = await (puzzles.pyraminx as NonNullable<typeof puzzles.pyraminx>).kpuzzle();
  const solution = await solvePyraminx(new KPattern(kpuzzle, data));
  return solution.invert().toString();
}

/** Skewb: the state a move sequence reaches (lib/scramble/skewb.ts), solved and inverted. */
export async function scrambleForSkewbAlg(sAlg: string): Promise<string> {
  const kpuzzle = await (puzzles.skewb as NonNullable<typeof puzzles.skewb>).kpuzzle();
  const solution = await solveSkewb(kpuzzle.defaultPattern().applyAlg(sAlg));
  return solution.invert().toString();
}

/** Megaminx state (lib/scramble/megaminx.ts: CORNERS, EDGES; centers solved). */
export async function scrambleForMegaminxState(data: Record<"CORNERS" | "EDGES", { pieces: number[]; orientation: number[] }>): Promise<string> {
  const kpuzzle = await (puzzles.megaminx as NonNullable<typeof puzzles.megaminx>).kpuzzle();
  const solution = await solveMegaminx(new KPattern(kpuzzle, { ...kpuzzle.defaultPattern().patternData, ...data }));
  return solution.invert().toString();
}
