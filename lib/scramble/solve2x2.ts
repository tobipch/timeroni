/**
 * 2x2x2 scrambles in R, U and F only (user request; WCA scrambles use these three faces): the down-back-left
 * corner (slot 6) stays where it is, the state is solved optimally by IDA* and the solution inverted.
 * Corner slots and move data follow cubing.js's 2x2x2 kpuzzle (0 UFR, 1 URB, 2 UBL, 3 ULF, 4 DFR, 5 DLF,
 * 6 DBL, 7 DRB): after a move slot i holds what slot perm[i] held, with orientation + delta[i]
 * (tests/unit/solve2x2.test.ts checks the tables against cubing.js).
 */
import type { OrbitState } from "./subsets";

interface Transform {
  perm: readonly number[];
  delta: readonly number[];
}

const M_TABLES: Record<"R" | "U" | "F" | "x" | "y", Transform> = {
  R: { perm: [4, 0, 2, 3, 7, 5, 6, 1], delta: [2, 1, 0, 0, 1, 0, 0, 2] },
  U: { perm: [1, 2, 3, 0, 4, 5, 6, 7], delta: [0, 0, 0, 0, 0, 0, 0, 0] },
  F: { perm: [3, 1, 2, 5, 0, 4, 6, 7], delta: [1, 0, 0, 2, 2, 1, 0, 0] },
  x: { perm: [4, 0, 3, 5, 7, 6, 2, 1], delta: [2, 1, 2, 1, 1, 2, 1, 2] },
  y: { perm: [1, 2, 3, 0, 7, 4, 5, 6], delta: [0, 0, 0, 0, 0, 0, 0, 0] },
};
const A_FACES = ["R", "U", "F"] as const;
const N_SLOT_FIXED = 6;

function apply(state: OrbitState, t: Transform): OrbitState {
  return {
    pieces: t.perm.map((p) => state.pieces[p] as number),
    orientation: t.perm.map((p, i) => ((state.orientation[p] as number) + (t.delta[i] as number)) % 3),
  };
}

/** A transform as a state (what it does to the solved cube), and the inverse transform. */
const asState = (t: Transform): OrbitState => ({ pieces: [...t.perm], orientation: [...t.delta] });
const asTransform = (s: OrbitState): Transform => ({ perm: s.pieces, delta: s.orientation });
function inverse(t: Transform): Transform {
  const perm: number[] = [];
  const delta: number[] = [];
  t.perm.forEach((p, i) => {
    perm[p] = i;
    delta[p] = (3 - (t.delta[i] as number)) % 3;
  });
  return { perm, delta };
}

const bFixedHome = (s: OrbitState) => s.pieces[N_SLOT_FIXED] === N_SLOT_FIXED && s.orientation[N_SLOT_FIXED] === 0;
const SOLVED: OrbitState = { pieces: [0, 1, 2, 3, 4, 5, 6, 7], orientation: [0, 0, 0, 0, 0, 0, 0, 0] };

/** The 24 ways to hold the cube (x and y turns from the solved cube). */
const A_ROTATIONS: readonly Transform[] = (() => {
  const aOut: OrbitState[] = [];
  const key = (s: OrbitState) => s.pieces.join() + s.orientation.join();
  const aFront = [SOLVED];
  while (aFront.length) {
    const s = aFront.pop() as OrbitState;
    if (aOut.some((o) => key(o) === key(s))) continue;
    aOut.push(s);
    aFront.push(apply(s, M_TABLES.x), apply(s, M_TABLES.y));
  }
  return aOut.map(asTransform);
})();

/**
 * The same case with the DBL corner home. First a recolouring about the U / D axis (y' state y), which
 * keeps the case exactly as it is (CLL, EG, LS: a solved bottom corner goes to DBL); otherwise the cube
 * held another way (any state).
 */
function withFixedCorner(state: OrbitState, rand: () => number): OrbitState {
  if (bFixedHome(state)) return state;
  const aConjugated = [1, 2, 3].map((n) => {
    let y: Transform = M_TABLES.y;
    for (let i = 1; i < n; i++) y = asTransform(apply(asState(y), M_TABLES.y));
    return apply(apply(apply(SOLVED, inverse(y)), asTransform(state)), y);
  });
  const aGood = aConjugated.filter(bFixedHome);
  if (aGood.length) return aGood[Math.floor(rand() * aGood.length)] as OrbitState;
  return A_ROTATIONS.map((r) => apply(state, r)).find(bFixedHome) as OrbitState;
}

/* ---------- Search ---------- */

const A_FACTORIALS = [1, 1, 2, 6, 24, 120, 720, 5040];
function permIndex(a: readonly number[]): number {
  let n = 0;
  for (let i = 0; i < 8; i++) {
    let nLess = 0;
    for (let j = i + 1; j < 8; j++) if ((a[j] as number) < (a[i] as number)) nLess++;
    n += nLess * (A_FACTORIALS[7 - i] as number);
  }
  return n;
}
function permFromIndex(n: number): number[] {
  const aLeft = [0, 1, 2, 3, 4, 5, 6, 7];
  const aOut: number[] = [];
  for (let i = 7; i >= 0; i--) {
    const f = A_FACTORIALS[i] as number;
    aOut.push(aLeft.splice(Math.floor(n / f), 1)[0] as number);
    n %= f;
  }
  return aOut;
}
const oriIndex = (a: readonly number[]) => a.reduce((n, v) => n * 3 + v, 0);
const oriFromIndex = (n: number) => Array.from({ length: 8 }, (_, i) => Math.floor(n / 3 ** (7 - i)) % 3);

