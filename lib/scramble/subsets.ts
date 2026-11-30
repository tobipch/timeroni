/**
 * 3x3x3 subset scrambles (user picks from csTimer's menu; own code, "variant 2"): a random state in which
 * only the named pieces are scrambled, solved by cubing.js; the inverted solution is the scramble.
 *
 * Piece slots follow cubing.js's 3x3x3 kpuzzle. Edges: 0 UF, 1 UR, 2 UB, 3 UL, 4 DF, 5 DR, 6 DB, 7 DL,
 * 8 FR, 9 FL, 10 BR, 11 BL. Corners: 0 UFR, 1 URB, 2 UBL, 3 ULF, 4 DFR, 5 DLF, 6 DBL, 7 DRB.
 */

export interface SubsetSpec {
  /** Edge slots whose pieces are shuffled among themselves; all others stay solved. */
  aEdges: readonly number[];
  /** Of those, the ones with a random orientation (the others keep orientation 0). */
  aEdgeTwists: readonly number[];
  aCorners: readonly number[];
  aCornerTwists: readonly number[];
  /** Pieces keep their places (only orientation is random); a random U turn is applied at the end. */
  bOrientOnly?: boolean;
  /** Edges keep their places relative to each other; a random U turn at the end (COLL). */
  bEdgesSolved?: boolean;
}

export interface OrbitState {
  pieces: number[];
  orientation: number[];
}

export interface CubeState {
  EDGES: OrbitState;
  CORNERS: OrbitState;
}

const A_ALL_EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const A_ALL_CORNERS = [0, 1, 2, 3, 4, 5, 6, 7];
const A_U_EDGES = [0, 1, 2, 3];
const A_U_CORNERS = [0, 1, 2, 3];
/** Roux first block (left): DL, FL, BL edges and the DLF, DBL corners. */
const A_LEFT_BLOCK_EDGES = [7, 9, 11];
const A_LSE_EDGES = [0, 1, 2, 3, 4, 6];

const without = (a: readonly number[], aOut: readonly number[]) => a.filter((n) => !aOut.includes(n));

export const M_SUBSETS = {
  edges: { aEdges: A_ALL_EDGES, aEdgeTwists: A_ALL_EDGES, aCorners: [], aCornerTwists: [] },
  corners: { aEdges: [], aEdgeTwists: [], aCorners: A_ALL_CORNERS, aCornerTwists: A_ALL_CORNERS },
  pll: { aEdges: A_U_EDGES, aEdgeTwists: [], aCorners: A_U_CORNERS, aCornerTwists: [] },
  oll: { aEdges: A_U_EDGES, aEdgeTwists: A_U_EDGES, aCorners: A_U_CORNERS, aCornerTwists: A_U_CORNERS, bOrientOnly: true },
  ll: { aEdges: A_U_EDGES, aEdgeTwists: A_U_EDGES, aCorners: A_U_CORNERS, aCornerTwists: A_U_CORNERS },
  lsll: { aEdges: [...A_U_EDGES, 8], aEdgeTwists: [...A_U_EDGES, 8], aCorners: [...A_U_CORNERS, 4], aCornerTwists: [...A_U_CORNERS, 4] },
  zbll: { aEdges: A_U_EDGES, aEdgeTwists: [], aCorners: A_U_CORNERS, aCornerTwists: A_U_CORNERS },
  coll: { aEdges: A_U_EDGES, aEdgeTwists: [], aCorners: A_U_CORNERS, aCornerTwists: A_U_CORNERS, bEdgesSolved: true },
  zbls: { aEdges: [...A_U_EDGES, 8], aEdgeTwists: [...A_U_EDGES, 8], aCorners: [...A_U_CORNERS, 4], aCornerTwists: [...A_U_CORNERS, 4] },
  f2l: { aEdges: without(A_ALL_EDGES, [4, 5, 6, 7]), aEdgeTwists: without(A_ALL_EDGES, [4, 5, 6, 7]), aCorners: A_ALL_CORNERS, aCornerTwists: A_ALL_CORNERS },
  sbrx: {
    aEdges: without(A_ALL_EDGES, A_LEFT_BLOCK_EDGES),
    aEdgeTwists: without(A_ALL_EDGES, A_LEFT_BLOCK_EDGES),
    aCorners: [0, 1, 2, 3, 4, 7],
    aCornerTwists: [0, 1, 2, 3, 4, 7],
  },
  cmll: { aEdges: A_LSE_EDGES, aEdgeTwists: A_LSE_EDGES, aCorners: A_U_CORNERS, aCornerTwists: A_U_CORNERS },
  lse: { aEdges: A_LSE_EDGES, aEdgeTwists: A_LSE_EDGES, aCorners: [], aCornerTwists: [] },
} satisfies Record<string, SubsetSpec>;

export type SubsetId = keyof typeof M_SUBSETS;

function shuffle(a: number[], rand: () => number): number[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j] as number, a[i] as number];
  }
  return a;
}

/** Number of transpositions of a permutation, mod 2. */
export function permutationParity(aPieces: readonly number[]): number {
  const aSeen = aPieces.map(() => false);
  let nParity = 0;
  for (let i = 0; i < aPieces.length; i++) {
    if (aSeen[i]) continue;
    let nLength = 0;
    for (let j = i; !aSeen[j]; j = aPieces[j] as number) {
      aSeen[j] = true;
      nLength++;
    }
    nParity ^= (nLength - 1) & 1;
  }
  return nParity;
}

/** Puts the pieces of the given slots into a random order among those slots. */
function permute(nSize: number, aSlots: readonly number[], rand: () => number): number[] {
  const aPieces = Array.from({ length: nSize }, (_, i) => i);
  const aShuffled = shuffle([...aSlots], rand);
  aSlots.forEach((nSlot, i) => (aPieces[nSlot] = aShuffled[i] as number));
  return aPieces;
}

