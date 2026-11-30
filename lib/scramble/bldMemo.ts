/**
 * BLD helper (user pick from csTimer's list; own code): the memo of a 3x3x3 scramble in Speffz letters,
 * edges from buffer UF, corners from buffer UFR. The cube is a set of 54 stickers in 3D (x = R, y = U,
 * z = F); moves turn the stickers of their layers. Wide moves and rotations in the scramble change the
 * orientation, so the memo is read with the centers turned back home (white top, green front).
 */

type Vec = readonly [number, number, number];

interface Sticker {
  /** Home position and normal: the sticker's identity. */
  readonly home: string;
  pos: [number, number, number];
  normal: [number, number, number];
}

const key = (pos: Vec, normal: Vec) => `${pos.join(",")}|${normal.join(",")}`;

const M_FACE_NORMAL: Record<string, Vec> = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };

/** Speffz letters A-X per sticker, as [face of the sticker, cubie position]. */
const A_CORNER_LETTERS: readonly [string, Vec][] = [
  ["U", [-1, 1, -1]], ["U", [1, 1, -1]], ["U", [1, 1, 1]], ["U", [-1, 1, 1]],
  ["L", [-1, 1, -1]], ["L", [-1, 1, 1]], ["L", [-1, -1, 1]], ["L", [-1, -1, -1]],
  ["F", [-1, 1, 1]], ["F", [1, 1, 1]], ["F", [1, -1, 1]], ["F", [-1, -1, 1]],
  ["R", [1, 1, 1]], ["R", [1, 1, -1]], ["R", [1, -1, -1]], ["R", [1, -1, 1]],
  ["B", [1, 1, -1]], ["B", [-1, 1, -1]], ["B", [-1, -1, -1]], ["B", [1, -1, -1]],
  ["D", [-1, -1, 1]], ["D", [1, -1, 1]], ["D", [1, -1, -1]], ["D", [-1, -1, -1]],
];
const A_EDGE_LETTERS: readonly [string, Vec][] = [
  ["U", [0, 1, -1]], ["U", [1, 1, 0]], ["U", [0, 1, 1]], ["U", [-1, 1, 0]],
  ["L", [-1, 1, 0]], ["L", [-1, 0, 1]], ["L", [-1, -1, 0]], ["L", [-1, 0, -1]],
  ["F", [0, 1, 1]], ["F", [1, 0, 1]], ["F", [0, -1, 1]], ["F", [-1, 0, 1]],
  ["R", [1, 1, 0]], ["R", [1, 0, -1]], ["R", [1, -1, 0]], ["R", [1, 0, 1]],
  ["B", [0, 1, -1]], ["B", [-1, 0, -1]], ["B", [0, -1, -1]], ["B", [1, 0, -1]],
  ["D", [0, -1, 1]], ["D", [1, -1, 0]], ["D", [0, -1, -1]], ["D", [-1, -1, 0]],
];
const S_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWX";
/** Letters in the order cycle breaks try them: U and D stickers first, then the rest. */
const A_BREAK_ORDER = [0, 1, 2, 3, 20, 21, 22, 23, ...Array.from({ length: 16 }, (_, i) => i + 4)];
/** Buffers: UF edge (Speffz C) and UFR corner (Speffz C). */
const N_BUFFER = 2;

function solvedCube(): Sticker[] {
  const aStickers: Sticker[] = [];
  for (const normal of Object.values(M_FACE_NORMAL)) {
    const nAxis = normal.findIndex((n) => n !== 0);
    for (const a of [-1, 0, 1]) {
      for (const b of [-1, 0, 1]) {
        const pos: [number, number, number] = [0, 0, 0];
        const aOther = [0, 1, 2].filter((i) => i !== nAxis) as [number, number];
        pos[nAxis] = normal[nAxis] as number;
        pos[aOther[0]] = a;
        pos[aOther[1]] = b;
        aStickers.push({ home: key(pos, normal), pos, normal: [...normal] as [number, number, number] });
      }
    }
  }
  return aStickers;
}

