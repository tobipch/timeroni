import { applyFaceTurn, solvedState, type CubeState, type OrbitState } from "@/lib/scramble/subsets";

/*
 * Cube states of the Alg Trainer (cubing.js layout, lib/scramble/subsets.ts): composing states, turning
 * the U layer before / after a case, a short text code for stored cases and the stickers of the top layer
 * for the case diagrams.
 */

/** X then Y: Y acts like a move on X (slot i takes what X had at Y's slot, twisted by Y's orientation). */
function composeOrbit(x: OrbitState, y: OrbitState, nMod: number): OrbitState {
  return {
    pieces: y.pieces.map((n) => x.pieces[n] as number),
    orientation: y.pieces.map((n, i) => ((x.orientation[n] as number) + (y.orientation[i] as number)) % nMod),
  };
}

export function compose(x: CubeState, y: CubeState): CubeState {
  return {
    EDGES: composeOrbit(x.EDGES, y.EDGES, 2),
    CORNERS: composeOrbit(x.CORNERS, y.CORNERS, 3),
  };
}

/** The solved cube with the U layer turned k quarter turns clockwise. */
export function uState(k: number): CubeState {
  return applyFaceTurn(solvedState(), "U", ((k % 4) + 4) % 4);
}

/**
 * A case with random AUFs: U^post . case . U^-pre. The solver turns the top nPre times, does the
 * algorithm and ends with a top turn (the left factor only renames the top pieces, so it is the same case
 * needing another final turn).
 */
export function withAuf(state: CubeState, nPre: number, nPost: number): CubeState {
  return compose(compose(uState(nPost), state), uState(-nPre));
}

/** Pieces of the corners after a y rotation of the whole cube. */
const A_Y_CORNERS = [1, 2, 3, 0, 7, 4, 5, 6];

/**
 * 2x2x2: the same case, held the same way, in the colours that put the down-back-left corner home (it has no
 * centres; the scrambles turn only R, U and F).
 */
export function withCornerHome(state: CubeState): CubeState {
  let pieces = [...state.CORNERS.pieces];
  while (pieces[6] !== 6) pieces = pieces.map((n) => A_Y_CORNERS[n] as number);
  return { ...state, CORNERS: { ...state.CORNERS, pieces } };
}

/** EG-1: the side of the two solved bottom corners. */
export function barSide(state: CubeState): Face | null {
  const at = (n: number) => (state.CORNERS.pieces[4 + (n % 4)] as number) - 4;
  const nPair = [0, 1, 2, 3].filter((n) => at(n + 1) === (at(n) + 1) % 4);
  return nPair.length === 1 ? (["F", "L", "B", "R"] as const)[nPair[0] as number] ?? null : null;
}

const S_DIGITS = "0123456789ab";

/** "edges perm | edges orientation | corners perm | corners orientation" as one 40 character string. */
export function encodeState(state: CubeState): string {
  const orbit = (o: OrbitState) => o.pieces.map((n) => S_DIGITS[n]).join("") + o.orientation.join("");
  return orbit(state.EDGES) + orbit(state.CORNERS);
}

export function decodeState(sCode: string): CubeState {
  const digits = (s: string) => [...s].map((c) => S_DIGITS.indexOf(c));
  return {
    EDGES: {
      pieces: digits(sCode.slice(0, 12)),
      orientation: digits(sCode.slice(12, 24)),
    },
    CORNERS: {
      pieces: digits(sCode.slice(24, 32)),
      orientation: digits(sCode.slice(32, 40)),
    },
  };
}

/** Faces as colour ids for a cube held yellow top, green front: U yellow, F green, R orange, B blue, L red, D white. */
export type Face = "U" | "R" | "F" | "D" | "L" | "B";

/** Stickers of each piece, clockwise from outside, starting with the U / D sticker (edges: as named). */
const A_CORNER_FACES: readonly (readonly Face[])[] = [
  ["U", "F", "R"],
  ["U", "R", "B"],
  ["U", "B", "L"],
  ["U", "L", "F"],
  ["D", "R", "F"],
  ["D", "F", "L"],
  ["D", "L", "B"],
  ["D", "B", "R"],
];
const A_EDGE_FACES: readonly (readonly Face[])[] = [
  ["U", "F"],
  ["U", "R"],
  ["U", "B"],
  ["U", "L"],
  ["D", "F"],
  ["D", "R"],
  ["D", "B"],
  ["D", "L"],
  ["F", "R"],
  ["F", "L"],
  ["B", "R"],
  ["B", "L"],
];

/** The colour (home face) of the sticker a slot shows on one of its faces. */
function sticker(orbit: OrbitState, aFaces: readonly (readonly Face[])[], nSlot: number, face: Face): Face {
  const aSlot = aFaces[nSlot] as readonly Face[];
  const nPos = aSlot.indexOf(face);
  const nPiece = orbit.pieces[nSlot] as number;
  const nLen = aSlot.length;
  return (aFaces[nPiece] as readonly Face[])[(nPos + (orbit.orientation[nSlot] as number)) % nLen] as Face;
}

const cornerSticker = (state: CubeState, nSlot: number, face: Face) => sticker(state.CORNERS, A_CORNER_FACES, nSlot, face);
const edgeSticker = (state: CubeState, nSlot: number, face: Face) => sticker(state.EDGES, A_EDGE_FACES, nSlot, face);

/** Top layer seen from above: top 3x3 (rows back to front, columns left to right) and the side rows. */
export interface TopStickers {
  aTop: Face[][];
  /** Left to right as seen from above (B: left = L side); R and L back to front. */
  B: Face[];
  R: Face[];
  F: Face[];
  L: Face[];
}

/** Corner slots: 0 UFR, 1 URB, 2 UBL, 3 ULF; edge slots 0 UF, 1 UR, 2 UB, 3 UL. */
export function topStickers(state: CubeState): TopStickers {
  const c = (n: number, f: Face) => cornerSticker(state, n, f);
  const e = (n: number, f: Face) => edgeSticker(state, n, f);
  return {
    aTop: [
      [c(2, "U"), e(2, "U"), c(1, "U")],
      [e(3, "U"), "U", e(1, "U")],
      [c(3, "U"), e(0, "U"), c(0, "U")],
    ],
    B: [c(2, "B"), e(2, "B"), c(1, "B")],
    R: [c(1, "R"), e(1, "R"), c(0, "R")],
    F: [c(3, "F"), e(0, "F"), c(0, "F")],
    L: [c(2, "L"), e(3, "L"), c(3, "L")],
  };
}

const RE_FACE_MOVE = /^([URFDLB])(2|')?$/;

/** Applies face turns ("R U2 F'"); null for anything else (wide moves, slices, rotations). */
export function applyFaceAlg(state: CubeState, sAlg: string): CubeState | null {
  let next = state;
  for (const sToken of sAlg.trim().split(/\s+/).filter(Boolean)) {
    const match = RE_FACE_MOVE.exec(sToken);
    if (!match) return null;
    next = applyFaceTurn(next, match[1] as string, match[2] === "2" ? 2 : match[2] === "'" ? 3 : 1);
  }
  return next;
}

export function invertFaceAlg(sAlg: string): string {
  return sAlg
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .reverse()
    .map((s) => (s.endsWith("2") ? s : s.endsWith("'") ? s.slice(0, -1) : `${s}'`))
    .join(" ");
}
