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
    // Random state with the down-back-left corner home: scrambles turn only R, U and F.
    const aFree = without(A_ALL_CORNERS, [6]);
    return { pieces: permute(8, aFree, rand), orientation: orient(8, aFree, 3, rand) };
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

// ---------- Easy cross / easy xcross ----------

/**
 * cubing.js's 3x3x3 move tables (kpuzzle definition): after a move, slot i holds what slot perm[i] held,
 * with orientation + delta[i].
 */
export const M_MOVE_TABLES: Record<string, { E: [number[], number[]]; C: [number[], number[]] }> = {
  U: { E: [[1, 2, 3, 0, 4, 5, 6, 7, 8, 9, 10, 11], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], C: [[1, 2, 3, 0, 4, 5, 6, 7], [0, 0, 0, 0, 0, 0, 0, 0]] },
  R: { E: [[0, 8, 2, 3, 4, 10, 6, 7, 5, 9, 1, 11], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], C: [[4, 0, 2, 3, 7, 5, 6, 1], [2, 1, 0, 0, 1, 0, 0, 2]] },
  F: { E: [[9, 1, 2, 3, 8, 5, 6, 7, 0, 4, 10, 11], [1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0]], C: [[3, 1, 2, 5, 0, 4, 6, 7], [1, 0, 0, 2, 2, 1, 0, 0]] },
  D: { E: [[0, 1, 2, 3, 7, 4, 5, 6, 8, 9, 10, 11], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], C: [[0, 1, 2, 3, 5, 6, 7, 4], [0, 0, 0, 0, 0, 0, 0, 0]] },
  L: { E: [[0, 1, 2, 11, 4, 5, 6, 9, 8, 3, 10, 7], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], C: [[0, 1, 6, 2, 4, 3, 5, 7], [0, 0, 2, 1, 0, 2, 1, 0]] },
  B: { E: [[0, 1, 10, 3, 4, 5, 11, 7, 8, 9, 6, 2], [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1]], C: [[0, 7, 1, 3, 4, 5, 2, 6], [0, 2, 1, 0, 0, 0, 2, 1]] },
};

function applyOrbit(orbit: OrbitState, table: [number[], number[]], nMod: number): OrbitState {
  const [aPerm, aDelta] = table;
  return {
    pieces: aPerm.map((n) => orbit.pieces[n] as number),
    orientation: aPerm.map((n, i) => ((orbit.orientation[n] as number) + (aDelta[i] as number)) % nMod),
  };
}

/** One quarter turn (k = 1), half turn (2) or counter-clockwise turn (3) of a face. */
export function applyFaceTurn(state: CubeState, sFace: string, k: number): CubeState {
  const table = M_MOVE_TABLES[sFace];
  if (!table) return state;
  let next = state;
  for (let i = 0; i < k; i++) next = { EDGES: applyOrbit(next.EDGES, table.E, 2), CORNERS: applyOrbit(next.CORNERS, table.C, 3) };
  return next;
}

export function solvedState(): CubeState {
  return {
    EDGES: { pieces: A_ALL_EDGES.slice(), orientation: A_ALL_EDGES.map(() => 0) },
    CORNERS: { pieces: A_ALL_CORNERS.slice(), orientation: A_ALL_CORNERS.map(() => 0) },
  };
}

/** Cross edges (DF, DR, DB, DL) and, for the xcross, the front right pair (FR edge, DFR corner). */
const A_CROSS_EDGES = [4, 5, 6, 7];

/**
 * A random state whose cross (xcross: cross + front right pair) is solvable in at most nMoves face turns:
 * nMoves random turns from solved fix where those pieces are; every other piece is then shuffled and
 * twisted at random (with the parity and twist sums fixed on the free pieces).
 */
export function easyCrossState(nMoves: number, bXcross: boolean, rand: () => number = Math.random): CubeState {
  return easyCrossWithMoves(nMoves, bXcross, rand).state;
}

/** easyCrossState plus the random turns that placed the cross (tests undo them). */
export function easyCrossWithMoves(nMoves: number, bXcross: boolean, rand: () => number = Math.random): { state: CubeState; aMoves: [string, number][] } {
  let state = solvedState();
  let sLast = "";
  const aMoves: [string, number][] = [];
  for (let i = 0; i < nMoves; ) {
    const sFace = "URFDLB"[Math.floor(rand() * 6)] as string;
    if (sFace === sLast) continue;
    sLast = sFace;
    const k = 1 + Math.floor(rand() * 3);
    aMoves.push([sFace, k]);
    state = applyFaceTurn(state, sFace, k);
    i++;
  }
  const aKeptEdges = bXcross ? [...A_CROSS_EDGES, 8] : A_CROSS_EDGES;
  const aKeptCorners = bXcross ? [4] : [];
  const shuffleRest = (orbit: OrbitState, aKept: readonly number[], nMod: number): OrbitState => {
    const aFreeSlots = orbit.pieces.flatMap((p, slot) => (aKept.includes(p) ? [] : [slot]));
    const aFreePieces = shuffle(aFreeSlots.map((slot) => orbit.pieces[slot] as number), rand);
    const pieces = [...orbit.pieces];
    const orientation = [...orbit.orientation];
    aFreeSlots.forEach((slot, i) => {
      pieces[slot] = aFreePieces[i] as number;
      orientation[slot] = Math.floor(rand() * nMod);
    });
    // The twist sum must be 0: the first free slot absorbs it.
    const nSum = orientation.reduce((n, o) => n + o, 0) % nMod;
    const nFirst = aFreeSlots[0];
    if (nFirst !== undefined) orientation[nFirst] = ((orientation[nFirst] as number) + nMod - nSum) % nMod;
    return { pieces, orientation };
  };
  const edges = shuffleRest(state.EDGES, aKeptEdges, 2);
  const corners = shuffleRest(state.CORNERS, aKeptCorners, 3);
  if (permutationParity(edges.pieces) !== permutationParity(corners.pieces)) {
    const aFree = corners.pieces.flatMap((p, slot) => (aKeptCorners.includes(p) ? [] : [slot]));
    swapFirstTwo(corners.pieces, aFree);
    const [a, b] = aFree as [number, number];
    [corners.orientation[a], corners.orientation[b]] = [corners.orientation[b] as number, corners.orientation[a] as number];
  }
  return { state: { EDGES: edges, CORNERS: corners }, aMoves };
}

// ---------- 2GLL ----------

/**
 * 2GLL (last layer solvable with R and U): edges oriented and randomly permuted, corners permuted
 * correctly relative to each other (up to a U turn) and randomly twisted.
 */
export function random2gllState(rand: () => number = Math.random): CubeState {
  const edges = permute(12, A_U_EDGES, rand);
  // Corners solved relative to each other (even); the edges must then be even too.
  if (permutationParity(edges) === 1) swapFirstTwo(edges, A_U_EDGES);
  const state: CubeState = {
    EDGES: { pieces: edges, orientation: A_ALL_EDGES.map(() => 0) },
    CORNERS: { pieces: A_ALL_CORNERS.slice(), orientation: orient(8, A_U_CORNERS, 3, rand) },
  };
  // A U turn of the corners alone would break the parity; turn the whole layer (edges come along).
  return turnU(state, Math.floor(rand() * 4));
}
