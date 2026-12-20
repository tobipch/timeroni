/**
 * Step scrambles of 3x3x3 (cross) and 2x2x2 (layers): a state whose step needs exactly X face turns
 * (optimal), for one colour, white or yellow, or any colour. Own code.
 *
 * The exact distance tables of the Solver tool (lib/solver/firstSteps.ts) are over the yellow pieces with
 * yellow at the bottom. Another colour is checked on the state seen from that colour: the same state with
 * pieces and slots renamed for the whole-cube rotation that brings the colour to the bottom (the rotation
 * of the Solver; tests check that it equals renaming the scramble's moves).
 */
import { bottomRotation, crossDistances, inverseRotation, layerDistances, rotateMoves, type ColourId, type LayerVariant, type Move } from "@/lib/solver/firstSteps";
import type { StepColours } from "./stepSpec";
import { applyFaceTurn, permutationParity, solvedState, type CubeState, type OrbitState } from "./subsets";

const A_FACES = ["U", "R", "F", "D", "L", "B"] as const;
/** Faces of each slot (cubing.js order, lib/scramble/subsets.ts). */
const A_EDGE_FACES = ["UF", "UR", "UB", "UL", "DF", "DR", "DB", "DL", "FR", "FL", "BR", "BL"];
const A_CORNER_FACES = ["UFR", "URB", "UBL", "ULF", "DFR", "DLF", "DBL", "DRB"];

/** Renaming of one orbit: slot / piece i becomes aSigma[i]; the twist changes by nSign * (aU[slot] - aU[piece]). */
interface OrbitMap {
  aSigma: number[];
  aU: number[];
  nSign: number;
}
interface StateMap {
  E: OrbitMap;
  C: OrbitMap;
}

function mapOrbit(orbit: OrbitState, map: OrbitMap, nMod: number): OrbitState {
  const pieces = new Array<number>(orbit.pieces.length);
  const orientation = new Array<number>(orbit.pieces.length);
  orbit.pieces.forEach((nPiece, i) => {
    const nSlot = map.aSigma[i] as number;
    pieces[nSlot] = map.aSigma[nPiece] as number;
    const nDelta = map.nSign * ((map.aU[i] as number) - (map.aU[nPiece] as number));
    orientation[nSlot] = ((((orbit.orientation[i] as number) + nDelta) % nMod) + nMod) % nMod;
  });
  return { pieces, orientation };
}

const mapState = (state: CubeState, map: StateMap): CubeState => ({ EDGES: mapOrbit(state.EDGES, map.E, 2), CORNERS: mapOrbit(state.CORNERS, map.C, 3) });

const sameOrbit = (a: OrbitState, b: OrbitState) => a.pieces.every((n, i) => n === b.pieces[i]) && a.orientation.every((n, i) => n === b.orientation[i]);

/** Every vector of n digits in base nBase (small n only). */
function* vectors(n: number, nBase: number): Generator<number[]> {
  const a = new Array<number>(n).fill(0);
  for (;;) {
    yield a;
    let i = 0;
    while (i < n && a[i] === nBase - 1) a[i++] = 0;
    if (i === n) return;
    a[i] = (a[i] as number) + 1;
  }
}

const M_MAPS = new Map<string, StateMap>();

/**
 * The renaming that equals turning the whole cube by sRotation (state(rotateMoves(M, r)) = map(state(M))):
 * slots follow their faces; the twist offsets are found by trying all of them against the six face turns.
 */
function rotationMap(sRotation: string): StateMap {
  const cached = M_MAPS.get(sRotation);
  if (cached) return cached;
  const faceOf = (s: string) => (rotateMoves([[s as Move[0], 1]], sRotation)[0] as Move)[0];
  const slotMap = (aNames: readonly string[]) =>
    aNames.map((sName) => {
      const sMapped = [...sName].map(faceOf).sort().join("");
      return aNames.findIndex((s) => [...s].sort().join("") === sMapped);
    });
  const turned = (sFace: string) => applyFaceTurn(solvedState(), sFace, 1);
  const find = (aNames: readonly string[], sOrbit: "EDGES" | "CORNERS", nMod: number): OrbitMap => {
    const aSigma = slotMap(aNames);
    for (const nSign of [1, -1]) {
      for (const aU of vectors(aNames.length, nMod)) {
        const map = { aSigma, aU: [...aU], nSign };
        if (A_FACES.every((sFace) => sameOrbit(mapOrbit(turned(sFace)[sOrbit], map, nMod), turned(faceOf(sFace))[sOrbit]))) return map;
      }
    }
    throw new Error(`No renaming for ${sRotation}`);
  };
  const map = { E: find(A_EDGE_FACES, "EDGES", 2), C: find(A_CORNER_FACES, "CORNERS", 3) };
  M_MAPS.set(sRotation, map);
  return map;
}

/** Coordinates (slot * nOri + twist) of the pieces 4..7 (the yellow edges / corners). */
function yellowIndex(orbit: OrbitState, nOri: number): number {
  let n = 0;
  for (let j = 0; j < 4; j++) {
    const nSlot = orbit.pieces.indexOf(4 + j);
    n += (nSlot * nOri + (orbit.orientation[nSlot] as number)) * 24 ** j;
  }
  return n;
}

/** The state seen with the colour at the bottom. */
const seenFrom = (state: CubeState, colour: ColourId) => mapState(state, rotationMap(bottomRotation(colour)));

export const crossDistance = (state: CubeState, colour: ColourId) => crossDistances()[yellowIndex(seenFrom(state, colour).EDGES, 2)] as number;
export const layerDistance = (state: CubeState, colour: ColourId, aVariants: readonly LayerVariant[]) =>
  layerDistances(aVariants)[yellowIndex(seenFrom(state, colour).CORNERS, 3)] as number;

