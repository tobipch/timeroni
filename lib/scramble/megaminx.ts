import { permutationParity, type OrbitState } from "./subsets";

/**
 * Megaminx scramble types (user picks from csTimer's list; own code). States use cubing.js's layout
 * (CORNERS 20, orientation 3; EDGES 30, orientation 2; centers solved), solved by cubing.js
 * `solveMegaminx` (face notation U, F, L, BL, BR, R, FR, FL, DL, B, DR, D). The piece sets below come
 * from cubing.js's move tables (tests/unit/megaminx.test.ts checks them).
 */
export const A_MEGAMINX_TYPES = ["mgmpll", "mgmll", "mgmlsll", "mgms2l"] as const;
export type MegaminxTypeId = (typeof A_MEGAMINX_TYPES)[number];

export interface MegaminxState {
  CORNERS: OrbitState;
  EDGES: OrbitState;
}

/** The U face's corners and edges. */
export const A_U_CORNERS = [0, 1, 2, 6, 7];
export const A_U_EDGES = [0, 1, 6, 7, 26];
/** The last slot under F and R (F2L pair of the F-R edge). */
const N_SLOT_CORNER = 19;
const N_SLOT_EDGE = 2;
/** D face and the five pairs around it (first two layers). */
export const A_F2L_CORNERS = [9, 15, 16, 17, 18, 4, 8, 10, 13, 14];
export const A_F2L_EDGES = [11, 20, 22, 23, 25, 9, 13, 17, 24, 29];

function randomOrbit(nSize: number, nOri: number, aFree: readonly number[], bOrient: boolean, rand: () => number): OrbitState {
  const pieces = Array.from({ length: nSize }, (_, i) => i);
  const orientation = new Array<number>(nSize).fill(0);
  const aShuffled = [...aFree];
  for (let i = aShuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [aShuffled[i], aShuffled[j]] = [aShuffled[j] as number, aShuffled[i] as number];
  }
  aFree.forEach((nSlot, i) => (pieces[nSlot] = aShuffled[i] as number));
  // Megaminx turns are 5-cycles: only even permutations exist.
  if (permutationParity(pieces) === 1) {
    const [a, b] = aFree as [number, number];
    [pieces[a], pieces[b]] = [pieces[b] as number, pieces[a] as number];
  }
  if (bOrient) {
    let nSum = 0;
    aFree.slice(1).forEach((nSlot) => {
      orientation[nSlot] = Math.floor(rand() * nOri);
      nSum += orientation[nSlot] as number;
    });
    orientation[aFree[0] as number] = (nOri - (nSum % nOri)) % nOri;
  }
  return { pieces, orientation };
}

const bSolved = (s: MegaminxState) => [s.CORNERS, s.EDGES].every((o) => o.pieces.every((n, i) => n === i) && o.orientation.every((n) => n === 0));

/**
 * PLL: the U face permuted, nothing twisted. LL: the U face permuted and twisted. LSLL: LL plus the F-R
 * slot. S2L: the first two layers (D face and its five pairs) solved, everything else random.
 */
export function randomMegaminxState(sId: MegaminxTypeId, rand: () => number = Math.random): MegaminxState {
  const all = (n: number) => Array.from({ length: n }, (_, i) => i);
  const aCorners = sId === "mgms2l" ? all(20).filter((n) => !A_F2L_CORNERS.includes(n)) : sId === "mgmlsll" ? [...A_U_CORNERS, N_SLOT_CORNER] : A_U_CORNERS;
  const aEdges = sId === "mgms2l" ? all(30).filter((n) => !A_F2L_EDGES.includes(n)) : sId === "mgmlsll" ? [...A_U_EDGES, N_SLOT_EDGE] : A_U_EDGES;
  for (;;) {
    const state = { CORNERS: randomOrbit(20, 3, aCorners, sId !== "mgmpll", rand), EDGES: randomOrbit(30, 2, aEdges, sId !== "mgmpll", rand) };
    if (!bSolved(state)) return state;
  }
}
