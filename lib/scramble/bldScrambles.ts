import { z } from "zod";
import type { CubeState, OrbitState } from "./subsets";

/**
 * BLD scrambles (user request, behaviour as csTimer's "BLD helper" tool; own code and own counting):
 * random 3x3x3 states, uniform among all states that meet the conditions, per piece type:
 * - buffer piece and its state: ok (home, not twisted), twisted (home, twisted) or moved (in a cycle);
 * - fixed pieces: solved, or home but twisted;
 * - ranges for twisted / flipped pieces in place (buffer not counted), extra cycles (cycles without the
 *   buffer, i.e. cycle breaks) and targets (letters; twists not counted: a cycle with the buffer has
 *   length - 1 letters, every other cycle length + 1);
 * - corner / edge parity: any, even, odd (both piece types have the same parity in every state).
 *
 * Conditions like these can be met by 1 state in 10^10, so states are not drawn and filtered: every
 * piece type is counted exactly by its cycle structure (which free pieces stay home, how many of them
 * are twisted, the cycle type of the rest) and a structure is drawn with its count as weight.
 * Slots are cubing.js's (see subsets.ts); orientation as there (0 = not twisted).
 */

export const A_CORNER_NAMES = ["UFR", "UBR", "UBL", "UFL", "DFR", "DFL", "DBL", "DBR"] as const;
export const A_EDGE_NAMES = ["UF", "UR", "UB", "UL", "DF", "DR", "DB", "DL", "FR", "FL", "BR", "BL"] as const;

export const A_BUFFER_STATES = ["any", "ok", "twisted", "moved", "notok", "oktwisted", "okmoved"] as const;
export type BufferState = (typeof A_BUFFER_STATES)[number];
const M_BUFFER_ALLOWS: Record<BufferState, readonly ("ok" | "twisted" | "moved")[]> = {
  any: ["ok", "twisted", "moved"],
  ok: ["ok"],
  twisted: ["twisted"],
  moved: ["moved"],
  notok: ["twisted", "moved"],
  oktwisted: ["ok", "twisted"],
  okmoved: ["ok", "moved"],
};

const range = (nMax: number) =>
  z
    .tuple([z.number().int(), z.number().int()])
    .transform(([a, b]) => [Math.max(0, Math.min(a, b)), Math.min(nMax, Math.max(a, b))] as [number, number]);

const pieceSpec = (nPieces: number, nMaxFlips: number, nMaxCycles: number, nMaxCodes: number, nDefaultBuffer: number) =>
  z
    .object({
      nBuffer: z.number().int().min(0).max(nPieces - 1).catch(nDefaultBuffer),
      buffer: z.enum(A_BUFFER_STATES).catch("any"),
      aSolved: z.array(z.number().int().min(0).max(nPieces - 1)).max(nPieces).catch([]),
      aTwisted: z.array(z.number().int().min(0).max(nPieces - 1)).max(nPieces).catch([]),
      aFlips: range(nMaxFlips).catch([0, nMaxFlips]),
      aCycles: range(nMaxCycles).catch([0, nMaxCycles]),
      aCodes: range(nMaxCodes).catch([0, nMaxCodes]),
    })
    .catch({ nBuffer: nDefaultBuffer, buffer: "any", aSolved: [], aTwisted: [], aFlips: [0, nMaxFlips], aCycles: [0, nMaxCycles], aCodes: [0, nMaxCodes] });

/** Limits as csTimer's: corners 7 twists, 3 extra cycles, 10 targets; edges 11, 5, 16. */
export const bldSpecSchema = z
  .object({
    corners: pieceSpec(8, 7, 3, 10, 0),
    edges: pieceSpec(12, 11, 5, 16, 0),
    parity: z.enum(["any", "even", "odd"]).catch("any"),
  })
  .catch({
    corners: { nBuffer: 0, buffer: "any", aSolved: [], aTwisted: [], aFlips: [0, 7], aCycles: [0, 3], aCodes: [0, 10] },
    edges: { nBuffer: 0, buffer: "any", aSolved: [], aTwisted: [], aFlips: [0, 11], aCycles: [0, 5], aCodes: [0, 16] },
    parity: "any",
  });
export type BldSpec = z.infer<typeof bldSpecSchema>;
export type BldPieceSpec = BldSpec["corners"];
export const defaultBldSpec: BldSpec = bldSpecSchema.parse({});

// ---------- counting ----------

const factorial = (n: number) => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};
const choose = (n: number, k: number) => (k < 0 || k > n ? 0 : factorial(n) / (factorial(k) * factorial(n - k)));

/** Partitions of n into parts >= 2 (cycle types of the moved pieces). */
function partitions(n: number, nMin = 2): number[][] {
  if (n === 0) return [[]];
  const aOut: number[][] = [];
  for (let nPart = nMin; nPart <= n; nPart++) for (const rest of partitions(n - nPart, nPart)) aOut.push([nPart, ...rest]);
  return aOut;
}

