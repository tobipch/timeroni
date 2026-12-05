import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { M_MOVE_TABLES, type CubeState } from "@/lib/scramble/subsets";

/*
 * Offline 3x3x3 search for the Alg Trainer (own code): IDA* over face turns with pruning tables on all
 * corners and on two groups of six edges. Goals are "solved up to a U turn" (the post-AUF is free), and
 * a goal can ignore edges (CMLL: only the six edges of the Roux blocks must be solved). Every optimal
 * solution is collected; the caller picks the nicest.
 */

export const A_FACES = ["U", "R", "F", "D", "L", "B"] as const;
/** Move m = face * 3 + (turns - 1). */
export const N_MOVES = 18;
const N_CP = 40320;
const N_CO = 2187;
const N_E6 = 665280 * 64;

function moveTable(m: number) {
  const face = M_MOVE_TABLES[A_FACES[Math.floor(m / 3)] as string] as (typeof M_MOVE_TABLES)[string];
  return face;
}

/** Corner permutation rank (Lehmer code) and orientation (base 3, first 7). */
function rankPerm(a: readonly number[]): number {
  let r = 0;
  for (let i = 0; i < a.length; i++) {
    let c = 0;
    for (let j = i + 1; j < a.length; j++) if ((a[j] as number) < (a[i] as number)) c++;
    r = r * (a.length - i) + c;
  }
  return r;
}
function unrankPerm(r: number, n: number): number[] {
  const aDigits: number[] = [];
  for (let i = n - 1; i >= 0; i--) {
    aDigits.unshift(r % (n - i));
    r = Math.floor(r / (n - i));
  }
  const aLeft = Array.from({ length: n }, (_, i) => i);
  return aDigits.map((d) => aLeft.splice(d, 1)[0] as number);
}
function rankCo(a: readonly number[]): number {
  let r = 0;
  for (let i = 6; i >= 0; i--) r = r * 3 + (a[i] as number);
  return r;
}
function unrankCo(r: number): number[] {
  const a: number[] = [];
  let nSum = 0;
  for (let i = 0; i < 7; i++) {
    a.push(r % 3);
    nSum += r % 3;
    r = Math.floor(r / 3);
  }
  a.push((3 - (nSum % 3)) % 3);
  return a;
}

/** Applies move m to a corner / edge orbit (cubing.js: new[i] = old[perm[i]], orientation + delta[i]). */
function applyOrbit(pieces: readonly number[], ori: readonly number[], table: [number[], number[]], nMod: number): [number[], number[]] {
  const [aPerm, aDelta] = table;
  return [aPerm.map((n) => pieces[n] as number), aPerm.map((n, i) => ((ori[n] as number) + (aDelta[i] as number)) % nMod)];
}

const cpMove = new Int32Array(N_CP * N_MOVES);
const coMove = new Int32Array(N_CO * N_MOVES);
/** Edge (slot * 2 + flip) -> after move m. */
const edgeMove = new Int32Array(24 * N_MOVES);

function buildMoveTables() {
  const aIdentity8 = [0, 1, 2, 3, 4, 5, 6, 7];
  for (let m = 0; m < N_MOVES; m++) {
    const table = moveTable(m);
    const nTurns = (m % 3) + 1;
    for (let cp = 0; cp < N_CP; cp++) {
      let p = unrankPerm(cp, 8);
      for (let t = 0; t < nTurns; t++) p = applyOrbit(p, aIdentity8, table.C, 3)[0];
      cpMove[cp * N_MOVES + m] = rankPerm(p);
    }
    for (let co = 0; co < N_CO; co++) {
      let o = unrankCo(co);
      for (let t = 0; t < nTurns; t++) o = applyOrbit(aIdentity8, o, table.C, 3)[1];
      coMove[co * N_MOVES + m] = rankCo(o);
    }
    for (let s = 0; s < 12; s++) {
      for (let f = 0; f < 2; f++) {
        let nSlot = s;
        let nFlip = f;
        for (let t = 0; t < nTurns; t++) {
          // The piece at nSlot moves to the slot i with perm[i] = nSlot.
          const i = table.E[0].indexOf(nSlot);
          nFlip = (nFlip + (table.E[1][i] as number)) % 2;
          nSlot = i;
        }
        edgeMove[(s * 2 + f) * N_MOVES + m] = nSlot * 2 + nFlip;
      }
    }
  }
}
buildMoveTables();

