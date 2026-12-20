/**
 * Step scrambles that need a search (run in the solver worker, scripts/solver-worker-entry.ts): Skewb
 * layer / face and 4x4x4 first two centers. Own code.
 *
 * Both start from a state with the step solved and the rest scrambled, then take random turns that each
 * make the step exactly one turn longer (checked by an exact iterative-deepening search), X times.
 * Skewb: the Skewb is solved by cubing.js afterwards, so the scramble is a fresh random-state one.
 * 4x4x4: there is no random-state solver for it; the scramble is 40 random turns that keep the two
 * centers, then the X turns (the last X turns of the scramble set up the step).
 */
import { A_SKEWB_SLOTS, applySkewbAlg, solvedSkewb, type SkewbState } from "./skewb";

import { parseScrambleKey } from "./scrambleTypes";
import type { StepColours } from "./stepSpec";

const N_TRIES = 200;
type Rand = () => number;
const randInt = (n: number, rand: Rand) => Math.floor(rand() * n);

/* ---------- Skewb ---------- */

const A_SKEWB_MOVES = ["R", "R'", "U", "U'", "L", "L'", "B", "B'"];
/** perm[i]: the slot the sticker in slot i moves to (from lib/scramble/skewb.ts's move). */
const A_SKEWB_PERMS: readonly number[][] = A_SKEWB_MOVES.map((sMove) => {
  const moved = applySkewbAlg(solvedSkewb(), [sMove]);
  const perm = new Array<number>(moved.length);
  moved.forEach((nSticker, nSlot) => (perm[nSticker] = nSlot));
  return perm;
});
const colourOf = (nSticker: number) => Math.floor(nSticker / 5);
/** Face index of white (U) in the sticker model (normals +x, -x, +y, -y, +z, -z). */
export const N_SKEWB_WHITE = 2;

/** Per face: the slots of its center and corners, and the side-sticker pairs that must match for a layer. */
const A_SKEWB_FACES = [0, 1, 2, 3, 4, 5].map((f) => {
  const aSlots = [0, 1, 2, 3, 4].map((j) => f * 5 + j);
  const aPairs: [number, number][] = [];
  const normal = A_SKEWB_SLOTS[f * 5]?.normal as readonly number[];
  for (let q = 0; q < 6; q++) {
    const side = A_SKEWB_SLOTS[q * 5]?.normal as readonly number[];
    if (side.some((n, i) => n !== 0 && normal[i] !== 0)) continue;
    // The two layer corners on side face q: their stickers on q.
    const aOnSide = [1, 2, 3, 4]
      .map((j) => q * 5 + j)
      .filter((nSlot) => {
        const pos = A_SKEWB_SLOTS[nSlot]?.pos as readonly number[];
        return pos.every((n, i) => normal[i] === 0 || n === normal[i]);
      });
    aPairs.push([aOnSide[0] as number, aOnSide[1] as number]);
  }
  return { aSlots, aPairs };
});

type SkewbStep = "layer" | "face";

function skewbDone(state: SkewbState, aColours: readonly number[], step: SkewbStep): boolean {
  for (const face of A_SKEWB_FACES) {
    const nColour = colourOf(state[face.aSlots[0] as number] as number);
    if (!aColours.includes(nColour)) continue;
    if (!face.aSlots.every((s) => colourOf(state[s] as number) === nColour)) continue;
    if (step === "face" || face.aPairs.every(([a, b]) => colourOf(state[a] as number) === colourOf(state[b] as number))) return true;
  }
  return false;
}

function applyPerm(state: SkewbState, perm: readonly number[]): number[] {
  const out = new Array<number>(state.length);
  for (let i = 0; i < state.length; i++) out[perm[i] as number] = state[i] as number;
  return out;
}

/** Shortest solution (move indices) of the step within nMax turns, or null. */
function skewbSearch(start: SkewbState, aColours: readonly number[], step: SkewbStep, nMax: number): number[] | null {
  const aPath: number[] = [];
  const dfs = (state: SkewbState, nLeft: number, nLastAxis: number): boolean => {
    if (skewbDone(state, aColours, step)) return true;
    if (nLeft === 0) return false;
    for (let m = 0; m < 8; m++) {
      if (m >> 1 === nLastAxis) continue;
      aPath.push(m);
      if (dfs(applyPerm(state, A_SKEWB_PERMS[m] as number[]), nLeft - 1, m >> 1)) return true;
      aPath.pop();
    }
    return false;
  };
  for (let nDepth = 0; nDepth <= nMax; nDepth++) if (dfs(start, nDepth, -1)) return aPath.slice();
  return null;
}

export function skewbDistance(state: SkewbState, aColours: readonly number[], step: SkewbStep, nMax = 12): number | null {
  return skewbSearch(state, aColours, step, nMax)?.length ?? null;
}

