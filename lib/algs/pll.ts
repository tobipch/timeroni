import type { CubeState } from "@/lib/scramble/subsets";
import { applyFaceTurn, solvedState } from "@/lib/scramble/subsets";

/*
 * Alg Trainer (user request, approved prototype "Timeroni Tools"): PLL for now, more sets later. Each case
 * is the last layer you see before its algorithm (solved state with the inverse algorithm applied): the
 * pieces in the U slots (cubing.js order: edges UF UR UB UL, corners UFR URB UBL ULF), computed with
 * cubing.js and checked in tests/unit/algTrainer.test.ts. Every case keeps orientation (PLL).
 */

export type PllGroup = "edges" | "adjacent" | "diagonal";

export interface PllCase {
  sName: string;
  group: PllGroup;
  /** Default algorithm (yellow top, green front). */
  sAlg: string;
  aEdges: readonly number[];
  aCorners: readonly number[];
}

export const A_PLL_CASES: readonly PllCase[] = [
  { sName: "Aa", group: "adjacent", sAlg: "x L2 D2 L' U' L D2 L' U L' x'", aEdges: [0, 1, 2, 3], aCorners: [0, 3, 1, 2] },
  { sName: "Ab", group: "adjacent", sAlg: "x' L2 D2 L U L' D2 L U' L x", aEdges: [0, 1, 2, 3], aCorners: [2, 1, 3, 0] },
  { sName: "E", group: "diagonal", sAlg: "x' L' U L D' L' U' L D L' U' L D' L' U L D x", aEdges: [0, 1, 2, 3], aCorners: [1, 0, 3, 2] },
  { sName: "F", group: "adjacent", sAlg: "R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R", aEdges: [2, 1, 0, 3], aCorners: [1, 0, 2, 3] },
  { sName: "Ga", group: "adjacent", sAlg: "R2 U R' U R' U' R U' R2 U' D R' U R D'", aEdges: [1, 3, 0, 2], aCorners: [1, 0, 2, 3] },
  { sName: "Gb", group: "adjacent", sAlg: "R' U' R U D' R2 U R' U R U' R U' R2 D", aEdges: [2, 0, 3, 1], aCorners: [1, 0, 2, 3] },
  { sName: "Gc", group: "adjacent", sAlg: "R2 U' R U' R U R' U R2 U D' R U' R' D", aEdges: [2, 3, 1, 0], aCorners: [1, 0, 2, 3] },
  { sName: "Gd", group: "adjacent", sAlg: "R U R' U' D R2 U' R U' R' U R' U R2 D'", aEdges: [3, 2, 0, 1], aCorners: [1, 0, 2, 3] },
  { sName: "H", group: "edges", sAlg: "M2 U M2 U2 M2 U M2", aEdges: [2, 3, 0, 1], aCorners: [0, 1, 2, 3] },
  { sName: "Ja", group: "adjacent", sAlg: "x R2 F R F' R U2 r' U r U2 x'", aEdges: [0, 2, 1, 3], aCorners: [1, 0, 2, 3] },
  { sName: "Jb", group: "adjacent", sAlg: "R U R' F' R U R' U' R' F R2 U' R'", aEdges: [0, 3, 1, 2], aCorners: [0, 3, 1, 2] },
  { sName: "Na", group: "diagonal", sAlg: "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'", aEdges: [0, 3, 2, 1], aCorners: [0, 3, 2, 1] },
  { sName: "Nb", group: "diagonal", sAlg: "R' U R U' R' F' U' F R U R' F R' F' R U' R", aEdges: [0, 3, 2, 1], aCorners: [2, 1, 0, 3] },
  { sName: "Ra", group: "adjacent", sAlg: "R U' R' U' R U R D R' U' R D' R' U2 R'", aEdges: [3, 0, 2, 1], aCorners: [0, 3, 1, 2] },
  { sName: "Rb", group: "adjacent", sAlg: "R2 F R U R U' R' F' R U2 R' U2 R", aEdges: [0, 2, 3, 1], aCorners: [2, 1, 3, 0] },
  { sName: "T", group: "adjacent", sAlg: "R U R' U' R' F R2 U' R' U' R U R' F'", aEdges: [0, 3, 2, 1], aCorners: [1, 0, 2, 3] },
  { sName: "Ua", group: "edges", sAlg: "M2 U M U2 M' U M2", aEdges: [1, 3, 2, 0], aCorners: [0, 1, 2, 3] },
  { sName: "Ub", group: "edges", sAlg: "M2 U' M U2 M' U' M2", aEdges: [3, 0, 2, 1], aCorners: [0, 1, 2, 3] },
  { sName: "V", group: "diagonal", sAlg: "R' U R' U' R D' R' D R' U D' R2 U' R2 D R2", aEdges: [0, 2, 1, 3], aCorners: [2, 1, 0, 3] },
  { sName: "Y", group: "diagonal", sAlg: "F R U' R' U' R U R' F' R U R' U' R' F R F'", aEdges: [0, 1, 3, 2], aCorners: [2, 1, 0, 3] },
  { sName: "Z", group: "edges", sAlg: "M' U M2 U M2 U M' U2 M2", aEdges: [2, 1, 0, 3], aCorners: [3, 0, 1, 2] },
];