/** Rank of six tracked edges: slots as a partial permutation of 12 (665280) times the six flips. */
function rankE6(a: Int32Array | readonly number[], nOff = 0): number {
  let nUsed = 0;
  let r = 0;
  let nFlips = 0;
  for (let i = 0; i < 6; i++) {
    const v = a[nOff + i] as number;
    const s = v >> 1;
    let c = 0;
    for (let j = 0; j < s; j++) if (!(nUsed & (1 << j))) c++;
    nUsed |= 1 << s;
    r = r * (12 - i) + c;
    nFlips = nFlips * 2 + (v & 1);
  }
  return r * 64 + nFlips;
}
function unrankE6(r: number, out: Int32Array) {
  let nFlips = r % 64;
  r = Math.floor(r / 64);
  const aDigits = [0, 0, 0, 0, 0, 0];
  for (let i = 5; i >= 0; i--) {
    aDigits[i] = r % (12 - i);
    r = Math.floor(r / (12 - i));
  }
  let nUsed = 0;
  for (let i = 0; i < 6; i++) {
    let c = aDigits[i] as number;
    let s = 0;
    for (; ; s++) {
      if (nUsed & (1 << s)) continue;
      if (c === 0) break;
      c--;
    }
    nUsed |= 1 << s;
    out[i] = s * 2;
  }
  for (let i = 5; i >= 0; i--) {
    out[i] = (out[i] as number) | (nFlips & 1);
    nFlips >>= 1;
  }
}

/** Where each tracked edge piece is (slot * 2 + flip). */
function trackEdges(state: CubeState, aTracked: readonly number[]): number[] {
  return aTracked.map((nPiece) => {
    const nSlot = state.EDGES.pieces.indexOf(nPiece);
    return nSlot * 2 + (state.EDGES.orientation[nSlot] as number);
  });
}
const cornerCoord = (state: CubeState) => rankPerm(state.CORNERS.pieces) * N_CO + rankCo(state.CORNERS.orientation);

const S_CACHE = process.env.ALG_TABLES ?? "/tmp/alg-tables";

/** Breadth-first distances from the seeds (layer by layer over the whole table). */
function bfs(nSize: number, aSeeds: readonly number[], expand: (n: number, visit: (next: number) => void) => void, sName: string): Uint8Array {
  const sFile = `${S_CACHE}/${sName}.bin`;
  if (existsSync(sFile)) return new Uint8Array(readFileSync(sFile).buffer);
  const dist = new Uint8Array(nSize).fill(255);
  for (const n of aSeeds) dist[n] = 0;
  let nDepth = 0;
  let nFound = aSeeds.length;
  while (nFound > 0) {
    nFound = 0;
    for (let n = 0; n < nSize; n++) {
      if (dist[n] !== nDepth) continue;
      expand(n, (next) => {
        if (dist[next] === 255) {
          dist[next] = nDepth + 1;
          nFound++;
        }
      });
    }
    nDepth++;
    console.error(`${sName}: depth ${nDepth} ${nFound}`);
  }
  mkdirSync(S_CACHE, { recursive: true });
  writeFileSync(sFile, dist);
  return dist;
}

function cornerTable(aSeeds: readonly CubeState[]): Uint8Array {
  return bfs(
    N_CP * N_CO,
    [...new Set(aSeeds.map(cornerCoord))],
    (n, visit) => {
      const cp = Math.floor(n / N_CO);
      const co = n % N_CO;
      for (let m = 0; m < N_MOVES; m++) visit((cpMove[cp * N_MOVES + m] as number) * N_CO + (coMove[co * N_MOVES + m] as number));
    },
    "corners-u",
  );
}

function edgeTable(aTracked: readonly number[], aSeeds: readonly CubeState[], sName: string): Uint8Array {
  const buf = new Int32Array(6);
  const next = new Int32Array(6);
  return bfs(
    N_E6,
    [...new Set(aSeeds.map((s) => rankE6(trackEdges(s, aTracked))))],
    (n, visit) => {
      unrankE6(n, buf);
      for (let m = 0; m < N_MOVES; m++) {
        for (let i = 0; i < 6; i++) next[i] = edgeMove[(buf[i] as number) * N_MOVES + m] as number;
        visit(rankE6(next));
      }
    },
    sName,
  );
}

export interface Goal {
  /** Edge groups of six that must be solved (pruned with a table each). */
  aEdgeGroups: readonly (readonly number[])[];
  /** Goal states: corners and the tracked edges of these (the solved cube turned by U). */
  aTargets: readonly CubeState[];
  sName: string;
  /** Cache names per edge group (groups with the same seeds share a table). */
  aTableNames?: readonly string[];
}

export interface Searcher {
  /** Every optimal solution (moves as numbers), at most nCap. */
  solve(state: CubeState, nCap?: number, nMaxDepth?: number, aFaces?: readonly number[]): number[][];
}

/** No face twice in a row; of two opposite faces (U-D, R-L, F-B) the first comes first. */
const bSkip = (nLastFace: number, nFace: number) => nFace === nLastFace || (nLastFace >= 0 && nFace === nLastFace - 3);