/**
 * Moves (WCA notation) reaching a random state whose step needs exactly nMoves; cubing.js turns it into a
 * random-state scramble.
 */
export function skewbStepAlg(aColours: readonly number[], step: SkewbStep, nMoves: number, rand: Rand = Math.random): string {
  for (let nTry = 0; nTry < N_TRIES; nTry++) {
    const aWalk: number[] = [];
    while (aWalk.length < 30) {
      const m = randInt(8, rand);
      if (aWalk.length > 0 && m >> 1 === (aWalk.at(-1) as number) >> 1) continue;
      aWalk.push(m);
    }
    let state = aWalk.reduce<SkewbState>((s, m) => applyPerm(s, A_SKEWB_PERMS[m] as number[]), solvedSkewb());
    const aFix = skewbSearch(state, aColours, step, 9);
    if (!aFix) continue;
    state = aFix.reduce<SkewbState>((s, m) => applyPerm(s, A_SKEWB_PERMS[m] as number[]), state);
    const aAll = [...aWalk, ...aFix];
    if (growStep(nMoves, rand, (m) => applyPerm(state, A_SKEWB_PERMS[m] as number[]), (next, k) => skewbSearch(next, aColours, step, k) === null, 8, (m, next) => {
      aAll.push(m);
      state = next;
    }, (m) => m >> 1, (aAll.at(-1) ?? -2) >> 1)) {
      return aAll.map((m) => A_SKEWB_MOVES[m]).join(" ");
    }
  }
  throw new Error(`No Skewb ${step} in ${nMoves} moves found`);
}

/**
 * Takes nMoves random turns from a state where the step is solved, each one leaving the step exactly one
 * turn longer than before (bLonger(next, k): no solution within k turns). False when it got stuck.
 */
function growStep<S>(
  nMoves: number,
  rand: Rand,
  apply: (m: number) => S,
  bLonger: (next: S, k: number) => boolean,
  nMoveCount: number,
  take: (m: number, next: S) => void,
  axisOf: (m: number) => number,
  nFirstAxis: number,
): boolean {
  let nLastAxis = nFirstAxis;
  for (let k = 0; k < nMoves; k++) {
    const aOrder = Array.from({ length: nMoveCount }, (_, i) => i).sort(() => rand() - 0.5);
    let bFound = false;
    for (const m of aOrder) {
      if (axisOf(m) === nLastAxis) continue;
      const next = apply(m);
      if (!bLonger(next, k)) continue;
      take(m, next);
      nLastAxis = axisOf(m);
      bFound = true;
      break;
    }
    if (!bFound) return false;
  }
  return true;
}

/* ---------- 4x4x4 centers ---------- */

/** Faces U D F B R L; colours are the home faces (white, yellow, green, blue, red, orange). */
const A_NORMALS = [
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
  [1, 0, 0],
  [-1, 0, 0],
] as const;
const A_FACE_NAMES = ["U", "D", "F", "B", "R", "L"];
const opposite = (f: number) => f ^ 1;

/** The 24 center stickers (doubled coordinates: layers at -3, -1, 1, 3): position and face. */
const A_CENTERS = A_NORMALS.flatMap((n, f) => {
  const nAxis = n.findIndex((v) => v !== 0);
  const [i, j] = [0, 1, 2].filter((a) => a !== nAxis) as [number, number];
  return [-1, 1].flatMap((a) =>
    [-1, 1].map((b) => {
      const pos = [0, 0, 0];
      pos[nAxis] = (n[nAxis] as number) * 3;
      pos[i] = a;
      pos[j] = b;
      return { pos, f };
    }),
  );
});
const centerKey = (pos: readonly number[], f: number) => `${pos.join()}|${f}`;
const M_CENTER = new Map(A_CENTERS.map((c, i) => [centerKey(c.pos, c.f), i]));

const dot = (a: readonly number[], b: readonly number[]) => (a[0] as number) * (b[0] as number) + (a[1] as number) * (b[1] as number) + (a[2] as number) * (b[2] as number);
/** A quarter turn clockwise seen from outside along the unit axis a: v' = (a.v) a - a x v. */
function quarter(v: readonly number[], a: readonly number[]): number[] {
  const n = dot(a, v);
  const c = [(a[1] as number) * (v[2] as number) - (a[2] as number) * (v[1] as number), (a[2] as number) * (v[0] as number) - (a[0] as number) * (v[2] as number), (a[0] as number) * (v[1] as number) - (a[1] as number) * (v[0] as number)];
  return [0, 1, 2].map((i) => n * (a[i] as number) - (c[i] as number));
}

