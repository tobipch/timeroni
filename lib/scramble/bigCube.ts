import type { SubsetSpec } from "./subsets";

/**
 * 4x4x4 last-layer types (user picks from csTimer's list; own code). A reduced 4x4x4 last layer is a
 * 3x3x3 last layer plus, independently, OLL parity (one flipped edge pair) and PLL parity (two edge
 * pairs swapped). The scramble is a random choice of the parity algorithms (each conjugated by a random
 * U turn) followed by a 3x3x3 scramble for a random last layer (solved by cubing.js). The algorithms
 * are the usual ones, written with WCA moves (2R = Rw R'); tests/unit/bigCube.test.ts checks that they
 * only touch the last layer and keep the centers' colours.
 */
export const A_4X4_LL_TYPES = ["444ll", "444ell"] as const;
export type BigCubeTypeId = (typeof A_4X4_LL_TYPES)[number];

export const S_OLL_PARITY = "Rw2 R2 B2 U2 Lw L' U2 Rw' R U2 Rw R' U2 F2 Rw R' F2 Lw' L B2 Rw2 R2";
/** PLL parity with a final U2, so the corners stay where they are (usable for ELL too). */
export const S_PLL_PARITY = "Rw2 R2 U2 Rw2 R2 Uw2 Rw2 R2 Uw2 U2";

/** The 3x3x3 part: LL = whole last layer; ELL = last-layer edges only (corners solved). */
export const M_3X3_PART: Record<BigCubeTypeId, SubsetSpec> = {
  "444ll": { aEdges: [0, 1, 2, 3], aEdgeTwists: [0, 1, 2, 3], aCorners: [0, 1, 2, 3], aCornerTwists: [0, 1, 2, 3] },
  "444ell": { aEdges: [0, 1, 2, 3], aEdgeTwists: [0, 1, 2, 3], aCorners: [], aCornerTwists: [] },
};

/**
 * Parity algorithms in front of the 3x3x3 part: each one with probability 1/2, between a random U turn
 * and its inverse (the parity lands on random edges; corners stay put, which ELL needs).
 */
export function parityPrefix(rand: () => number = Math.random): string {
  const aOut: string[] = [];
  for (const sAlg of [S_OLL_PARITY, S_PLL_PARITY]) {
    if (rand() < 0.5) continue;
    const nTurn = Math.floor(rand() * 4);
    if (nTurn > 0) aOut.push(["U", "U2", "U'"][nTurn - 1] as string);
    aOut.push(sAlg);
    if (nTurn > 0) aOut.push(["U'", "U2", "U"][nTurn - 1] as string);
  }
  return aOut.join(" ");
}