/** The 9 moves (R, R2, R', U, ...) as transforms. */
const A_MOVES: readonly { sName: string; nFace: number; t: Transform }[] = A_FACES.flatMap((sFace, nFace) => {
  const aOut: { sName: string; nFace: number; t: Transform }[] = [];
  let s = SOLVED;
  for (let k = 1; k <= 3; k++) {
    s = apply(s, M_TABLES[sFace]);
    aOut.push({ sName: sFace + ["", "2", "'"][k - 1], nFace, t: asTransform(s) });
  }
  return aOut;
});

interface Tables {
  aPermMove: Uint16Array;
  aOriMove: Uint16Array;
  aPermDist: Uint8Array;
  aOriDist: Uint8Array;
}
let tables: Tables | null = null;

/** Move tables and distance tables of the permutation and the orientation (breadth-first from solved). */
function getTables(): Tables {
  if (tables) return tables;
  const nMoves = A_MOVES.length;
  const aPermMove = new Uint16Array(40320 * nMoves);
  const aOriMove = new Uint16Array(6561 * nMoves);
  for (let n = 0; n < 40320; n++) {
    const pieces = permFromIndex(n);
    A_MOVES.forEach((m, i) => (aPermMove[n * nMoves + i] = permIndex(m.t.perm.map((p) => pieces[p] as number))));
  }
  for (let n = 0; n < 6561; n++) {
    const a = oriFromIndex(n);
    A_MOVES.forEach((m, i) => (aOriMove[n * nMoves + i] = oriIndex(m.t.perm.map((p, j) => ((a[p] as number) + (m.t.delta[j] as number)) % 3))));
  }
  const bfs = (nSize: number, aMove: Uint16Array) => {
    const aDist = new Uint8Array(nSize).fill(255);
    aDist[0] = 0;
    let aFront = [0];
    for (let nDist = 1; aFront.length; nDist++) {
      const aNext: number[] = [];
      for (const n of aFront)
        for (let i = 0; i < nMoves; i++) {
          const nTo = aMove[n * nMoves + i] as number;
          if (aDist[nTo] !== 255) continue;
          aDist[nTo] = nDist;
          aNext.push(nTo);
        }
      aFront = aNext;
    }
    return aDist;
  };
  tables = { aPermMove, aOriMove, aPermDist: bfs(40320, aPermMove), aOriDist: bfs(6561, aOriMove) };
  return tables;
}

/**
 * Solution in move indices into A_MOVES: the shortest, or with nLength exactly that many moves (never the
 * same face twice in a row; null when no such sequence exists). The move order is shuffled so equal states vary.
 */
function solve(state: OrbitState, rand: () => number, nLength?: number): number[] | null {
  const { aPermMove, aOriMove, aPermDist, aOriDist } = getTables();
  const nMoves = A_MOVES.length;
  const aOrder = A_MOVES.map((_, i) => i).sort(() => rand() - 0.5);
  const aPath: number[] = [];
  const bExact = nLength !== undefined;
  const search = (nPerm: number, nOri: number, nLeft: number, nLastFace: number): boolean => {
    const nH = Math.max(aPermDist[nPerm] as number, aOriDist[nOri] as number);
    if (nLeft === 0 || (nH === 0 && !bExact)) return nH === 0;
    if (nH > nLeft) return false;
    for (const i of aOrder) {
      if ((A_MOVES[i] as (typeof A_MOVES)[number]).nFace === nLastFace) continue;
      aPath.push(i);
      if (search(aPermMove[nPerm * nMoves + i] as number, aOriMove[nOri * nMoves + i] as number, nLeft - 1, (A_MOVES[i] as (typeof A_MOVES)[number]).nFace)) return true;
      aPath.pop();
    }
    return false;
  };
  const nPerm = permIndex(state.pieces);
  const nOri = oriIndex(state.orientation);
  if (nLength !== undefined) return search(nPerm, nOri, nLength, -1) ? aPath : null;
  for (let nDepth = 0; ; nDepth++) if (search(nPerm, nOri, nDepth, -1)) return aPath;
}

/**
 * A scramble in R, U, F that produces the state (or the same case: see withFixedCorner). The inverse of
 * an optimal solution, so "R U' F2" style, at most 11 moves.
 */
export function scramble2x2(state: OrbitState, rand: () => number = Math.random): string {
  return movesText(solve(withFixedCorner(state, rand), rand) ?? []);
}

/** WCA 2x2 scramble length (TNoodle's scrambles are 11 moves; user report 2026-12-20: optimal ones were often far shorter). */
const N_WCA_2X2_LENGTH = 11;

/**
 * A scramble of exactly nLength moves (default 11) in R, U, F that produces the state: not the shortest, so
 * a random state never gives a 4-move scramble. Falls back to the shortest when no such sequence exists.
 */
export function longScramble2x2(state: OrbitState, rand: () => number = Math.random, nLength = N_WCA_2X2_LENGTH): string {
  const fixed = withFixedCorner(state, rand);
  for (let n = nLength; n > 0; n--) {
    const aSolution = solve(fixed, rand, n);
    if (aSolution) return movesText(aSolution);
  }
  return movesText(solve(fixed, rand) ?? []);
}

/** The scramble is the inverse of a solution. */
function movesText(aSolution: number[]): string {
  return aSolution
    .reverse()
    .map((i) => {
      const sName = (A_MOVES[i] as (typeof A_MOVES)[number]).sName;
      return sName.endsWith("'") ? sName.slice(0, -1) : sName.endsWith("2") ? sName : `${sName}'`;
    })
    .join(" ");
}
