/**
 * Pyraminx step scrambles: a state whose V needs exactly X turns (optimal, tips not counted). Own code.
 * A V on a face: the three centers of that face aligned (twist 0) and two of its three edges solved; the
 * fourth center is set by a top turn afterwards (as in L4E). Centers never leave their places, so a face
 * can only show its own colour: the bottom face is yellow. Model: lib/scramble/pyraminx.ts.
 */
import { indexAt } from "./stepCubes";
import { permutationParity } from "./subsets";
import { turnVertex, type PyraminxState } from "./pyraminx";

/** The vertices each edge slot joins (U 0, B 1, R 2, L 3). */
const A_EDGE_VERTICES = [
  [0, 3],
  [0, 1],
  [3, 2],
  [2, 1],
  [3, 1],
  [0, 2],
] as const;

interface Face {
  aVertices: number[];
  aEdges: number[];
}
/** Face opposite vertex v (0: the bottom face). */
const A_FACES: readonly Face[] = [0, 1, 2, 3].map((v) => ({
  aVertices: [0, 1, 2, 3].filter((n) => n !== v),
  aEdges: A_EDGE_VERTICES.flatMap((a, i) => (a.includes(v as never) ? [] : [i])),
}));
export const N_BOTTOM_FACE = 0;

/** Where an edge with coordinate slot * 2 + flip goes for each move (vertex v turned k = 1, 2 times). */
const A_EDGE_MOVES: readonly Uint8Array[] = [0, 1, 2, 3].flatMap((v) =>
  [1, 2].map((k) => {
    const out = new Uint8Array(12);
    for (let nSlot = 0; nSlot < 6; nSlot++) {
      for (let nFlip = 0; nFlip < 2; nFlip++) {
        const probe: PyraminxState = {
          EDGES: { pieces: [0, 1, 2, 3, 4, 5], orientation: [0, 1, 2, 3, 4, 5].map((n) => (n === nSlot ? nFlip : 0)) },
          CORNERS: { pieces: [0, 1, 2, 3], orientation: [0, 0, 0, 0] },
          CORNERS2: { pieces: [0, 1, 2, 3], orientation: [0, 0, 0, 0] },
        };
        const turned = turnVertex(probe, v, k);
        const nTo = turned.EDGES.pieces.indexOf(nSlot);
        out[nSlot * 2 + nFlip] = nTo * 2 + (turned.EDGES.orientation[nTo] as number);
      }
    }
    return out;
  }),
);
const N_SIZE = 27 * 1728;

function decode(n: number): { aTwists: number[]; aCoords: number[] } {
  return { aTwists: [n % 3, Math.floor(n / 3) % 3, Math.floor(n / 9) % 3], aCoords: [Math.floor(n / 27) % 12, Math.floor(n / 324) % 12, Math.floor(n / 3888)] };
}
const encode = (aTwists: readonly number[], aCoords: readonly number[]) =>
  (aTwists[0] as number) + 3 * (aTwists[1] as number) + 9 * (aTwists[2] as number) + 27 * ((aCoords[0] as number) + 12 * (aCoords[1] as number) + 144 * (aCoords[2] as number));