export const A_PLL_NAMES = A_PLL_CASES.map((c) => c.sName);

/** Case groups for the picker (G perms are adjacent swaps too). */
export const M_PLL_GROUPS: Record<string, readonly string[]> = {
  "Edges only": A_PLL_CASES.filter((c) => c.group === "edges").map((c) => c.sName),
  Adjacent: A_PLL_CASES.filter((c) => c.group === "adjacent").map((c) => c.sName),
  Diagonal: A_PLL_CASES.filter((c) => c.group === "diagonal").map((c) => c.sName),
  "G perms": ["Ga", "Gb", "Gc", "Gd"],
};

export function getPllCase(sName: string): PllCase | undefined {
  return A_PLL_CASES.find((c) => c.sName === sName);
}

/**
 * The cube state that shows a case (centers solved): nPost turns the case as if a U turn were needed after
 * the algorithm (pieces relabelled), nPre turns the whole last layer before you see it (a U turn on the
 * state). Both 0-3; random ones keep the case from being recognised by its scramble.
 */
export function pllCaseState(pll: PllCase, nPre: number, nPost: number): CubeState {
  const solved = solvedState();
  const relabel = (p: number) => (p < 4 ? (p + nPost) % 4 : p);
  const state: CubeState = {
    EDGES: { pieces: solved.EDGES.pieces.map((p, i) => (i < 4 ? relabel(pll.aEdges[i] as number) : p)), orientation: solved.EDGES.orientation.slice() },
    CORNERS: { pieces: solved.CORNERS.pieces.map((p, i) => (i < 4 ? relabel(pll.aCorners[i] as number) : p)), orientation: solved.CORNERS.orientation.slice() },
  };
  return nPre % 4 === 0 ? state : applyFaceTurn(state, "U", nPre % 4);
}

/** Side sticker colours of the case diagram (yellow top): index 0 F, 1 R, 2 B, 3 L of the solved cube. */
export interface PllStickers {
  B: [number, number, number];
  R: [number, number, number];
  F: [number, number, number];
  L: [number, number, number];
}

/**
 * Side stickers around the top view. A corner at slot j (with orientation 0) shows its first side colour on
 * the slot's first side face (UFR: F then R, URB: R then B, UBL: B then L, ULF: L then F).
 */
export function pllStickers(pll: PllCase): PllStickers {
  const e = (i: number) => pll.aEdges[i] as number;
  const c = (i: number, nFace: 0 | 1) => ((pll.aCorners[i] as number) + nFace) % 4;
  return {
    B: [c(2, 0), e(2), c(1, 1)],
    R: [c(1, 0), e(1), c(0, 1)],
    F: [c(3, 1), e(0), c(0, 0)],
    L: [c(2, 1), e(3), c(3, 0)],
  };
}