/** One clockwise quarter turn about an axis (looking at the face in the axis' positive direction). */
function rotate(v: Vec, nAxis: number): [number, number, number] {
  const [x, y, z] = v;
  if (nAxis === 0) return [x, z, -y];
  if (nAxis === 1) return [-z, y, x];
  return [y, -x, z];
}

/** Moves: face, axis, sign of the turning face (+1: R U F side) and which layers turn. */
const M_MOVES: Record<string, { nAxis: number; nSign: number; aLayers: readonly number[] }> = {
  R: { nAxis: 0, nSign: 1, aLayers: [1] },
  L: { nAxis: 0, nSign: -1, aLayers: [-1] },
  U: { nAxis: 1, nSign: 1, aLayers: [1] },
  D: { nAxis: 1, nSign: -1, aLayers: [-1] },
  F: { nAxis: 2, nSign: 1, aLayers: [1] },
  B: { nAxis: 2, nSign: -1, aLayers: [-1] },
  M: { nAxis: 0, nSign: -1, aLayers: [0] },
  E: { nAxis: 1, nSign: -1, aLayers: [0] },
  S: { nAxis: 2, nSign: 1, aLayers: [0] },
  x: { nAxis: 0, nSign: 1, aLayers: [-1, 0, 1] },
  y: { nAxis: 1, nSign: 1, aLayers: [-1, 0, 1] },
  z: { nAxis: 2, nSign: 1, aLayers: [-1, 0, 1] },
};

const RE_MOVE = /^([RLUDFBMESxyz])(w?)(2'|2|')?$/;
const RE_WIDE_LOWER = /^([rludfb])(2'|2|')?$/;

/** Applies a scramble; false when it contains anything this model does not know. */
export function applyScramble(aStickers: Sticker[], sScramble: string): boolean {
  for (const sToken of sScramble.trim().split(/\s+/).filter(Boolean)) {
    const lower = RE_WIDE_LOWER.exec(sToken);
    const match = lower ? [sToken, (lower[1] as string).toUpperCase(), "w", lower[2]] : RE_MOVE.exec(sToken);
    if (!match) return false;
    const move = M_MOVES[match[1] as string];
    if (!move) return false;
    const aLayers = match[2] === "w" ? (move.nSign > 0 ? [0, 1] : [-1, 0]) : move.aLayers;
    const nTurns = match[3] === "'" ? 3 : match[3] ? 2 : 1;
    // Clockwise for a face on the negative side is counter-clockwise about the positive axis.
    const nQuarter = move.nSign > 0 ? nTurns : (4 - nTurns) % 4;
    for (const sticker of aStickers) {
      if (!aLayers.includes(sticker.pos[move.nAxis] as number)) continue;
      for (let i = 0; i < nQuarter; i++) {
        sticker.pos = rotate(sticker.pos, move.nAxis);
        sticker.normal = rotate(sticker.normal, move.nAxis);
      }
    }
  }
  return true;
}

/** Turns the whole cube until the U and F centers are home again (wide moves move them). */
function reorient(aStickers: Sticker[]): void {
  const sU = key([0, 1, 0], [0, 1, 0]);
  const sF = key([0, 0, 1], [0, 0, 1]);
  for (const sFirst of ["", "x", "x2", "x'", "z", "z'"]) {
    for (const sSecond of ["", "y", "y2", "y'"]) {
      const aTry = aStickers.map((s) => ({ ...s, pos: [...s.pos] as [number, number, number], normal: [...s.normal] as [number, number, number] }));
      applyScramble(aTry, `${sFirst} ${sSecond}`);
      const u = aTry.find((s) => s.home === sU);
      const f = aTry.find((s) => s.home === sF);
      if (u && f && key(u.pos, u.normal) === sU && key(f.pos, f.normal) === sF) {
        aTry.forEach((s, i) => Object.assign(aStickers[i] as Sticker, s));
        return;
      }
    }
  }
}

