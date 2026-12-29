/**
 * Solver tool, FTO (user request 2026-12-29): the shortest first steps of the Bencisco method for a colour.
 * Center: the hexagon of a face, its three triangles and its three edges, the edges in the right order around
 * it. Triple: a corner of that face and the two triangles beside it on the neighbouring faces. First block: the
 * center with two triples. An FTO has no fixed centers, so the block may end on any face it can get to. Own code.
 *
 * Model: the slots of the pieces' stickers (lib/algs/fto.ts), for the colour on U; the other colours by renaming
 * the scramble's faces for a rotation that brings them to U. No sticker leaves its 12 slots (an edge never
 * flips, a corner has two ways in each of six places). Coordinates: edges (three slots), the center's triangles
 * (alike, so a set of 3 of 12 slots) and each triple (corner, triangle, triangle). Two exact distance tables,
 * edges + triangles and edges + one triple (the other two by turning the puzzle about U), bound an iterative
 * deepening search over every choice of triples and of the three triangles that look alike.
 */
import { ftoFaceTurn, ftoNamesWithTop, ftoRotationPerms, ftoSlots, type FtoFace } from "@/lib/algs/fto";

export type FtoColour = "white" | "yellow" | "green" | "blue" | "red" | "orange" | "purple" | "grey";
/** Colour scheme of the scramble image (cubing.js): white on top, green in front. */
const M_COLOUR_FACE: Record<FtoColour, FtoFace> = { white: "U", yellow: "D", green: "F", blue: "B", red: "R", orange: "BL", purple: "L", grey: "BR" };
export const A_FTO_COLOURS = Object.keys(M_COLOUR_FACE) as readonly FtoColour[];

const A_FACES: readonly FtoFace[] = ["U", "F", "R", "L", "B", "D", "BR", "BL"];
/** A face and its clockwise thirds of a turn. */
export type FtoMove = [FtoFace, 1 | 2];

/** Face turns only; anything else is refused. */
export function parseFtoMoves(sScramble: string): FtoMove[] | null {
  const aMoves: FtoMove[] = [];
  for (const sToken of sScramble.trim().split(/\s+/).filter(Boolean)) {
    const match = /^(BR|BL|[UFRLBD])(2'?|'|)$/.exec(sToken);
    if (!match) return null;
    // Three thirds are a full turn: U2 = U', U2' = U.
    aMoves.push([match[1] as FtoFace, match[2] === "'" || match[2] === "2" ? 2 : 1]);
  }
  return aMoves;
}

export const formatFtoMoves = (aMoves: readonly FtoMove[]): string => aMoves.map(([face, k]) => face + (k === 2 ? "'" : "")).join(" ");

const N_TURNS = A_FACES.length * 2;
const N_SETS = 220;
/** Three pieces with 12 slots each. */
const N_THREE = 12 ** 3;

export type FtoStep = "center" | "triple" | "block";
/** The triples each step may solve (0-2, in turning order about U). */
const M_TRIPLES: Record<FtoStep, readonly (readonly number[])[]> = {
  center: [[]],
  triple: [[0], [1], [2]],
  block: [
    [0, 1],
    [1, 2],
    [2, 0],
  ],
};

interface Model {
  /** Turn -> new index of the edges / the triangle set / a triple. */
  aEdgeMoves: Uint16Array[];
  aSetMoves: Uint8Array[];
  aTripleMoves: Uint16Array[];
  /** Every slot after a turn. */
  aTurns: (readonly number[])[];
  aEdges: number[];
  aTriangles: number[];
  /** The stickers that may be used for each piece of each triple (corner, triangle, triangle). */
  aTriples: number[][][];
  edgeIndex: (aAt: readonly number[]) => number;
  setIndex: (aAt: readonly number[]) => number;
  tripleIndex: (aAt: readonly number[]) => number;
  /** Distance of edges * N_SETS + set. */
  center: Uint8Array;
  /** Finished edges -> the face the center is on. */
  mFace: Map<number, FtoFace>;
  /** Distance of edges * N_THREE + triple 0; for triple k the indices go through aTurnEdges / aTurnTriple first. */
  triple: () => Uint8Array;
  aTurnEdges: Uint16Array[];
  aTurnTriple: Uint16Array[];
}

