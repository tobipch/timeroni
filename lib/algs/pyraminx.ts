import { turnVertex, solvedPyraminx, type PyraminxState } from "@/lib/scramble/pyraminx";
import type { OrbitState } from "@/lib/scramble/subsets";

/*
 * Pyraminx for the Alg Trainer: algorithms in WCA notation applied to the piece state of
 * lib/scramble/pyraminx.ts (cubing.js layout), and a sticker model for the case diagrams: a regular
 * tetrahedron, each face cut into 9 triangles, a vertex turn rotates every sticker nearer than 2/3 to that
 * vertex (tip, center, the three edges around it) by 120 degrees.
 */

/** Vertices U, B, R, L (index as in lib/scramble/pyraminx.ts). */
const A_VERTICES: readonly [number, number, number][] = [
  [1, 1, 1],
  [-1, 1, -1],
  [1, -1, -1],
  [-1, -1, 1],
];
const S_VERTEX_NAMES = "UBRL";

const RE_MOVE = /^([UBRLubrl])('?)$/;

/** Parsed moves: vertex, quarter (1 clockwise, 2 counter-clockwise), tip only. */
function parse(sAlg: string): { nVertex: number; nTurns: number; bTip: boolean }[] | null {
  const aOut: { nVertex: number; nTurns: number; bTip: boolean }[] = [];
  for (const sToken of sAlg.trim().split(/\s+/).filter(Boolean)) {
    const match = RE_MOVE.exec(sToken);
    if (!match) return null;
    const sName = match[1] as string;
    aOut.push({
      nVertex: S_VERTEX_NAMES.indexOf(sName.toUpperCase()),
      nTurns: match[2] ? 2 : 1,
      bTip: sName === sName.toLowerCase(),
    });
  }
  return aOut;
}

export function invertPyraminxAlg(sAlg: string): string {
  return sAlg
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .reverse()
    .map((s) => (s.endsWith("'") ? s.slice(0, -1) : `${s}'`))
    .join(" ");
}

/** The piece state after an algorithm (tips turned too); null for unknown notation. */
export function applyPyraminxAlg(state: PyraminxState, sAlg: string): PyraminxState | null {
  const aMoves = parse(sAlg);
  if (!aMoves) return null;
  let next = state;
  for (const move of aMoves) {
    if (move.bTip) {
      const tips = next.CORNERS2.orientation.map((n, i) => (i === move.nVertex ? (n + move.nTurns) % 3 : n));
      next = {
        ...next,
        CORNERS2: { pieces: next.CORNERS2.pieces, orientation: tips },
      };
    } else next = turnVertex(next, move.nVertex, move.nTurns);
  }
  return next;
}

/** The case an algorithm solves: its inverse applied to the solved puzzle. */
export function pyraminxCaseState(sAlg: string): PyraminxState | null {
  return applyPyraminxAlg(solvedPyraminx(), invertPyraminxAlg(sAlg));
}

/** "edge pieces, edge flips, center twists" (16 digits; tips are not part of a case). */
export function encodePyraminx(s: PyraminxState): string {
  return s.EDGES.pieces.join("") + s.EDGES.orientation.join("") + s.CORNERS.orientation.join("");
}

export function decodePyraminx(sCode: string): PyraminxState {
  const digits = (s: string) => [...s].map(Number);
  return {
    EDGES: {
      pieces: digits(sCode.slice(0, 6)),
      orientation: digits(sCode.slice(6, 12)),
    },
    CORNERS: { pieces: [0, 1, 2, 3], orientation: digits(sCode.slice(12, 16)) },
    CORNERS2: { pieces: [0, 1, 2, 3], orientation: [0, 0, 0, 0] },
  };
}

/** X then Y (Y acts like a move on X); tips are taken from X. */
export function composePyraminx(x: PyraminxState, y: PyraminxState): PyraminxState {
  const orbit = (a: OrbitState, b: OrbitState, nMod: number) => ({
    pieces: b.pieces.map((n) => a.pieces[n] as number),
    orientation: b.pieces.map((n, i) => ((a.orientation[n] as number) + (b.orientation[i] as number)) % nMod),
  });
  return {
    EDGES: orbit(x.EDGES, y.EDGES, 2),
    CORNERS: orbit(x.CORNERS, y.CORNERS, 3),
    CORNERS2: x.CORNERS2,
  };
}

// ---------- Stickers ----------

/** Faces by the vertex they are opposite to; each face lists its corners in drawing order. */
const A_FACE_CORNERS: readonly (readonly [number, number, number])[] = [
  [3, 2, 1], // opposite U: the bottom (L, R, B)
  [0, 3, 2], // opposite B: the front (U, L, R)
  [0, 1, 3], // opposite R: the left (U, B, L)
  [0, 2, 1], // opposite L: the right (U, R, B)
];

interface StickerSpot {
  nFace: number;
  /** Barycentric corners of the small triangle over the face's three corners. */
  aTriangle: [number, number, number][];
  /** 3D centroid. */
  aCenter: [number, number, number];
}

function spots(): StickerSpot[] {
  const aOut: StickerSpot[] = [];
  A_FACE_CORNERS.forEach((aCorners, nFace) => {
    const add = (aTriangle: [number, number, number][]) => {
      const bary = aTriangle.reduce<[number, number, number]>((acc, t) => [acc[0] + t[0] / 9, acc[1] + t[1] / 9, acc[2] + t[2] / 9], [0, 0, 0]);
      const aCenter = [0, 1, 2].map((k) => aCorners.reduce((n, nVertex, i) => n + (bary[i] as number) * ((A_VERTICES[nVertex] as number[])[k] as number), 0)) as [number, number, number];
      aOut.push({ nFace, aTriangle, aCenter });
    };
    for (let i = 0; i <= 2; i++) {
      for (let j = 0; i + j <= 2; j++) {
        const k = 2 - i - j;
        add([
          [i + 1, j, k],
          [i, j + 1, k],
          [i, j, k + 1],
        ]);
        if (i + j <= 1 && k >= 1) {
          add([
            [i + 1, j + 1, k - 1],
            [i + 1, j, k],
            [i, j + 1, k],
          ]);
        }
      }
    }
  });
  return aOut;
}

export const A_PYRAMINX_SPOTS = spots();

/** Rotation of a point about a vertex axis: clockwise seen from outside the vertex, 120 degrees. */
function rotate(p: readonly number[], nVertex: number): [number, number, number] {
  const v = A_VERTICES[nVertex] as [number, number, number];
  const nLen = Math.hypot(...v);
  const k = v.map((n) => n / nLen);
  const nAngle = (-2 * Math.PI) / 3;
  const nCos = Math.cos(nAngle);
  const nSin = Math.sin(nAngle);
  const nDot = (k[0] as number) * (p[0] as number) + (k[1] as number) * (p[1] as number) + (k[2] as number) * (p[2] as number);
  const cross = [
    (k[1] as number) * (p[2] as number) - (k[2] as number) * (p[1] as number),
    (k[2] as number) * (p[0] as number) - (k[0] as number) * (p[2] as number),
    (k[0] as number) * (p[1] as number) - (k[1] as number) * (p[0] as number),
  ];
  return [0, 1, 2].map((i) => (p[i] as number) * nCos + (cross[i] as number) * nSin + (k[i] as number) * nDot * (1 - nCos)) as [number, number, number];
}

/** How far a point is toward a vertex: 1 at the vertex, 0 on the opposite face. */
function weight(p: readonly number[], nVertex: number): number {
  const v = A_VERTICES[nVertex] as number[];
  // The opposite face lies at v . p = -1, the vertex at 3.
  const nDot = (v[0] as number) * (p[0] as number) + (v[1] as number) * (p[1] as number) + (v[2] as number) * (p[2] as number);
  return (nDot + 1) / 4;
}

/** For each vertex and turn size (tip / layer): where each spot's sticker goes. */
function movePermutations(): number[][][] {
  return [0, 1, 2, 3].map((nVertex) =>
    [2 / 3, 1 / 3].map((nCut) =>
      A_PYRAMINX_SPOTS.map((spot, i) => {
        if (weight(spot.aCenter, nVertex) <= nCut) return i;
        const p = rotate(spot.aCenter, nVertex);
        let nBest = i;
        let nBestDist = Infinity;
        A_PYRAMINX_SPOTS.forEach((other, j) => {
          const nDist = Math.hypot(other.aCenter[0] - p[0], other.aCenter[1] - p[1], other.aCenter[2] - p[2]);
          if (nDist < nBestDist) {
            nBestDist = nDist;
            nBest = j;
          }
        });
        return nBest;
      }),
    ),
  );
}
const A_MOVE_PERMS = movePermutations();

/** Sticker colours (home face per spot) after an algorithm from solved; null for unknown notation. */
export function pyraminxStickers(sAlg: string): number[] | null {
  const aMoves = parse(sAlg);
  if (!aMoves) return null;
  let aFaces = A_PYRAMINX_SPOTS.map((s) => s.nFace);
  for (const move of aMoves) {
    const aPerm = (A_MOVE_PERMS[move.nVertex] as number[][])[move.bTip ? 0 : 1] as number[];
    for (let t = 0; t < move.nTurns; t++) {
      const next = aFaces.slice();
      aPerm.forEach((nTo, nFrom) => (next[nTo] = aFaces[nFrom] as number));
      aFaces = next;
    }
  }
  return aFaces;
}

/** Spot indices of the edge stickers between two vertices (tests, diagrams). */
export function edgeSpots(nA: number, nB: number): number[] {
  return A_PYRAMINX_SPOTS.flatMap((spot, i) => (Math.abs(weight(spot.aCenter, nA) - 4 / 9) < 1e-9 && Math.abs(weight(spot.aCenter, nB) - 4 / 9) < 1e-9 ? [i] : []));
}

/** Net: the front face pointing up in the middle, left, right and bottom faces folded out around it. */
export function netCorners(nFace: number): [number, number][] {
  const nH = Math.sqrt(3) / 2;
  const U: [number, number] = [0.5, 0];
  const L: [number, number] = [0, nH];
  const R: [number, number] = [1, nH];
  const mirror = (p: [number, number], a: [number, number], b: [number, number]): [number, number] => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
    const foot: [number, number] = [a[0] + t * dx, a[1] + t * dy];
    return [2 * foot[0] - p[0], 2 * foot[1] - p[1]];
  };
  // Corner order as in A_FACE_CORNERS.
  if (nFace === 1) return [U, L, R];
  if (nFace === 2) return [U, mirror(R, U, L), L];
  if (nFace === 3) return [U, R, mirror(L, U, R)];
  return [L, R, mirror(U, L, R)];
}
