/**
 * When an Alg Trainer case is done on a smart cube, in the trainer's frame (yellow on top, green in front;
 * the last layer is U; 3BLD: white on top). Every goal allows a final U turn (AUF); OLL, COLL and CMLL leave their open part.
 */
import { applyFaceTurn, solvedState, type CubeState } from "@/lib/scramble/subsets";

type Goal = (state: CubeState) => boolean;

const solvedPiece = (state: CubeState, orbit: "EDGES" | "CORNERS", n: number) => state[orbit].pieces[n] === n && state[orbit].orientation[n] === 0;
const A_U = [0, 1, 2, 3];
const A_NOT_U_EDGES = [4, 5, 6, 7, 8, 9, 10, 11];
const A_D_CORNERS = [4, 5, 6, 7];

/** Some U turn (none included) makes the check true. */
const withAuf = (check: Goal): Goal => (state) => [0, 1, 2, 3].some((k) => check(applyFaceTurn(state, "U", k)));

const allSolved: Goal = (state) => {
  const solved = solvedState();
  return (["EDGES", "CORNERS"] as const).every((orbit) => state[orbit].pieces.every((n, i) => n === solved[orbit].pieces[i] && state[orbit].orientation[i] === 0));
};
const f2l = (state: CubeState) => A_NOT_U_EDGES.every((n) => solvedPiece(state, "EDGES", n)) && A_D_CORNERS.every((n) => solvedPiece(state, "CORNERS", n));

/** M2: done after the target's algorithm; the M2 that solves the cube may follow. */
const solvedButM2: Goal = (state) => allSolved(state) || allSolved(applyFaceTurn(applyFaceTurn(state, "R", 2), "L", 2));

const M_GOALS: Record<string, Goal> = {
  // 3BLD: no AUF, exactly the solved cube.
  bldc: allSolved,
  blde: allSolved,
  orozco: allSolved,
  bldpar: allSolved,
  m2: solvedButM2,
  pll: withAuf(allSolved),
  zbll: withAuf(allSolved),
  oll: (state) => f2l(state) && A_U.every((n) => state.EDGES.orientation[n] === 0 && state.CORNERS.orientation[n] === 0),
  coll: withAuf((state) => f2l(state) && A_U.every((n) => solvedPiece(state, "CORNERS", n) && state.EDGES.orientation[n] === 0)),
  // Roux: both blocks (DR, DL, FR, FL, BR, BL edges) and every corner; the M slice and top edges stay open.
  cmll: withAuf((state) => [5, 7, 8, 9, 10, 11].every((n) => solvedPiece(state, "EDGES", n)) && [0, 1, 2, 3, 4, 5, 6, 7].every((n) => solvedPiece(state, "CORNERS", n))),
};

/** The goal of a 3x3 set, or null for a set a smart cube does not support. */
export function algGoal(sSetId: string): Goal | null {
  return M_GOALS[sSetId] ?? null;
}