/** Moves: per face, outer and wide, 1 / 2 / 3 quarter turns; perm[i] = the slot the sticker in slot i moves to. */
const A_CUBE_MOVES = A_NORMALS.flatMap((a, f) =>
  [false, true].flatMap((bWide) =>
    [1, 2, 3].map((k) => {
      const perm = A_CENTERS.map((c, i) => {
        // The cubie's depth along the axis: 3 = the outer layer, 1 = the inner one (wide turns).
        const nDepth = dot(c.pos, a);
        if (!(nDepth === 3 || (bWide && nDepth === 1))) return i;
        let pos: number[] = [...c.pos];
        let normal: number[] = [...(A_NORMALS[c.f] as readonly number[])];
        for (let r = 0; r < k; r++) {
          pos = quarter(pos, a);
          normal = quarter(normal, a);
        }
        const nFace = A_NORMALS.findIndex((m) => m[0] === normal[0] && m[1] === normal[1] && m[2] === normal[2]);
        return M_CENTER.get(centerKey(pos, nFace)) as number;
      });
      // Key: axis * 4 + side * 2 + wide (turns of one face and kind share it).
      return { sName: `${A_FACE_NAMES[f]}${bWide ? "w" : ""}${["", "2", "'"][k - 1]}`, f, nKey: f * 2 + (bWide ? 1 : 0), perm };
    }),
  ),
);

/** Index of a 4-subset of 24 slots (combinatorial number system). */
const A_BINOM = Array.from({ length: 25 }, (_, n) => Array.from({ length: 5 }, (_, k) => binom(n, k)));
function binom(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}
function subsetIndex(aSlots: readonly number[]): number {
  const a = [...aSlots].sort((x, y) => x - y);
  return a.reduce((n, s, i) => n + ((A_BINOM[s] as number[])[i + 1] as number), 0);
}
const N_SUBSETS = binom(24, 4);

let aFaceTables: Uint8Array[] | null = null;
/** Per face: moves to bring four same-coloured centers onto it, by the subset of their slots. */
function faceTables(): Uint8Array[] {
  if (aFaceTables) return aFaceTables;
  const aAll: number[][] = [];
  const mIndex = new Map<number, number[]>();
  for (let a = 0; a < 24; a++) for (let b = a + 1; b < 24; b++) for (let c = b + 1; c < 24; c++) for (let d = c + 1; d < 24; d++) aAll.push([a, b, c, d]);
  for (const s of aAll) mIndex.set(subsetIndex(s), s);
  aFaceTables = A_NORMALS.map((_, f) => {
    const dist = new Uint8Array(N_SUBSETS).fill(255);
    const aStart = [0, 1, 2, 3].map((j) => f * 4 + j);
    const nStart = subsetIndex(aStart);
    dist[nStart] = 0;
    const aQueue = [nStart];
    for (let nHead = 0; nHead < aQueue.length; nHead++) {
      const n = aQueue[nHead] as number;
      const aSlots = mIndex.get(n) as number[];
      for (const move of A_CUBE_MOVES) {
        const nNext = subsetIndex(aSlots.map((s) => move.perm[s] as number));
        if (dist[nNext] !== 255) continue;
        dist[nNext] = (dist[n] as number) + 1;
        aQueue.push(nNext);
      }
    }
    return dist;
  });
  return aFaceTables;
}

/** Centers: the colour (home face) in each of the 24 slots. */
type Centers = number[];
const solvedCenters = (): Centers => A_CENTERS.map((c) => c.f);
const applyCenters = (state: Centers, perm: readonly number[]): Centers => {
  const out = new Array<number>(24);
  for (let i = 0; i < 24; i++) out[perm[i] as number] = state[i] as number;
  return out;
};

/** Lower bound (exact for one colour) of the first two centers over the allowed colour pairs. */
function centersBound(state: Centers, aPairs: readonly number[]): number {
  const tables = faceTables();
  let nBest = 255;
  for (const nA of aPairs) {
    const aA: number[] = [];
    const aB: number[] = [];
    state.forEach((c, i) => {
      if (c === nA) aA.push(i);
      else if (c === opposite(nA)) aB.push(i);
    });
    const nIa = subsetIndex(aA);
    const nIb = subsetIndex(aB);
    for (let f = 0; f < 6; f++) {
      const n = Math.max((tables[f] as Uint8Array)[nIa] as number, (tables[opposite(f)] as Uint8Array)[nIb] as number);
      if (n < nBest) nBest = n;
    }
  }
  return nBest;
}

/** Whether the first two centers can be solved within nMax turns (iterative deepening with the bound). */
function centersWithin(state: Centers, aPairs: readonly number[], nMax: number): boolean {
  const dfs = (s: Centers, nLeft: number, nLastKey: number): boolean => {
    const nH = centersBound(s, aPairs);
    if (nH === 0) return true;
    if (nH > nLeft) return false;
    for (let m = 0; m < A_CUBE_MOVES.length; m++) {
      const move = A_CUBE_MOVES[m] as (typeof A_CUBE_MOVES)[number];
      // All turns about one axis commute: within a run on one axis only in increasing order, none twice.
      if (nLastKey >= 0 && move.nKey >> 2 === nLastKey >> 2 && move.nKey <= nLastKey) continue;
      if (dfs(applyCenters(s, move.perm), nLeft - 1, move.nKey)) return true;
    }
    return false;
  };
  for (let nDepth = 0; nDepth <= nMax; nDepth++) if (dfs(state, nDepth, -1)) return true;
  return false;
}