/** Permutations of a labelled set with exactly this cycle type: n! / (prod parts * prod multiplicities!). */
function cycleTypeCount(aParts: readonly number[]): number {
  const n = aParts.reduce((a, b) => a + b, 0);
  let nDenominator = 1;
  const mCounts = new Map<number, number>();
  for (const nPart of aParts) {
    nDenominator *= nPart;
    mCounts.set(nPart, (mCounts.get(nPart) ?? 0) + 1);
  }
  for (const nMult of mCounts.values()) nDenominator *= factorial(nMult);
  return factorial(n) / nDenominator;
}

/** Sequences of n values in 1..base-1 whose sum is 0 mod base. */
function nonzeroZeroSum(n: number, nBase: number): number {
  let a = new Array<number>(nBase).fill(0);
  a[0] = 1;
  for (let i = 0; i < n; i++) {
    const next = new Array<number>(nBase).fill(0);
    for (let s = 0; s < nBase; s++) for (let v = 1; v < nBase; v++) next[(s + v) % nBase] = (next[(s + v) % nBase] as number) + (a[s] as number);
    a = next;
  }
  return a[0] as number;
}

interface Structure {
  bufferState: "ok" | "twisted" | "moved";
  /** Free pieces that stay home, and how many of them are twisted. */
  nHome: number;
  nHomeTwisted: number;
  aParts: number[];
  nParity: number;
  nCount: number;
}

interface PieceType {
  nPieces: number;
  nBase: number;
}
const CORNERS: PieceType = { nPieces: 8, nBase: 3 };
const EDGES: PieceType = { nPieces: 12, nBase: 2 };

const inRange = (n: number, a: readonly [number, number]) => n >= a[0] && n <= a[1];

/** The fixed pieces actually used: buffer excluded, a piece listed as solved and twisted counts as twisted. */
function fixedSets(spec: BldPieceSpec) {
  const aTwisted = [...new Set(spec.aTwisted)].filter((n) => n !== spec.nBuffer);
  const aSolved = [...new Set(spec.aSolved)].filter((n) => n !== spec.nBuffer && !aTwisted.includes(n));
  return { aSolved, aTwisted };
}

/** Every cycle structure meeting the conditions, with the number of states it stands for. */
function structures(type: PieceType, spec: BldPieceSpec): Structure[] {
  const { aSolved, aTwisted } = fixedSets(spec);
  const nFree = type.nPieces - 1 - aSolved.length - aTwisted.length;
  const aOut: Structure[] = [];
  for (const bufferState of M_BUFFER_ALLOWS[spec.buffer]) {
    for (let nHome = 0; nHome <= nFree; nHome++) {
      const nMoved = nFree - nHome + (bufferState === "moved" ? 1 : 0);
      for (const aParts of partitions(nMoved)) {
        const nCycles = aParts.length;
        const nExtra = bufferState === "moved" ? nCycles - 1 : nCycles;
        const nCodes = bufferState === "moved" ? nMoved + nCycles - 2 : nMoved + nCycles;
        if (!inRange(nExtra, spec.aCycles) || !inRange(nCodes, spec.aCodes)) continue;
        const nPerms = choose(nFree, nHome) * cycleTypeCount(aParts);
        for (let nHomeTwisted = 0; nHomeTwisted <= nHome; nHomeTwisted++) {
          if (!inRange(aTwisted.length + nHomeTwisted, spec.aFlips)) continue;
          const nTwistedPieces = aTwisted.length + nHomeTwisted + (bufferState === "twisted" ? 1 : 0);
          // Pieces in cycles take any orientation; the total must be 0 mod base.
          const nOris =
            nMoved > 0
              ? Math.pow(type.nBase - 1, nTwistedPieces) * Math.pow(type.nBase, nMoved - 1)
              : nonzeroZeroSum(nTwistedPieces, type.nBase);
          const nCount = nPerms * choose(nHome, nHomeTwisted) * nOris;
          if (nCount > 0) aOut.push({ bufferState, nHome, nHomeTwisted, aParts, nParity: (nMoved - nCycles) % 2, nCount });
        }
      }
    }
  }
  return aOut;
}

const sumOf = (a: readonly Structure[], nParity: number) => a.filter((s) => s.nParity === nParity).reduce((n, s) => n + s.nCount, 0);
const A_PARITIES: Record<BldSpec["parity"], readonly number[]> = { any: [0, 1], even: [0], odd: [1] };

/** One piece type's states meeting its spec with the given permutation parity (for tests). */
export function countOrbitStates(sKind: "corners" | "edges", spec: BldPieceSpec, nParity: number): number {
  return sumOf(structures(sKind === "corners" ? CORNERS : EDGES, spec), nParity);
}

/** States meeting the spec (exact as a float) and their share of all 43252003274489856000 states. */
export function countBldStates(spec: BldSpec): { nStates: number; nProbability: number } {
  const aCorners = structures(CORNERS, spec.corners);
  const aEdges = structures(EDGES, spec.edges);
  const nStates = A_PARITIES[spec.parity].reduce((n, p) => n + sumOf(aCorners, p) * sumOf(aEdges, p), 0);
  return { nStates, nProbability: nStates / 43252003274489856000 };
}