/** Every slot the given stickers can get to. */
function reachable(aStart: readonly number[], aTurns: readonly (readonly number[])[]): number[] {
  const seen = new Set(aStart);
  for (const nSlot of seen) for (const aTurn of aTurns) seen.add(aTurn[nSlot] as number);
  return [...seen];
}

/** Breadth-first distances over a pair of coordinates. */
function distances(nFirst: number, nSecond: number, aFirst: readonly Uint16Array[], aSecond: readonly (Uint8Array | Uint16Array)[], aGoals: readonly number[]): Uint8Array {
  const dist = new Uint8Array(nFirst * nSecond).fill(255);
  const aQueue = new Int32Array(dist.length);
  let nTail = 0;
  for (const n of aGoals) {
    dist[n] = 0;
    aQueue[nTail++] = n;
  }
  for (let nHead = 0; nHead < nTail; nHead++) {
    const n = aQueue[nHead] as number;
    const a = Math.floor(n / nSecond);
    const b = n % nSecond;
    const nNextDist = (dist[n] as number) + 1;
    for (let m = 0; m < N_TURNS; m++) {
      const nNext = ((aFirst[m] as Uint16Array)[a] as number) * nSecond + ((aSecond[m] as Uint16Array)[b] as number);
      if (dist[nNext] !== 255) continue;
      dist[nNext] = nNextDist;
      aQueue[nTail++] = nNext;
    }
  }
  return dist;
}

