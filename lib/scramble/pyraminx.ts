import { permutationParity, type OrbitState } from "./subsets";

/**
 * Pyraminx scramble types (user picks from csTimer's list; own code). States use cubing.js's layout
 * (probed): EDGES 6 (orientation 2), CORNERS 4 = the centers (axial pieces, they only twist), CORNERS2
 * 4 = the tips. Vertex / center index: U 0, B 1, R 2, L 3. Edges by the vertices they join: 0 U-L,
 * 1 U-B, 2 L-R, 3 R-B, 4 L-B, 5 U-R; 0, 1, 5 are the top edges, 2, 3, 4 the bottom ones. Every
 * combination with an even edge permutation and an even flip sum is reachable.
 */
export interface PyraminxState {
  EDGES: OrbitState;
  CORNERS: OrbitState;
  CORNERS2: OrbitState;
}

export const A_PYRAMINX_TYPES = ["l4e", "pyrtop", "4tips", "pyrnb"] as const;
export type PyraminxTypeId = (typeof A_PYRAMINX_TYPES)[number];

/** One clockwise turn of a vertex: edge permutation (new[i] = old[perm[i]]) and edge flips. */
const A_MOVES: readonly { aPerm: readonly number[]; aFlip: readonly number[] }[] = [
  { aPerm: [5, 0, 2, 3, 4, 1], aFlip: [0, 0, 0, 0, 0, 0] }, // U
  { aPerm: [0, 3, 2, 4, 1, 5], aFlip: [0, 1, 0, 0, 1, 0] }, // B
  { aPerm: [0, 1, 3, 5, 4, 2], aFlip: [0, 0, 0, 0, 0, 0] }, // R
  { aPerm: [4, 1, 0, 3, 2, 5], aFlip: [0, 0, 1, 0, 1, 0] }, // L
];
/** Edge slots around each vertex. */
const A_VERTEX_EDGES = [
  [0, 1, 5],
  [1, 3, 4],
  [2, 3, 5],
  [0, 2, 4],
] as const;
const A_TOP_EDGES = [0, 1, 5];
/** L4E: the "V" of two bottom edges (L-B and R-B) stays solved, the front bottom edge L-R is free. */
const A_V_EDGES = [3, 4];

export function solvedPyraminx(): PyraminxState {
  const orbit = (n: number) => ({ pieces: Array.from({ length: n }, (_, i) => i), orientation: Array<number>(n).fill(0) });
  return { EDGES: orbit(6), CORNERS: orbit(4), CORNERS2: orbit(4) };
}

/** Turns vertex nVertex (U B R L) k times clockwise: its tip, center and the three edges around it. */
export function turnVertex(state: PyraminxState, nVertex: number, k: number): PyraminxState {
  const move = A_MOVES[nVertex] as (typeof A_MOVES)[number];
  let edges = state.EDGES;
  for (let i = 0; i < ((k % 3) + 3) % 3; i++) {
    edges = {
      pieces: move.aPerm.map((n) => edges.pieces[n] as number),
      orientation: move.aPerm.map((n, j) => ((edges.orientation[n] as number) + (move.aFlip[j] as number)) % 2),
    };
  }
  const twist = (o: OrbitState) => ({ pieces: o.pieces, orientation: o.orientation.map((n, j) => (j === nVertex ? (n + k + 300) % 3 : n)) });
  return { EDGES: edges, CORNERS: twist(state.CORNERS), CORNERS2: twist(state.CORNERS2) };
}

const randInt = (n: number, rand: () => number) => Math.floor(rand() * n);

/** Random edges on the free slots (the others solved): even permutation, even flip sum. */
function randomEdges(aFree: readonly number[], rand: () => number): OrbitState {
  const pieces = [0, 1, 2, 3, 4, 5];
  const orientation = [0, 0, 0, 0, 0, 0];
  const aShuffled = [...aFree];
  for (let i = aShuffled.length - 1; i > 0; i--) {
    const j = randInt(i + 1, rand);
    [aShuffled[i], aShuffled[j]] = [aShuffled[j] as number, aShuffled[i] as number];
  }
  aFree.forEach((nSlot, i) => (pieces[nSlot] = aShuffled[i] as number));
  if (permutationParity(pieces) === 1) {
    const [a, b] = aFree as [number, number];
    [pieces[a], pieces[b]] = [pieces[b] as number, pieces[a] as number];
  }
  let nFlips = 0;
  aFree.slice(1).forEach((nSlot) => {
    orientation[nSlot] = randInt(2, rand);
    nFlips += orientation[nSlot] as number;
  });
  orientation[aFree[0] as number] = nFlips % 2;
  return { pieces, orientation };
}

const randomTwists = (rand: () => number) => [0, 1, 2, 3].map(() => randInt(3, rand));

/**
 * A "bar" is an edge attached to a center: both its stickers match that center. Center X can only
 * hold the edges around vertex X; turning X back by its twist shows whether one of them is home.
 */
export function hasBar(state: PyraminxState): boolean {
  return A_VERTEX_EDGES.some((aSlots, nVertex) => {
    const back = turnVertex(state, nVertex, 3 - (state.CORNERS.orientation[nVertex] as number));
    return aSlots.some((n) => back.EDGES.pieces[n] === n && back.EDGES.orientation[n] === 0);
  });
}

const bSolvedWithoutTips = (s: PyraminxState) => s.EDGES.pieces.every((n, i) => n === i) && [...s.EDGES.orientation, ...s.CORNERS.orientation].every((n) => n === 0);

/**
 * L4E: centers aligned and the V solved, the top three edges and the front bottom edge random, the top
 * turned at random (AUF). Top first: the U center with its three edges solved (the top turned at random),
 * the rest random. 4 tips: a random state with every tip twisted. No bar: a random state without a bar.
 * Tips are random except for 4 tips. Solved states are skipped.
 */
export function randomPyraminxState(sId: PyraminxTypeId, rand: () => number = Math.random): PyraminxState {
  for (;;) {
    let state: PyraminxState;
    if (sId === "l4e") {
      state = { EDGES: randomEdges([...A_TOP_EDGES, 2].filter((n) => !A_V_EDGES.includes(n)), rand), CORNERS: { pieces: [0, 1, 2, 3], orientation: [0, 0, 0, 0] }, CORNERS2: { pieces: [0, 1, 2, 3], orientation: [0, 0, 0, 0] } };
      state = turnVertex(state, 0, randInt(3, rand));
    } else if (sId === "pyrtop") {
      state = { EDGES: randomEdges([2, 3, 4], rand), CORNERS: { pieces: [0, 1, 2, 3], orientation: [0, ...randomTwists(rand).slice(1)] }, CORNERS2: { pieces: [0, 1, 2, 3], orientation: [0, 0, 0, 0] } };
      state = turnVertex(state, 0, randInt(3, rand));
    } else {
      state = { EDGES: randomEdges([0, 1, 2, 3, 4, 5], rand), CORNERS: { pieces: [0, 1, 2, 3], orientation: randomTwists(rand) }, CORNERS2: { pieces: [0, 1, 2, 3], orientation: [0, 0, 0, 0] } };
      if (sId === "pyrnb" && hasBar(state)) continue;
    }
    if (bSolvedWithoutTips(state)) continue;
    const aTips = sId === "4tips" ? [0, 1, 2, 3].map(() => 1 + randInt(2, rand)) : randomTwists(rand);
    return { ...state, CORNERS2: { pieces: [0, 1, 2, 3], orientation: aTips } };
  }
}