export function makeSearcher(goal: Goal): Searcher {
  const corners = cornerTable(goal.aTargets);
  const aTables = goal.aEdgeGroups.map((aTracked, i) => edgeTable(aTracked, goal.aTargets, goal.aTableNames?.[i] ?? `${goal.sName}-e${i}`));
  const nGroups = goal.aEdgeGroups.length;
  // For each target: corner coordinate and each group's edge coordinate (a goal needs one target for all).
  const aTargetKeys = new Set(goal.aTargets.map((t) => [cornerCoord(t), ...goal.aEdgeGroups.map((g) => rankE6(trackEdges(t, g)))].join(",")));

  return {
    solve(state, nCap = 4000, nMaxDepth = 20, aFaces = [0, 1, 2, 3, 4, 5]) {
      const aAllowed = aFaces.flatMap((f) => [f * 3, f * 3 + 1, f * 3 + 2]);
      const aSolutions: number[][] = [];
      const aPath: number[] = [];
      const aEdges = goal.aEdgeGroups.map((g) => Int32Array.from(trackEdges(state, g)));
      // Per depth: edge buffers so moves can be undone without copying.
      const aStack = Array.from({ length: nMaxDepth + 1 }, () => goal.aEdgeGroups.map(() => new Int32Array(6)));
      const heuristic = (cc: number, aE: Int32Array[]) => {
        let h = corners[cc] as number;
        for (let g = 0; g < nGroups; g++) {
          const d = (aTables[g] as Uint8Array)[rankE6(aE[g] as Int32Array)] as number;
          if (d > h) h = d;
        }
        return h;
      };
      const search = (cp: number, co: number, aE: Int32Array[], nDepth: number, nBound: number, nLastFace: number): void => {
        const cc = cp * N_CO + co;
        const h = heuristic(cc, aE);
        if (nDepth + h > nBound) return;
        if (h === 0) {
          const sKey = [cc, ...aE.map((e) => rankE6(e))].join(",");
          if (aTargetKeys.has(sKey)) {
            if (nDepth === nBound) aSolutions.push(aPath.slice());
            return;
          }
        }
        if (nDepth === nBound || aSolutions.length >= nCap) return;
        const aNext = aStack[nDepth + 1] as Int32Array[];
        for (const m of aAllowed) {
          const nFace = Math.floor(m / 3);
          if (bSkip(nLastFace, nFace)) continue;
          for (let g = 0; g < nGroups; g++) {
            const src = aE[g] as Int32Array;
            const dst = aNext[g] as Int32Array;
            for (let i = 0; i < 6; i++) dst[i] = edgeMove[(src[i] as number) * N_MOVES + m] as number;
          }
          aPath.push(m);
          search(cpMove[cp * N_MOVES + m] as number, coMove[co * N_MOVES + m] as number, aNext, nDepth + 1, nBound, nFace);
          aPath.pop();
        }
      };
      const cp0 = rankPerm(state.CORNERS.pieces);
      const co0 = rankCo(state.CORNERS.orientation);
      for (let nBound = heuristic(cp0 * N_CO + co0, aEdges); nBound <= nMaxDepth; nBound++) {
        search(cp0, co0, aEdges, 0, nBound, -1);
        if (aSolutions.length > 0) return aSolutions;
      }
      return aSolutions;
    },
  };
}

export const moveName = (m: number) => `${A_FACES[Math.floor(m / 3)]}${["", "2", "'"][m % 3]}`;

/** 2x2x2 (corners only, DBL fixed): distances over <U, R, F> to the top-turned solved states. */
const A_URF = [0, 1, 2, 3, 4, 5, 6, 7, 8];
export function make2x2Solver(aTargets: readonly CubeState[]) {
  const dist = bfs(
    N_CP * N_CO,
    aTargets.map(cornerCoord),
    (n, visit) => {
      const cp = Math.floor(n / N_CO);
      const co = n % N_CO;
      for (const m of A_URF) visit((cpMove[cp * N_MOVES + m] as number) * N_CO + (coMove[co * N_MOVES + m] as number));
    },
    "corners-222",
  );
  return {
    /** Every optimal solution of a corner state (DBL home). */
    solve(state: CubeState): number[][] {
      const aOut: number[][] = [];
      const walk = (cc: number, aPath: number[], nLastFace: number) => {
        const d = dist[cc] as number;
        if (d === 0) {
          aOut.push(aPath.slice());
          return;
        }
        const cp = Math.floor(cc / N_CO);
        const co = cc % N_CO;
        for (const m of A_URF) {
          const nFace = Math.floor(m / 3);
          if (nFace === nLastFace) continue;
          const next = (cpMove[cp * N_MOVES + m] as number) * N_CO + (coMove[co * N_MOVES + m] as number);
          if (dist[next] !== d - 1) continue;
          aPath.push(m);
          walk(next, aPath, nFace);
          aPath.pop();
        }
      };
      const cc0 = cornerCoord(state);
      if (dist[cc0] === 255) throw new Error("2x2 state not reachable with DBL fixed");
      walk(cc0, [], -1);
      return aOut;
    },
  };
}