function buildModel(): Model {
  const aSlots = ftoSlots();
  const aThirds = A_FACES.map(ftoFaceTurn);
  const aTurns = aThirds.flatMap((aTurn) => [aTurn, aTurn.map((n) => aTurn[n] as number)]);
  const own = (face: FtoFace, sKind: string) => aSlots.flatMap((s, i) => (s.face === face && s.kind === sKind ? [i] : []));
  const turnU = aThirds[0] as readonly number[];
  const about = (nSlot: number, nTimes: number): number => (nTimes === 0 ? nSlot : about(turnU[nSlot] as number, nTimes - 1));

  const aEdges = [0, 1, 2].map((k) => about(own("U", "edge")[0] as number, k));
  const aTriangles = own("U", "triangle");
  // Triple 0: a corner and the two U-layer triangles that no face turns without it; the others follow by U turns.
  const nCorner = own("U", "corner")[0] as number;
  const turnedBy = (nSlot: number) => aThirds.filter((aTurn) => aTurn[nSlot] !== nSlot);
  const aBeside = aSlots.flatMap((s, i) => (s.kind === "triangle" && s.face !== "U" && turnU[i] !== i && turnedBy(i).every((aTurn) => aTurn[nCorner] !== nCorner) ? [i] : []));
  const aTripleHome = [0, 1, 2].map((k) => [nCorner, ...aBeside].map((n) => about(n, k)));

  const aEdgeSlots = reachable(aEdges, aThirds);
  const aSetSlots = reachable(aTriangles, aThirds);
  const aCornerSlots = reachable([nCorner], aThirds);
  const aBesideSlots = reachable(aBeside, aThirds);
  const threeIndex = (aLists: readonly (readonly number[])[]) => (aAt: readonly number[]) => aAt.reduce((n, nSlot, j) => n * 12 + (aLists[j] as readonly number[]).indexOf(nSlot), 0);
  const edgeIndex = threeIndex([aEdgeSlots, aEdgeSlots, aEdgeSlots]);
  const tripleIndex = threeIndex([aCornerSlots, aBesideSlots, aBesideSlots]);
  /** Where a mapping of slots takes every index of three pieces. */
  const threeMap = (aLists: readonly (readonly number[])[], map: (nSlot: number) => number) => {
    const [a, b, c] = aLists.map((aList) => aList.map((nSlot) => aList.indexOf(map(nSlot)))) as [number[], number[], number[]];
    return Uint16Array.from({ length: N_THREE }, (_, n) => (a[Math.floor(n / 144)] as number) * 144 + (b[Math.floor(n / 12) % 12] as number) * 12 + (c[n % 12] as number));
  };

  // The center's triangles as bit masks of three slots.
  const aSets: number[] = [];
  for (let n = 0; n < 4096; n++) if (n.toString(2).replaceAll("0", "").length === 3) aSets.push(n);
  const mSet = new Map(aSets.map((nMask, i) => [nMask, i]));
  const setIndex = (aAt: readonly number[]) => mSet.get(aAt.reduce((n, nSlot) => n | (1 << aSetSlots.indexOf(nSlot)), 0)) as number;

  const aEdgeLists = [aEdgeSlots, aEdgeSlots, aEdgeSlots];
  const aTripleLists = [aCornerSlots, aBesideSlots, aBesideSlots];
  const aEdgeMoves = aTurns.map((aTurn) => threeMap(aEdgeLists, (n) => aTurn[n] as number));
  const aTripleMoves = aTurns.map((aTurn) => threeMap(aTripleLists, (n) => aTurn[n] as number));
  const aSetMoves = aTurns.map((aTurn) => Uint8Array.from(aSets, (nMask) => setIndex(aSetSlots.filter((_, i) => nMask & (1 << i)).map((nSlot) => aTurn[nSlot] as number))));

  // The finished pieces in every place they can get to (four faces, three turns each).
  const aAllRotations = ftoRotationPerms();
  const aRotations = aAllRotations.filter((aRotation) => aTriangles.every((n) => aSetSlots.includes(aRotation[n] as number)));
  const placed = (aAt: readonly number[], aRotation: readonly number[]) => aAt.map((n) => aRotation[n] as number);
  const mFace = new Map(aRotations.map((r) => [edgeIndex(placed(aEdges, r)), aSlots[r[aTriangles[0] as number] as number]?.face as FtoFace]));
  const center = distances(N_THREE, N_SETS, aEdgeMoves, aSetMoves, aRotations.map((r) => edgeIndex(placed(aEdges, r)) * N_SETS + setIndex(placed(aTriangles, r))));

  // Triple k is triple 0 of the puzzle turned back k times about U (the whole puzzle, so edge j is then edge j - k).
  const aBack = [0, 1, 2].map((k) => aRotations.find((r) => aEdges.every((n, j) => r[n] === aEdges[(j + 3 - k) % 3])) as readonly number[]);
  const aTurnEdges = aBack.map((r, k) => {
    const map = threeMap(aEdgeLists, (n) => r[n] as number);
    // Edge j of the turned puzzle is the old edge j + k.
    return map.map((n) => {
      const a = [Math.floor(n / 144), Math.floor(n / 12) % 12, n % 12];
      return (a[k % 3] as number) * 144 + (a[(k + 1) % 3] as number) * 12 + (a[(k + 2) % 3] as number);
    });
  });
  const aTurnTriple = aBack.map((r) => threeMap(aTripleLists, (n) => r[n] as number));

  let triple: Uint8Array | null = null;
  return {
    aEdgeMoves,
    aSetMoves,
    aTripleMoves,
    aTurns,
    aEdges,
    aTriangles,
    aTriples: aTripleHome.map((aHome) => aHome.map((n, j) => (j === 0 ? [n] : own(aSlots[n]?.face as FtoFace, "triangle")))),
    edgeIndex,
    setIndex,
    tripleIndex,
    center,
    mFace,
    triple: () => (triple ??= distances(N_THREE, N_THREE, aEdgeMoves, aTripleMoves, aRotations.map((r) => edgeIndex(placed(aEdges, r)) * N_THREE + tripleIndex(placed(aTripleHome[0] as number[], r))))),
    aTurnEdges,
    aTurnTriple,
  };
}

let cachedModel: Model | null = null;

/** Every way to take one of each list, no sticker twice. */
function choices(aLists: readonly (readonly number[])[]): number[][] {
  return aLists.reduce<number[][]>((aSoFar, aList) => aSoFar.flatMap((a) => aList.filter((n) => !a.includes(n)).map((n) => [...a, n])), [[]]);
}