export function centersDistance(aMoves: readonly string[], aPairs: readonly number[], nMax = 10): number | null {
  const state = aMoves.reduce((s, sMove) => {
    const move = A_CUBE_MOVES.find((m) => m.sName === sMove);
    if (!move) throw new Error(`Unknown 4x4 move ${sMove}`);
    return applyCenters(s, move.perm);
  }, solvedCenters());
  for (let n = 0; n <= nMax; n++) if (centersWithin(state, aPairs, n)) return n;
  return null;
}

/** Colour pairs by their first colour: white / yellow 0, green / blue 2, red / orange 4. */
export const A_CENTER_PAIRS = [0, 2, 4];

/**
 * A 4x4x4 scramble whose first two centers (over the allowed pairs) need exactly nMoves: 40 random turns
 * that keep one allowed pair on its faces (outer turns and wide turns about that pair's axis), then the
 * nMoves turns that each make the centers one turn longer.
 */
export function centersStepScramble(aPairs: readonly number[], nMoves: number, rand: Rand = Math.random): string {
  for (let nTry = 0; nTry < N_TRIES; nTry++) {
    const nPair = aPairs[randInt(aPairs.length, rand)] as number;
    const aKeep = A_CUBE_MOVES.flatMap((m, i) => (!m.sName.includes("w") || m.f === nPair || m.f === opposite(nPair) ? [i] : []));
    const aMoves: number[] = [];
    let nLastFace = -1;
    while (aMoves.length < 40) {
      const m = aKeep[randInt(aKeep.length, rand)] as number;
      const nFace = (A_CUBE_MOVES[m] as (typeof A_CUBE_MOVES)[number]).f;
      if (nFace === nLastFace || (nLastFace >= 0 && nFace === opposite(nLastFace) && nFace < nLastFace)) continue;
      aMoves.push(m);
      nLastFace = nFace;
    }
    let state = aMoves.reduce((s, m) => applyCenters(s, (A_CUBE_MOVES[m] as (typeof A_CUBE_MOVES)[number]).perm), solvedCenters());
    const bGrown = growStep(
      nMoves,
      rand,
      (m) => applyCenters(state, (A_CUBE_MOVES[m] as (typeof A_CUBE_MOVES)[number]).perm),
      (next, k) => !centersWithin(next, aPairs, k),
      A_CUBE_MOVES.length,
      (m, next) => {
        aMoves.push(m);
        state = next;
      },
      (m) => (A_CUBE_MOVES[m] as (typeof A_CUBE_MOVES)[number]).f,
      nLastFace,
    );
    if (bGrown) return aMoves.map((m) => (A_CUBE_MOVES[m] as (typeof A_CUBE_MOVES)[number]).sName).join(" ");
  }
  throw new Error(`No 4x4x4 centers in ${nMoves} moves found`);
}

/* ---------- worker entry ---------- */

/** Skewb colours by choice: white only, white or yellow, any. */
const M_SKEWB_COLOURS: Record<StepColours, readonly number[]> = { one: [N_SKEWB_WHITE], pair: [N_SKEWB_WHITE, N_SKEWB_WHITE + 1], cn: [0, 1, 2, 3, 4, 5] };
/** 4x4x4 pairs by choice: white / yellow, or any. */
const M_CENTER_PAIRS: Record<StepColours, readonly number[]> = { one: [0], pair: [0], cn: A_CENTER_PAIRS };

/**
 * The worker's part of a step scramble (sKey from scrambleKey): Skewb gives moves for cubing.js to solve
 * into a random-state scramble, 4x4x4 the scramble itself.
 */
export function searchedStepScramble(sKey: string, rand: Rand = Math.random): string {
  const parsed = parseScrambleKey(sKey);
  if (parsed.type?.kind !== "steps") throw new Error(`Not a step scramble: ${sKey}`);
  const { puzzle, spec } = parsed.type;
  const nMoves = spec.aMoves[randInt(spec.aMoves.length, rand)] ?? 1;
  if (puzzle === "skewb") return skewbStepAlg(M_SKEWB_COLOURS[spec.colours], spec.aSteps.includes("face") ? "face" : "layer", nMoves, rand);
  if (puzzle === "444") return centersStepScramble(M_CENTER_PAIRS[spec.colours], nMoves, rand);
  throw new Error(`No searched step scramble for ${puzzle}`);
}