// ---------- drawing ----------

function shuffle<T>(a: T[], rand: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

function pickWeighted<T extends { nCount: number }>(a: readonly T[], rand: () => number): T {
  const nTotal = a.reduce((n, x) => n + x.nCount, 0);
  let r = rand() * nTotal;
  for (const x of a) {
    r -= x.nCount;
    if (r < 0) return x;
  }
  return a[a.length - 1] as T;
}

/** One piece type's state for a drawn structure (uniform among the states it stands for). */
function drawOrbit(type: PieceType, spec: BldPieceSpec, s: Structure, rand: () => number): OrbitState {
  const { aSolved, aTwisted } = fixedSets(spec);
  const pieces = Array.from({ length: type.nPieces }, (_, i) => i);
  const orientation = new Array<number>(type.nPieces).fill(0);
  const aFree = shuffle(
    pieces.filter((n) => n !== spec.nBuffer && !aSolved.includes(n) && !aTwisted.includes(n)),
    rand,
  );
  const aHome = aFree.slice(0, s.nHome);
  const aMoved = shuffle([...aFree.slice(s.nHome), ...(s.bufferState === "moved" ? [spec.nBuffer] : [])], rand);
  // Cycles: consecutive runs of the shuffled moved pieces, the piece in slot a goes to slot b.
  let nAt = 0;
  for (const nPart of s.aParts) {
    const aCycle = aMoved.slice(nAt, nAt + nPart);
    nAt += nPart;
    aCycle.forEach((nSlot, i) => (pieces[aCycle[(i + 1) % nPart] as number] = nSlot));
  }
  const aMustTwist = [...aTwisted, ...aHome.slice(0, s.nHomeTwisted), ...(s.bufferState === "twisted" ? [spec.nBuffer] : [])];
  const twist = () => 1 + Math.floor(rand() * (type.nBase - 1));
  for (;;) {
    for (const n of aMustTwist) orientation[n] = twist();
    for (const n of aMoved) orientation[n] = Math.floor(rand() * type.nBase);
    const nSum = orientation.reduce((a, b) => a + b, 0) % type.nBase;
    if (aMoved.length > 0) {
      const nLast = aMoved[aMoved.length - 1] as number;
      orientation[nLast] = ((orientation[nLast] as number) - nSum + type.nBase) % type.nBase;
      return { pieces, orientation };
    }
    // No piece absorbs the sum: draw the twists again (a valid draw exists, the count was > 0).
    if (nSum === 0) return { pieces, orientation };
  }
}

/** A random state meeting the spec, or null when no state does. */
export function randomBldState(spec: BldSpec, rand: () => number = Math.random): CubeState | null {
  const aCorners = structures(CORNERS, spec.corners);
  const aEdges = structures(EDGES, spec.edges);
  const aParities = A_PARITIES[spec.parity].map((p) => ({ p, nCount: sumOf(aCorners, p) * sumOf(aEdges, p) })).filter((x) => x.nCount > 0);
  if (aParities.length === 0) return null;
  const { p } = pickWeighted(aParities, rand);
  const corner = pickWeighted(aCorners.filter((s) => s.nParity === p), rand);
  const edge = pickWeighted(aEdges.filter((s) => s.nParity === p), rand);
  return { CORNERS: drawOrbit(CORNERS, spec.corners, corner, rand), EDGES: drawOrbit(EDGES, spec.edges, edge, rand) };
}

// ---------- describing a state (for tests and the preview) ----------

/** The quantities the spec talks about, read from an orbit. */
export function describeOrbit(orbit: OrbitState, nBuffer: number): { buffer: "ok" | "twisted" | "moved"; nFlips: number; nCycles: number; nCodes: number; nParity: number } {
  const n = orbit.pieces.length;
  const seen = new Array<boolean>(n).fill(false);
  let nFlips = 0;
  let nExtra = 0;
  let nCodes = 0;
  let nParity = 0;
  let buffer: "ok" | "twisted" | "moved" = "ok";
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    const aCycle: number[] = [];
    for (let j = i; !seen[j]; j = orbit.pieces.indexOf(j)) {
      seen[j] = true;
      aCycle.push(j);
    }
    const bHasBuffer = aCycle.includes(nBuffer);
    if (aCycle.length === 1) {
      const bTwisted = orbit.orientation[i] !== 0;
      if (i === nBuffer) buffer = bTwisted ? "twisted" : "ok";
      else if (bTwisted) nFlips++;
      continue;
    }
    nParity += aCycle.length - 1;
    if (bHasBuffer) {
      buffer = "moved";
      nCodes += aCycle.length - 1;
    } else {
      nExtra++;
      nCodes += aCycle.length + 1;
    }
  }
  return { buffer, nFlips, nCycles: nExtra, nCodes, nParity: nParity % 2 };
}