/** Opposite faces: their turns can swap places, so only one order is tried. */
const A_OPPOSITE = (["D", "B", "BL", "BR", "F", "U", "L", "R"] as const).map((face) => A_FACES.indexOf(face));

export interface FtoSolution {
  aMoves: FtoMove[];
  /** The face the finished center is on, in the orientation of the scramble. */
  face: FtoFace;
}

/** A shortest solution of a step for a colour. */
export function solveFtoStep(aScramble: readonly FtoMove[], step: FtoStep, colour: FtoColour): FtoSolution {
  const model = (cachedModel ??= buildModel());
  const { aEdgeMoves, aSetMoves, aTripleMoves, aTurnEdges, aTurnTriple, center } = model;
  const triple = step === "center" ? new Uint8Array(0) : model.triple();
  const M_NAME = ftoNamesWithTop(M_COLOUR_FACE[colour]);
  const realFace = (face: FtoFace) => A_FACES.find((f) => M_NAME[f] === face) as FtoFace;
  const aScrambleTurns = aScramble.map(([face, k]) => model.aTurns[A_FACES.indexOf(M_NAME[face]) * 2 + k - 1] as readonly number[]);
  const scrambled = (nSlot: number) => aScrambleTurns.reduce((n, aTurn) => aTurn[n] as number, nSlot);

  const nEdges = model.edgeIndex(model.aEdges.map(scrambled));
  const nSet = model.setIndex(model.aTriangles.map(scrambled));
  const aStarts = M_TRIPLES[step].flatMap((aK) =>
    choices(aK.flatMap((k) => model.aTriples[k] as number[][])).map((aPieces) => {
      const aAt = aPieces.map(scrambled);
      return { aK, a: aK.length > 0 ? model.tripleIndex(aAt.slice(0, 3)) : 0, b: aK.length > 1 ? model.tripleIndex(aAt.slice(3)) : 0 };
    }),
  );

  const aPath: number[] = [];
  let nEnd = 0;
  /** Depth-first with nLeft turns left; kA / kB: the triples of the two coordinates, -1 for none. */
  const dfs = (e: number, s: number, a: number, b: number, kA: number, kB: number, nLeft: number, nLast: number): boolean => {
    let nBound = center[e * N_SETS + s] as number;
    if (nBound > nLeft) return false;
    if (kA >= 0) nBound = Math.max(nBound, triple[((aTurnEdges[kA] as Uint16Array)[e] as number) * N_THREE + ((aTurnTriple[kA] as Uint16Array)[a] as number)] as number);
    if (nBound > nLeft) return false;
    if (kB >= 0) nBound = Math.max(nBound, triple[((aTurnEdges[kB] as Uint16Array)[e] as number) * N_THREE + ((aTurnTriple[kB] as Uint16Array)[b] as number)] as number);
    if (nBound > nLeft) return false;
    if (nBound === 0) {
      nEnd = e;
      return true;
    }
    for (let m = 0; m < N_TURNS; m++) {
      const nFace = m >> 1;
      if (nFace === nLast || (nLast >= 0 && nFace < nLast && A_OPPOSITE[nFace] === nLast)) continue;
      const map = aTripleMoves[m] as Uint16Array;
      aPath.push(m);
      if (dfs((aEdgeMoves[m] as Uint16Array)[e] as number, (aSetMoves[m] as Uint8Array)[s] as number, map[a] as number, map[b] as number, kA, kB, nLeft - 1, nFace)) return true;
      aPath.pop();
    }
    return false;
  };
  let nDepth = 0;
  while (!aStarts.some(({ aK, a, b }) => dfs(nEdges, nSet, a, b, aK[0] ?? -1, aK[1] ?? -1, nDepth, -1))) nDepth++;
  return { aMoves: aPath.map((m) => [realFace(A_FACES[m >> 1] as FtoFace), m % 2 === 0 ? 1 : 2]), face: realFace(model.mFace.get(nEnd) as FtoFace) };
}