function swapFirstTwo(aPieces: number[], aSlots: readonly number[]): void {
  const [a, b] = aSlots as [number, number];
  [aPieces[a], aPieces[b]] = [aPieces[b] as number, aPieces[a] as number];
}

/** Random orientations on the given slots whose sum is 0 mod n (one twistable slot absorbs the rest). */
function orient(nSize: number, aSlots: readonly number[], nMod: number, rand: () => number): number[] {
  const aOrientation = Array.from({ length: nSize }, () => 0);
  if (aSlots.length === 0) return aOrientation;
  let nSum = 0;
  for (const nSlot of aSlots.slice(1)) {
    const n = Math.floor(rand() * nMod);
    aOrientation[nSlot] = n;
    nSum += n;
  }
  aOrientation[aSlots[0] as number] = (nMod - (nSum % nMod)) % nMod;
  return aOrientation;
}

/** Applies k quarter turns of U (U turns move pieces between U slots and never twist them). */
function turnU(state: CubeState, k: number): CubeState {
  const move = (orbit: OrbitState): OrbitState => {
    const pieces = [...orbit.pieces];
    const orientation = [...orbit.orientation];
    for (let i = 0; i < 4; i++) {
      const nFrom = (i + k) % 4;
      pieces[i] = orbit.pieces[nFrom] as number;
      orientation[i] = orbit.orientation[nFrom] as number;
    }
    return { pieces, orientation };
  };
  return { EDGES: move(state.EDGES), CORNERS: move(state.CORNERS) };
}

/**
 * A random solvable state of the subset: shuffled pieces with matching edge / corner permutation parity,
 * edge orientations summing to 0 mod 2, corner orientations to 0 mod 3.
 */
export function randomSubsetState(spec: SubsetSpec, rand: () => number = Math.random): CubeState {
  const edges = spec.bOrientOnly || spec.bEdgesSolved ? A_ALL_EDGES.slice() : permute(12, spec.aEdges, rand);
  const corners = spec.bOrientOnly ? A_ALL_CORNERS.slice() : permute(8, spec.aCorners, rand);
  if (permutationParity(edges) !== permutationParity(corners)) {
    // Fix the parity where pieces are free to move (corners first: COLL keeps its edges).
    if (!spec.bOrientOnly && spec.aCorners.length >= 2) swapFirstTwo(corners, spec.aCorners);
    else if (!spec.bOrientOnly && !spec.bEdgesSolved && spec.aEdges.length >= 2) swapFirstTwo(edges, spec.aEdges);
  }
  const state: CubeState = {
    EDGES: { pieces: edges, orientation: orient(12, spec.aEdgeTwists, 2, rand) },
    CORNERS: { pieces: corners, orientation: orient(8, spec.aCornerTwists, 3, rand) },
  };
  return spec.bOrientOnly || spec.bEdgesSolved ? turnU(state, Math.floor(rand() * 4)) : state;
}

// ---------- 2x2x2 ----------

/** 2x2x2 subsets: only corners (same slots as the 3x3x3 corners); no parity rule, twist sum 0 mod 3. */
export const A_2X2_SUBSETS = ["o222", "eg", "cll", "eg1", "eg2", "tcll", "tcllp", "tclln", "ls222"] as const;
export type Subset2x2Id = (typeof A_2X2_SUBSETS)[number];

/** The four adjacent swaps and two diagonal swaps of the bottom layer (D slots 4 DFR, 5 DLF, 6 DBL, 7 DRB). */
const A_ADJACENT_SWAPS: readonly [number, number][] = [[4, 5], [5, 6], [6, 7], [7, 4]];
const A_DIAGONAL_SWAPS: readonly [number, number][] = [[4, 6], [5, 7]];

export function random2x2State(sId: Subset2x2Id, rand: () => number = Math.random): OrbitState {
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length)] as T;
  if (sId === "o222") {
    return { pieces: permute(8, A_ALL_CORNERS, rand), orientation: orient(8, A_ALL_CORNERS, 3, rand) };
  }
  if (sId === "ls222") {
    // Last slot: the bottom layer solved except the front right corner.
    const aFree = [...A_U_CORNERS, 4];
    return { pieces: permute(8, aFree, rand), orientation: orient(8, aFree, 3, rand) };
  }
  // CLL / EG / TCLL: the bottom face is one colour; the top layer is random.
  const pieces = permute(8, A_U_CORNERS, rand);
  const swap = (aPair: readonly [number, number]) => {
    const [a, b] = aPair;
    [pieces[a], pieces[b]] = [pieces[b] as number, pieces[a] as number];
  };
  if (sId === "eg1") swap(pick(A_ADJACENT_SWAPS));
  else if (sId === "eg2") swap(pick(A_DIAGONAL_SWAPS));
  else if (sId === "eg") {
    const n = Math.floor(rand() * 3);
    if (n === 1) swap(pick(A_ADJACENT_SWAPS));
    if (n === 2) swap(pick(A_DIAGONAL_SWAPS));
  }
  const orientation = orient(8, A_U_CORNERS, 3, rand);
  if (sId === "tcll" || sId === "tcllp" || sId === "tclln") {
    // One bottom corner (front right) twisted in place: + clockwise (orientation 1), - counter-clockwise.
    const nTwist = sId === "tcllp" ? 1 : sId === "tclln" ? 2 : 1 + Math.floor(rand() * 2);
    orientation[4] = nTwist;
    // The top layer takes the opposite twist so the sum stays 0 mod 3.
    orientation[0] = ((orientation[0] as number) + 3 - nTwist) % 3;
  }
  return { pieces, orientation };
}