const M_BUCKETS = new Map<Uint8Array, Map<number, number[]>>();
/** A random table index at the given distance (lists per distance built once per table). */
export function indexAt(dist: Uint8Array, nMoves: number, rand: () => number): number | null {
  let mBuckets = M_BUCKETS.get(dist);
  if (!mBuckets) {
    mBuckets = new Map();
    dist.forEach((n, i) => {
      if (n === 255) return;
      const a = mBuckets?.get(n);
      if (a) a.push(i);
      else mBuckets?.set(n, [i]);
    });
    M_BUCKETS.set(dist, mBuckets);
  }
  const a = mBuckets.get(nMoves);
  return a && a.length > 0 ? (a[Math.floor(rand() * a.length)] as number) : null;
}

function shuffled(a: readonly number[], rand: () => number): number[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j] as number, out[i] as number];
  }
  return out;
}

/**
 * An orbit with the pieces 4..7 placed as the table index says and every other piece random (twist sum 0).
 * Pieces that do not fit (two on one slot) give null.
 */
function orbitFrom(nIndex: number, nSize: number, nOri: number, rand: () => number): OrbitState | null {
  const pieces = new Array<number>(nSize).fill(-1);
  const orientation = new Array<number>(nSize).fill(0);
  let nRest = nIndex;
  for (let j = 0; j < 4; j++) {
    const nCoord = nRest % 24;
    nRest = Math.floor(nRest / 24);
    const nSlot = Math.floor(nCoord / nOri);
    if (nSlot >= nSize || pieces[nSlot] !== -1) return null;
    pieces[nSlot] = 4 + j;
    orientation[nSlot] = nCoord % nOri;
  }
  const aFreeSlots = pieces.flatMap((n, i) => (n === -1 ? [i] : []));
  const aFreePieces = shuffled(
    Array.from({ length: nSize }, (_, i) => i).filter((n) => n < 4 || n > 7),
    rand,
  );
  aFreeSlots.forEach((nSlot, i) => {
    pieces[nSlot] = aFreePieces[i] as number;
    orientation[nSlot] = Math.floor(rand() * nOri);
  });
  const nSum = orientation.reduce((a, b) => a + b, 0);
  const nFirst = aFreeSlots[0] as number;
  orientation[nFirst] = ((((orientation[nFirst] as number) - nSum) % nOri) + nOri) % nOri;
  return { pieces, orientation };
}

function swapTwo(orbit: OrbitState, aSlots: readonly number[]): void {
  const [a, b] = aSlots as [number, number];
  [orbit.pieces[a], orbit.pieces[b]] = [orbit.pieces[b] as number, orbit.pieces[a] as number];
  [orbit.orientation[a], orbit.orientation[b]] = [orbit.orientation[b] as number, orbit.orientation[a] as number];
}

/** White; white or yellow; any colour. */
export const M_STEP_COLOURS: Record<StepColours, readonly ColourId[]> = {
  one: ["white"],
  pair: ["white", "yellow"],
  cn: ["white", "yellow", "green", "blue", "red", "orange"],
};

const N_TRIES = 2000;

/**
 * A 3x3x3 state whose best cross over the colours needs exactly nMoves; null when none was found (only
 * for counts that almost never happen, the settings do not offer them).
 */
export function crossStepState(colours: StepColours, nMoves: number, rand: () => number = Math.random): CubeState | null {
  const aColours = M_STEP_COLOURS[colours];
  for (let nTry = 0; nTry < N_TRIES; nTry++) {
    const nIndex = indexAt(crossDistances(), nMoves, rand);
    if (nIndex === null) return null;
    const edges = orbitFrom(nIndex, 12, 2, rand);
    if (!edges) continue;
    // The corners are all free; their permutation parity must match the edges'.
    const corners = randomOrbit(8, 3, rand);
    if (permutationParity(corners.pieces) !== permutationParity(edges.pieces)) swapTwo(corners, [0, 1]);
    const canonical: CubeState = { EDGES: edges, CORNERS: corners };
    const colour = aColours[Math.floor(rand() * aColours.length)] as ColourId;
    const state = mapState(canonical, rotationMap(inverseRotation(bottomRotation(colour))));
    if (aColours.every((c) => crossDistance(state, c) >= nMoves)) return state;
  }
  return null;
}

function randomOrbit(nSize: number, nOri: number, rand: () => number): OrbitState {
  const pieces = shuffled(
    Array.from({ length: nSize }, (_, i) => i),
    rand,
  );
  const orientation = pieces.map(() => Math.floor(rand() * nOri));
  const nSum = orientation.reduce((a, b) => a + b, 0);
  orientation[0] = ((((orientation[0] as number) - nSum) % nOri) + nOri) % nOri;
  return { pieces, orientation };
}

/** 2x2x2 corners whose best layer (of the chosen kinds) over the colours needs exactly nMoves; null when none. */
export function layerStepCorners(aVariants: readonly LayerVariant[], colours: StepColours, nMoves: number, rand: () => number = Math.random): OrbitState | null {
  const aColours = M_STEP_COLOURS[colours];
  const dist = layerDistances(aVariants);
  for (let nTry = 0; nTry < N_TRIES; nTry++) {
    const nIndex = indexAt(dist, nMoves, rand);
    if (nIndex === null) return null;
    const corners = orbitFrom(nIndex, 8, 3, rand);
    if (!corners) continue;
    const colour = aColours[Math.floor(rand() * aColours.length)] as ColourId;
    const state = mapState({ EDGES: solvedState().EDGES, CORNERS: corners }, rotationMap(inverseRotation(bottomRotation(colour))));
    if (aColours.every((c) => layerDistance(state, c, aVariants) >= nMoves)) return state.CORNERS;
  }
  return null;
}
