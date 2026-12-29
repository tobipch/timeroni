/**
 * Solver tool, FTO (user request 2026-12-29): the shortest first center (first step of the Bencisco method)
 * for a colour. A center is the hexagon of a face: its three triangles and its three edges, the edges in the
 * right order around it. An FTO has no fixed centers, so a finished center may be on any face it can get to.
 * Own code.
 *
 * Model: the colour's stickers on the sticker slots of lib/algs/fto.ts. An edge never flips in its slot, so
 * the slot of its sticker says everything (12 per edge); the three triangles look alike (one of 220 sets of 3
 * out of 12 slots). One breadth-first distance table over these 380,160 indices, for the colour on U, serves
 * all eight colours: the scramble's faces are renamed for a rotation that brings the colour to U.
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

const N_MOVES = A_FACES.length * 2;
const N_SETS = 220;
const N_STATES = 12 ** 3 * N_SETS;

interface CenterTable {
  /** Move -> new index of the edge triple / of the triangle set. */
  aEdgeMoves: Uint16Array[];
  aSetMoves: Uint8Array[];
  dist: Uint8Array;
  /** Finished states and the face the center is on. */
  mGoals: Map<number, FtoFace>;
  nSolved: number;
}

/** Every slot the given stickers can get to. */
function reachable(aStart: readonly number[], aTurns: readonly (readonly number[])[]): number[] {
  const seen = new Set(aStart);
  for (const nSlot of seen) for (const aTurn of aTurns) seen.add(aTurn[nSlot] as number);
  return [...seen];
}

function buildCenterTable(): CenterTable {
  const aSlots = ftoSlots();
  const aQuarter = A_FACES.map(ftoFaceTurn);
  const aTurns = aQuarter.flatMap((aTurn) => [aTurn, aTurn.map((n) => aTurn[n] as number)]);
  const own = (sKind: string) => aSlots.flatMap((s, i) => (s.face === "U" && s.kind === sKind ? [i] : []));
  const aOwnEdges = own("edge");
  const aOwnTriangles = own("triangle");
  const aEdgeSlots = reachable(aOwnEdges, aQuarter);
  const aTriangleSlots = reachable(aOwnTriangles, aQuarter);

  // Triangle sets as bit masks of three slots.
  const aSets: number[] = [];
  for (let n = 0; n < 4096; n++) if (n.toString(2).replaceAll("0", "").length === 3) aSets.push(n);
  const mSet = new Map(aSets.map((nMask, i) => [nMask, i]));

  const edgeIndex = (aAt: readonly number[]) => aAt.reduce((n, nSlot) => n * 12 + aEdgeSlots.indexOf(nSlot), 0);
  const setIndex = (aAt: readonly number[]) => mSet.get(aAt.reduce((n, nSlot) => n | (1 << aTriangleSlots.indexOf(nSlot)), 0)) as number;

  const aEdgeMoves = aTurns.map((aTurn) => {
    const aNext = aEdgeSlots.map((nSlot) => aEdgeSlots.indexOf(aTurn[nSlot] as number));
    return Uint16Array.from({ length: 12 ** 3 }, (_, n) => (aNext[Math.floor(n / 144)] as number) * 144 + (aNext[Math.floor(n / 12) % 12] as number) * 12 + (aNext[n % 12] as number));
  });
  const aSetMoves = aTurns.map((aTurn) => Uint8Array.from(aSets, (nMask) => setIndex(aTriangleSlots.filter((_, i) => nMask & (1 << i)).map((nSlot) => aTurn[nSlot] as number))));

  // The finished center in every place the triangles can get to (four faces, three turns each).
  const mGoals = new Map<number, FtoFace>();
  for (const aRotation of ftoRotationPerms()) {
    const aTriangles = aOwnTriangles.map((n) => aRotation[n] as number);
    if (!aTriangles.every((n) => aTriangleSlots.includes(n))) continue;
    mGoals.set(edgeIndex(aOwnEdges.map((n) => aRotation[n] as number)) * N_SETS + setIndex(aTriangles), aSlots[aTriangles[0] as number]?.face as FtoFace);
  }

  const dist = new Uint8Array(N_STATES).fill(255);
  const aQueue = [...mGoals.keys()];
  for (const n of aQueue) dist[n] = 0;
  for (const n of aQueue) {
    const nEdge = Math.floor(n / N_SETS);
    const nSet = n % N_SETS;
    for (let m = 0; m < N_MOVES; m++) {
      const nNext = ((aEdgeMoves[m] as Uint16Array)[nEdge] as number) * N_SETS + ((aSetMoves[m] as Uint8Array)[nSet] as number);
      if (dist[nNext] !== 255) continue;
      dist[nNext] = (dist[n] as number) + 1;
      aQueue.push(nNext);
    }
  }
  return { aEdgeMoves, aSetMoves, dist, mGoals, nSolved: edgeIndex(aOwnEdges) * N_SETS + setIndex(aOwnTriangles) };
}

let centerTable: CenterTable | null = null;

export interface CenterSolution {
  aMoves: FtoMove[];
  /** The face the finished center is on, in the orientation of the scramble. */
  face: FtoFace;
}

/** A shortest solution of a colour's center. */
export function solveFirstCenter(aScramble: readonly FtoMove[], colour: FtoColour): CenterSolution {
  centerTable ??= buildCenterTable();
  const { aEdgeMoves, aSetMoves, dist, mGoals, nSolved } = centerTable;
  const M_NAME = ftoNamesWithTop(M_COLOUR_FACE[colour]);
  const realFace = (face: FtoFace) => A_FACES.find((f) => M_NAME[f] === face) as FtoFace;
  const turned = (n: number, m: number) => ((aEdgeMoves[m] as Uint16Array)[Math.floor(n / N_SETS)] as number) * N_SETS + ((aSetMoves[m] as Uint8Array)[n % N_SETS] as number);

  let nState = aScramble.reduce((n, [face, k]) => turned(n, A_FACES.indexOf(M_NAME[face]) * 2 + k - 1), nSolved);
  const aMoves: FtoMove[] = [];
  while (dist[nState] !== 0) {
    // Every unfinished state has a move that brings it one closer.
    const nDist = dist[nState] as number;
    let m = 0;
    while (dist[turned(nState, m)] !== nDist - 1) m++;
    nState = turned(nState, m);
    aMoves.push([realFace(A_FACES[m >> 1] as FtoFace), m % 2 === 0 ? 1 : 2]);
  }
  return { aMoves, face: realFace(mGoals.get(nState) as FtoFace) };
}