const M_TABLES = new Map<number, Uint8Array>();
/** Exact distances of a face's V, breadth-first from every V state. */
function vDistances(nFace: number): Uint8Array {
  const cached = M_TABLES.get(nFace);
  if (cached) return cached;
  const face = A_FACES[nFace] as Face;
  const dist = new Uint8Array(N_SIZE).fill(255);
  const aQueue: number[] = [];
  for (let n = 0; n < N_SIZE; n++) {
    const { aTwists, aCoords } = decode(n);
    const aSlots = aCoords.map((c) => c >> 1);
    if (new Set(aSlots).size < 3) continue;
    const nHome = aCoords.filter((c, j) => c === (face.aEdges[j] as number) * 2).length;
    if (aTwists.every((t) => t === 0) && nHome >= 2) {
      dist[n] = 0;
      aQueue.push(n);
    }
  }
  for (let nHead = 0; nHead < aQueue.length; nHead++) {
    const n = aQueue[nHead] as number;
    const { aTwists, aCoords } = decode(n);
    for (let m = 0; m < 8; m++) {
      const v = m >> 1;
      const k = (m & 1) + 1;
      const edge = A_EDGE_MOVES[m] as Uint8Array;
      const nNext = encode(
        aTwists.map((t, j) => (face.aVertices[j] === v ? (t + k) % 3 : t)),
        aCoords.map((c) => edge[c] as number),
      );
      if (dist[nNext] !== 255) continue;
      dist[nNext] = (dist[n] as number) + 1;
      aQueue.push(nNext);
    }
  }
  M_TABLES.set(nFace, dist);
  return dist;
}

export function vDistance(state: PyraminxState, nFace: number): number {
  const face = A_FACES[nFace] as Face;
  const aCoords = face.aEdges.map((p) => {
    const nSlot = state.EDGES.pieces.indexOf(p);
    return nSlot * 2 + (state.EDGES.orientation[nSlot] as number);
  });
  return vDistances(nFace)[encode(face.aVertices.map((v) => state.CORNERS.orientation[v] as number), aCoords)] as number;
}

const randInt = (n: number, rand: () => number) => Math.floor(rand() * n);

/** A state whose best V over the faces (the bottom one or all four) needs exactly nMoves; null when none. */
export function vStepState(bAnyFace: boolean, nMoves: number, rand: () => number = Math.random): PyraminxState | null {
  const aFaces = bAnyFace ? [0, 1, 2, 3] : [N_BOTTOM_FACE];
  for (let nTry = 0; nTry < 2000; nTry++) {
    const nFace = aFaces[randInt(aFaces.length, rand)] as number;
    const face = A_FACES[nFace] as Face;
    const dist = vDistances(nFace);
    const nIndex = indexAt(dist, nMoves, rand);
    if (nIndex === null) return null;
    const { aTwists, aCoords } = decode(nIndex);
    const pieces = [-1, -1, -1, -1, -1, -1];
    const orientation = [0, 0, 0, 0, 0, 0];
    face.aEdges.forEach((p, j) => {
      const c = aCoords[j] as number;
      pieces[c >> 1] = p;
      orientation[c >> 1] = c & 1;
    });
    const aFreeSlots = pieces.flatMap((p, i) => (p === -1 ? [i] : []));
    const aFreePieces = [0, 1, 2, 3, 4, 5].filter((p) => !face.aEdges.includes(p)).sort(() => rand() - 0.5);
    aFreeSlots.forEach((nSlot, i) => {
      pieces[nSlot] = aFreePieces[i] as number;
      orientation[nSlot] = randInt(2, rand);
    });
    if (permutationParity(pieces) === 1) {
      const [a, b] = aFreeSlots as [number, number];
      [pieces[a], pieces[b]] = [pieces[b] as number, pieces[a] as number];
    }
    const nFlips = orientation.reduce((x, y) => x + y, 0);
    orientation[aFreeSlots[0] as number] = ((orientation[aFreeSlots[0] as number] as number) + nFlips) % 2;
    const centres = [0, 1, 2, 3].map((v) => {
      const j = face.aVertices.indexOf(v);
      return j >= 0 ? (aTwists[j] as number) : randInt(3, rand);
    });
    const state: PyraminxState = {
      EDGES: { pieces, orientation },
      CORNERS: { pieces: [0, 1, 2, 3], orientation: centres },
      CORNERS2: { pieces: [0, 1, 2, 3], orientation: [0, 1, 2, 3].map(() => randInt(3, rand)) },
    };
    if (aFaces.every((f) => vDistance(state, f) >= nMoves)) return state;
  }
  return null;
}