interface PieceSet {
  /** Sticker keys (home position + normal) per letter A-X. */
  aLetterKeys: string[];
  /** For each letter, the letters of the same piece (2 for edges, 3 for corners). */
  aPieceOf: number[][];
}

function pieceSet(aLetters: readonly [string, Vec][]): PieceSet {
  const aLetterKeys = aLetters.map(([sFace, pos]) => key(pos, M_FACE_NORMAL[sFace] as Vec));
  const aPieceOf = aLetters.map(([, pos]) => aLetters.flatMap(([, other], i) => (other.join() === pos.join() ? [i] : [])));
  return { aLetterKeys, aPieceOf };
}

const EDGES = pieceSet(A_EDGE_LETTERS);
const CORNERS = pieceSet(A_CORNER_LETTERS);

/**
 * Letters of one piece type: start at the buffer, follow where each sticker belongs; when the cycle
 * returns to the buffer, break into the first unsolved piece (alphabetical) and close that cycle with
 * the letter of the same piece. Pieces solved in place are skipped; twisted / flipped ones show up as a
 * two-letter cycle on the same piece.
 */
function trace(set: PieceSet, mWhere: Map<string, string>): string[] {
  const nLetters = set.aLetterKeys.length;
  // What sits at each letter position now: the letter of the sticker that is there.
  const aAt = set.aLetterKeys.map((sKey) => set.aLetterKeys.indexOf(mWhere.get(sKey) ?? ""));
  const piece = (n: number) => Math.min(...(set.aPieceOf[n] as number[]));
  const bSolved = (n: number) => (set.aPieceOf[n] as number[]).every((m) => aAt[m] === m);
  const done = new Set<number>([piece(N_BUFFER)]);
  for (let n = 0; n < nLetters; n++) if (bSolved(n)) done.add(piece(n));
  const aOut: string[] = [];
  let nCurrent = N_BUFFER;
  let nCycleStart: number | null = null;
  for (let nGuard = 0; nGuard < 64; nGuard++) {
    const nTarget = aAt[nCurrent] as number;
    const bClosed = piece(nTarget) === piece(N_BUFFER) || (nCycleStart !== null && piece(nTarget) === piece(nCycleStart));
    if (!bClosed) {
      aOut.push(S_LETTERS[nTarget] as string);
      done.add(piece(nTarget));
      nCurrent = nTarget;
      continue;
    }
    if (nCycleStart !== null) aOut.push(S_LETTERS[nTarget] as string);
    // Break into the U / D sticker of a piece first (A-D, U-X), as memo is usually written.
    const nNext = A_BREAK_ORDER.filter((n) => n < nLetters).find((n) => !done.has(piece(n)));
    if (nNext === undefined) break;
    nCycleStart = nNext;
    done.add(piece(nNext));
    aOut.push(S_LETTERS[nNext] as string);
    nCurrent = nNext;
  }
  return aOut;
}

export interface BldMemo {
  aEdges: string[];
  aCorners: string[];
  /** Odd number of edge targets: the parity algorithm is needed. */
  bParity: boolean;
}

/** The memo of a 3x3x3 scramble; null for notation this model does not know (it is then not shown). */
export function bldMemo(sScramble: string): BldMemo | null {
  const aStickers = solvedCube();
  if (!applyScramble(aStickers, sScramble)) return null;
  reorient(aStickers);
  // Where each position's sticker came from: position key -> home key of the sticker there.
  const mWhere = new Map(aStickers.map((s) => [key(s.pos, s.normal), s.home]));
  const aEdges = trace(EDGES, mWhere);
  const aCorners = trace(CORNERS, mWhere);
  return { aEdges, aCorners, bParity: aEdges.length % 2 === 1 };
}

/** "AB CD E" */
export function pairUp(aLetters: readonly string[]): string {
  const aPairs: string[] = [];
  for (let i = 0; i < aLetters.length; i += 2) aPairs.push(aLetters.slice(i, i + 2).join(""));
  return aPairs.join(" ");
}

export { solvedCube };
