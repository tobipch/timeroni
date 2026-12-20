/**
 * Solver tool (user request, approved prototype "Timeroni Tools"): the shortest solution (face turns, HTM)
 * for a first step of a 3x3 or 2x2 scramble, per colour. Own code.
 *
 * Model: cubing.js's 3x3 move tables (lib/scramble/subsets.ts). Only the pieces a step needs are tracked,
 * each as one coordinate (edge: slot * 2 + orientation, corner: slot * 3 + orientation), plus the edge
 * orientation of all 12 slots for EO steps (F / B axis, as cubing.js and ZZ). Every step is solved in a
 * canonical frame (solved part on D); colours and the other sides are reached by renaming the scramble's
 * moves for a whole-cube rotation, which is also what the solver shows before the moves ("x2 y").
 * Distance tables (breadth-first from every goal state) give exact distances for a set of pieces; an
 * iterative deepening search with the largest table value as bound finds an optimal solution.
 */
import { M_MOVE_TABLES } from "@/lib/scramble/subsets";

const A_SOLVER_FACES = ["U", "R", "F", "D", "L", "B"] as const;
type SolverFace = (typeof A_SOLVER_FACES)[number];
export type SolverPuzzle = "333" | "222";
export type StepId = "cross" | "xcross" | "xxcross" | "eocross" | "fb" | "block222" | "block223" | "eoline" | "face" | "layer";
export type ColourId = "white" | "yellow" | "green" | "blue" | "red" | "orange";

export const M_SOLVER_STEPS: Record<SolverPuzzle, readonly { id: StepId; sName: string }[]> = {
  "333": [
    { id: "cross", sName: "Cross" },
    { id: "xcross", sName: "XCross" },
    { id: "xxcross", sName: "XXCross" },
    { id: "eocross", sName: "EOCross" },
    { id: "fb", sName: "First block" },
    { id: "block222", sName: "2x2x2" },
    { id: "block223", sName: "2x2x3" },
    { id: "eoline", sName: "EOLine" },
  ],
  "222": [
    { id: "face", sName: "Face" },
    { id: "layer", sName: "Layer" },
  ],
};

/** Whole-cube rotation that brings a colour to the bottom. */
const M_BOTTOM: Record<ColourId, string> = { yellow: "", white: "x2", green: "x'", blue: "x", red: "z", orange: "z'" };
export const A_COLOURS: readonly ColourId[] = ["white", "yellow", "green", "blue", "red", "orange"];

/** Where each face's stickers go for x / y / z (the face that turns for an old move name). */
const M_ROTATION: Record<"x" | "y" | "z", Partial<Record<SolverFace, SolverFace>>> = {
  x: { F: "U", U: "B", B: "D", D: "F" },
  y: { F: "L", L: "B", B: "R", R: "F" },
  z: { U: "R", R: "D", D: "L", L: "U" },
};

export type Move = [SolverFace, 1 | 2 | 3];

/** Face turns only (WCA scrambles of 3x3 / 2x2); anything else is refused. */
export function parseMoves(sScramble: string): Move[] | null {
  const aTokens = sScramble.trim().split(/\s+/).filter(Boolean);
  const aMoves: Move[] = [];
  for (const sToken of aTokens) {
    const match = /^([URFDLB])(2'?|'|)$/.exec(sToken);
    if (!match) return null;
    const sSuffix = match[2] ?? "";
    aMoves.push([match[1] as SolverFace, sSuffix === "" ? 1 : sSuffix === "'" ? 3 : 2]);
  }
  return aMoves;
}

/** The move names after a sequence of whole-cube rotations ("x2 y'"). */
export function rotateMoves(aMoves: readonly Move[], sRotation: string): Move[] {
  const aSteps = sRotation.split(" ").filter(Boolean);
  const mapFace = (face: SolverFace): SolverFace => {
    let current = face;
    for (const sStep of aSteps) {
      const axis = sStep[0] as "x" | "y" | "z";
      const nTimes = sStep.endsWith("2") ? 2 : sStep.endsWith("'") ? 3 : 1;
      for (let i = 0; i < nTimes; i++) current = M_ROTATION[axis][current] ?? current;
    }
    return current;
  };
  return aMoves.map(([face, k]) => [mapFace(face), k]);
}

export function formatMoves(aMoves: readonly Move[]): string {
  return aMoves.map(([face, k]) => face + (k === 1 ? "" : k === 2 ? "2" : "'")).join(" ");
}

/* ---------- move tables on piece coordinates ---------- */

const N_MOVES = 18;
const opposite = (nFace: number) => (nFace + 3) % 6;

function quarterTable(nOri: number, aPerm: readonly number[], aDelta: readonly number[]): Uint8Array {
  const out = new Uint8Array(aPerm.length * nOri);
  aPerm.forEach((nFrom, i) => {
    for (let o = 0; o < nOri; o++) out[nFrom * nOri + o] = i * nOri + ((o + (aDelta[i] as number)) % nOri);
  });
  return out;
}

function buildMoves(nOri: number, orbit: "E" | "C"): Uint8Array[] {
  const aOut: Uint8Array[] = [];
  for (const sFace of A_SOLVER_FACES) {
    const table = M_MOVE_TABLES[sFace];
    if (!table) throw new Error(`No move table for ${sFace}`);
    const quarter = quarterTable(nOri, table[orbit][0], table[orbit][1]);
    let current = Uint8Array.from(quarter.keys());
    for (let k = 1; k <= 3; k++) {
      current = current.map((c) => quarter[c] as number);
      aOut.push(current);
    }
  }
  return aOut;
}

function buildEoMoves(): Uint16Array[] {
  const aOut: Uint16Array[] = [];
  for (const sFace of A_SOLVER_FACES) {
    const table = M_MOVE_TABLES[sFace];
    if (!table) throw new Error(`No move table for ${sFace}`);
    const [aPerm, aDelta] = table.E;
    const quarter = new Uint16Array(4096);
    for (let n = 0; n < 4096; n++) {
      let nNext = 0;
      for (let i = 0; i < 12; i++) nNext |= (((n >> (aPerm[i] as number)) & 1) ^ (aDelta[i] as number)) << i;
      quarter[n] = nNext;
    }
    let current = Uint16Array.from(quarter.keys());
    for (let k = 1; k <= 3; k++) {
      current = current.map((c) => quarter[c] as number);
      aOut.push(current);
    }
  }
  return aOut;
}

let moveTables: { aEdge: Uint8Array[]; aCorner: Uint8Array[]; aEo: Uint16Array[] } | null = null;
function tables() {
  moveTables ??= { aEdge: buildMoves(2, "E"), aCorner: buildMoves(3, "C"), aEo: buildEoMoves() };
  return moveTables;
}

/* ---------- search state and distance tables ---------- */

interface State {
  e: number[];
  c: number[];
  eo: number;
}

function applyMove(state: State, m: number): State {
  const { aEdge, aCorner, aEo } = tables();
  const edge = aEdge[m] as Uint8Array;
  const corner = aCorner[m] as Uint8Array;
  return { e: state.e.map((x) => edge[x] as number), c: state.c.map((x) => corner[x] as number), eo: (aEo[m] as Uint16Array)[state.eo] as number };
}

/** A distance table over some of the tracked pieces (indices into the state's e / c) and maybe EO. */
interface DistanceTable {
  aE: readonly number[];
  aC: readonly number[];
  bEo: boolean;
  dist: Uint8Array;
}

function tableIndex(table: Pick<DistanceTable, "aE" | "aC" | "bEo">, state: State): number {
  let n = 0;
  let nMul = 1;
  for (const j of table.aE) {
    n += (state.e[j] as number) * nMul;
    nMul *= 24;
  }
  for (const j of table.aC) {
    n += (state.c[j] as number) * nMul;
    nMul *= 24;
  }
  return table.bEo ? n + state.eo * nMul : n;
}

/** Breadth-first from every goal state over the table's own pieces. */
function buildTable(nEdges: number, nCorners: number, bEo: boolean, aGoals: readonly State[]): DistanceTable {
  const aE = Array.from({ length: nEdges }, (_, i) => i);
  const aC = Array.from({ length: nCorners }, (_, i) => i);
  const spec = { aE, aC, bEo };
  const nPieces = nEdges + nCorners;
  const nPieceSpace = 24 ** nPieces;
  const nSize = nPieceSpace * (bEo ? 4096 : 1);
  const dist = new Uint8Array(nSize).fill(255);
  const aQueue = new Int32Array(nSize);
  let nTail = 0;
  for (const goal of aGoals) {
    const n = tableIndex(spec, goal);
    if (dist[n] === 255) {
      dist[n] = 0;
      aQueue[nTail++] = n;
    }
  }
  const { aEdge, aCorner, aEo } = tables();
  const aCoords = new Array<number>(nPieces).fill(0);
  // Plain breadth-first on indices (millions of states for EOLine: no objects per state).
  for (let nHead = 0; nHead < nTail; nHead++) {
    const n = aQueue[nHead] as number;
    let nRest = n;
    for (let j = 0; j < nPieces; j++) {
      aCoords[j] = nRest % 24;
      nRest = Math.floor(nRest / 24);
    }
    const nEo = nRest;
    const nNextDist = (dist[n] as number) + 1;
    for (let m = 0; m < N_MOVES; m++) {
      const edge = aEdge[m] as Uint8Array;
      const corner = aCorner[m] as Uint8Array;
      let nNext = 0;
      let nMul = 1;
      for (let j = 0; j < nPieces; j++) {
        nNext += ((j < nEdges ? edge : corner)[aCoords[j] as number] as number) * nMul;
        nMul *= 24;
      }
      if (bEo) nNext += ((aEo[m] as Uint16Array)[nEo] as number) * nPieceSpace;
      if (dist[nNext] !== 255) continue;
      dist[nNext] = nNextDist;
      aQueue[nTail++] = nNext;
    }
  }
  return { aE, aC, bEo, dist };
}

const solvedOf = (aEdges: readonly number[], aCorners: readonly number[]): State => ({ e: aEdges.map((p) => p * 2), c: aCorners.map((p) => p * 3), eo: 0 });

/**
 * 2x2 goals for the four D corners: the solved layer turned by D, then moved anywhere by whole-cube
 * rotations (on corners: R L', U D', F B'). Rotations only: closing under D as well would give every state.
 */
function layerGoals(bAnyOrder: boolean): State[] {
  const nFace = (s: SolverFace) => A_SOLVER_FACES.indexOf(s) * 3;
  const aGenerators = [[nFace("R"), nFace("L") + 2], [nFace("U"), nFace("D") + 2], [nFace("F"), nFace("B") + 2]];
  const mSeen = new Map<string, State>();
  const aQueue: State[] = [];
  let turned = solvedOf([], [4, 5, 6, 7]);
  for (let k = 0; k < 4; k++) {
    mSeen.set(turned.c.join(","), turned);
    aQueue.push(turned);
    turned = applyMove(turned, nFace("D"));
  }
  while (aQueue.length > 0) {
    const state = aQueue.pop() as State;
    for (const aGen of aGenerators) {
      const next = aGen.reduce((s, m) => applyMove(s, m), state);
      const sKey = next.c.join(",");
      if (!mSeen.has(sKey)) {
        mSeen.set(sKey, next);
        aQueue.push(next);
      }
    }
  }
  const aLayers = [...mSeen.values()];
  if (!bAnyOrder) return aLayers;
  // Face: the same slots and orientations, the four pieces in any order (each has its colour at index 0).
  const aOut: State[] = [];
  for (const layer of aLayers) for (const aOrder of permutations([0, 1, 2, 3])) aOut.push({ e: [], c: aOrder.map((i) => layer.c[i] as number), eo: 0 });
  return aOut;
}

function permutations(a: readonly number[]): number[][] {
  if (a.length <= 1) return [a.slice()];
  return a.flatMap((n, i) => permutations([...a.slice(0, i), ...a.slice(i + 1)]).map((rest) => [n, ...rest]));
}

interface StepDef {
  aEdges: readonly number[];
  aCorners: readonly number[];
  bEo: boolean;
  /** Distance tables: built once, each over some of the step's pieces. */
  tables: () => DistanceTable[];
  /** Turns about the vertical axis worth trying (the step is not symmetric under them). */
  aY: readonly string[];
}

const M_TABLE_CACHE = new Map<string, DistanceTable>();
function cached(sKey: string, build: () => DistanceTable): DistanceTable {
  let table = M_TABLE_CACHE.get(sKey);
  if (!table) {
    table = build();
    M_TABLE_CACHE.set(sKey, table);
  }
  return table;
}
/** A table that refers to the given positions of a step's e / c arrays. */
const view = (table: DistanceTable, aE: readonly number[], aC: readonly number[]): DistanceTable => ({ ...table, aE, aC });

// Edges: 4 DF, 5 DR, 6 DB, 7 DL, 8 FR, 9 FL, 10 BR, 11 BL. Corners: 4 DFR, 5 DLF, 6 DBL, 7 DRB.
const crossTable = () => cached("cross", () => buildTable(4, 0, false, [solvedOf([4, 5, 6, 7], [])]));
/** The 2x2x2 block at a D corner: its two cross edges and its slot edge, in this order. */
const M_BLOCK_EDGES: Record<number, readonly number[]> = { 4: [4, 5, 8], 5: [4, 7, 9], 6: [6, 7, 11], 7: [6, 5, 10] };
const blockTable = (nCorner = 4) => cached(`block${nCorner}`, () => buildTable(3, 1, false, [solvedOf(M_BLOCK_EDGES[nCorner] as number[], [nCorner])]));
const squareTable = () => cached("square", () => buildTable(2, 1, false, [solvedOf([7, 9], [5])]));
const squareBackTable = () => cached("squareBack", () => buildTable(2, 1, false, [solvedOf([7, 11], [6])]));
const fbEdgesTable = () => cached("fbEdges", () => buildTable(3, 0, false, [solvedOf([7, 9, 11], [])]));
const eoTable = () => cached("eo", () => buildTable(0, 0, true, [solvedOf([], [])]));
const eoLineTable = () => cached("eoline", () => buildTable(2, 0, true, [solvedOf([4, 6], [])]));
const layerTable = () => cached("layer", () => buildTable(0, 4, false, layerGoals(false)));
const faceTable = () => cached("face", () => buildTable(0, 4, false, layerGoals(true)));

const A_Y4 = ["", "y", "y2", "y'"];
const M_STEPS: Record<StepId | "xxcrossDiagonal", StepDef> = {
  cross: { aEdges: [4, 5, 6, 7], aCorners: [], bEo: false, tables: () => [crossTable()], aY: [""] },
  xcross: { aEdges: [4, 5, 6, 7, 8], aCorners: [4], bEo: false, tables: () => [view(crossTable(), [0, 1, 2, 3], []), view(blockTable(), [0, 1, 4], [0])], aY: A_Y4 },
  // Two pairs: neighbours (front right + front left) or opposite (front right + back left).
  xxcross: {
    aEdges: [4, 5, 6, 7, 8, 9],
    aCorners: [4, 5],
    bEo: false,
    tables: () => [view(crossTable(), [0, 1, 2, 3], []), view(blockTable(4), [0, 1, 4], [0]), view(blockTable(5), [0, 3, 5], [1])],
    aY: A_Y4,
  },
  xxcrossDiagonal: {
    aEdges: [4, 5, 6, 7, 8, 11],
    aCorners: [4, 6],
    bEo: false,
    tables: () => [view(crossTable(), [0, 1, 2, 3], []), view(blockTable(4), [0, 1, 4], [0]), view(blockTable(6), [2, 3, 5], [1])],
    aY: ["", "y"],
  },
  eocross: { aEdges: [4, 5, 6, 7], aCorners: [], bEo: true, tables: () => [view(crossTable(), [0, 1, 2, 3], []), eoTable()], aY: ["", "y"] },
  fb: {
    aEdges: [7, 9, 11],
    aCorners: [5, 6],
    bEo: false,
    tables: () => [view(squareTable(), [0, 1], [0]), view(squareBackTable(), [0, 2], [1]), view(fbEdgesTable(), [0, 1, 2], [])],
    aY: A_Y4,
  },
  block222: { aEdges: [4, 5, 8], aCorners: [4], bEo: false, tables: () => [blockTable()], aY: A_Y4 },
  // Petrus: the back two 2x2x2 blocks (DB, DR, DL, BR, BL edges; DBL, DRB corners).
  block223: {
    aEdges: [5, 6, 7, 10, 11],
    aCorners: [6, 7],
    bEo: false,
    tables: () => [view(blockTable(6), [1, 2, 4], [0]), view(blockTable(7), [1, 0, 3], [1])],
    aY: A_Y4,
  },
  eoline: { aEdges: [4, 6], aCorners: [], bEo: true, tables: () => [eoLineTable()], aY: ["", "y"] },
  layer: { aEdges: [], aCorners: [4, 5, 6, 7], bEo: false, tables: () => [layerTable()], aY: [""] },
  face: { aEdges: [], aCorners: [4, 5, 6, 7], bEo: false, tables: () => [faceTable()], aY: [""] },
};

/** Iterative deepening with the largest table distance as lower bound; the first solution is optimal. */
function search(start: State, aTables: readonly DistanceTable[], nMaxDepth: number): number[] | null {
  const h = (state: State) => {
    let nMax = 0;
    for (const table of aTables) {
      const n = table.dist[tableIndex(table, state)] as number;
      if (n > nMax) nMax = n;
    }
    return nMax;
  };
  const aPath: number[] = [];
  const dfs = (state: State, nDepth: number, nLastFace: number): boolean => {
    const nH = h(state);
    if (nH === 0) return true;
    if (nH > nDepth) return false;
    for (let m = 0; m < N_MOVES; m++) {
      const nFace = Math.floor(m / 3);
      if (nFace === nLastFace || (nLastFace >= 0 && nFace === opposite(nLastFace) && nFace < nLastFace)) continue;
      aPath.push(m);
      if (dfs(applyMove(state, m), nDepth - 1, nFace)) return true;
      aPath.pop();
    }
    return false;
  };
  for (let nDepth = h(start); nDepth <= nMaxDepth; nDepth++) if (dfs(start, nDepth, -1)) return aPath.slice();
  return null;
}

export interface StepSolution {
  colour: ColourId;
  /** Whole-cube rotation to do first (empty when none). */
  sRotation: string;
  aMoves: Move[];
}

/** Optimal solution of a step for one colour on the bottom (best over the step's vertical turns). */
export function solveStep(aScramble: readonly Move[], step: StepId, colour: ColourId): StepSolution {
  const aDefs = step === "xxcross" ? [M_STEPS.xxcross, M_STEPS.xxcrossDiagonal] : [M_STEPS[step]];
  let best: StepSolution | null = null;
  for (const def of aDefs) best = solveVariant(aScramble, def, colour, best);
  if (!best) throw new Error(`No solution for ${step}`);
  return best;
}

function solveVariant(aScramble: readonly Move[], def: StepDef, colour: ColourId, bestSoFar: StepSolution | null): StepSolution | null {
  const aTables = def.tables();
  let best = bestSoFar;
  for (const sY of def.aY) {
    const sRotation = [M_BOTTOM[colour], sY].filter(Boolean).join(" ");
    const start = rotateMoves(aScramble, sRotation).reduce((state, [face, k]) => applyMove(state, A_SOLVER_FACES.indexOf(face) * 3 + k - 1), solvedOf(def.aEdges, def.aCorners));
    const aPath = search(start, aTables, best ? best.aMoves.length - 1 : 20);
    if (!aPath) continue;
    best = { colour, sRotation, aMoves: aPath.map((m) => [A_SOLVER_FACES[Math.floor(m / 3)] as SolverFace, ((m % 3) + 1) as 1 | 2 | 3]) };
  }
  return best;
}

/* ---------- exact step distances (step scrambles, lib/scramble/stepScrambles.ts) ---------- */

/** 2x2 layers by what the last layer then is: CLL (solved layer), EG1 / EG2 (adjacent / diagonal swap), TCLL (one twisted corner). */
export type LayerVariant = "cll" | "eg1" | "eg2" | "tcll";
/** The variants on D as corner coordinates of the D pieces 4..7 (slot * 3 + twist; DFR DLF DBL DRB in a ring). */
const A_D_SLOTS = [4, 5, 6, 7];
const swapped = (a: number, b: number) => A_D_SLOTS.map((n) => (n === a ? b : n === b ? a : n) * 3);
const M_LAYER_BASES: Record<LayerVariant, readonly (readonly number[])[]> = {
  cll: [A_D_SLOTS.map((n) => n * 3)],
  // Every neighbouring pair swapped / both diagonals; TCLL: any one corner twisted either way.
  eg1: [swapped(4, 5), swapped(5, 6), swapped(6, 7), swapped(7, 4)],
  eg2: [swapped(4, 6), swapped(5, 7)],
  tcll: A_D_SLOTS.flatMap((_, j) => [1, 2].map((nTwist) => A_D_SLOTS.map((n, i) => n * 3 + (i === j ? nTwist : 0)))),
};

/** Every placement of the variants: turned by D, then the whole cube turned (as layerGoals). */
function variantGoals(aVariants: readonly LayerVariant[]): State[] {
  const nFace = (s: SolverFace) => A_SOLVER_FACES.indexOf(s) * 3;
  const aGenerators = [[nFace("R"), nFace("L") + 2], [nFace("U"), nFace("D") + 2], [nFace("F"), nFace("B") + 2]];
  const mSeen = new Map<string, State>();
  const aQueue: State[] = [];
  const add = (state: State) => {
    const sKey = state.c.join(",");
    if (mSeen.has(sKey)) return;
    mSeen.set(sKey, state);
    aQueue.push(state);
  };
  for (const sVariant of aVariants) {
    for (const aBase of M_LAYER_BASES[sVariant]) {
      let turned: State = { e: [], c: [...aBase], eo: 0 };
      for (let k = 0; k < 4; k++) {
        add(turned);
        turned = applyMove(turned, nFace("D"));
      }
    }
  }
  while (aQueue.length > 0) {
    const state = aQueue.pop() as State;
    for (const aGen of aGenerators) add(aGen.reduce((s, m) => applyMove(s, m), state));
  }
  return [...mSeen.values()];
}

/** Exact distances (face turns) of the yellow cross; index: edge coordinates of DF, DR, DB, DL times 24^j. */
export function crossDistances(): Uint8Array {
  return crossTable().dist;
}

/** Exact distances of the yellow corners to any of the layer variants (index as crossDistances, corners). */
export function layerDistances(aVariants: readonly LayerVariant[]): Uint8Array {
  const aSorted = [...new Set(aVariants)].sort();
  return cached(`variants:${aSorted.join(",")}`, () => buildTable(0, 4, false, variantGoals(aSorted))).dist;
}

/** The rotation that undoes a colour's rotation to the bottom ("x" for "x'"). */
export function inverseRotation(sRotation: string): string {
  return sRotation
    .split(" ")
    .filter(Boolean)
    .reverse()
    .map((s) => (s.endsWith("2") ? s : s.endsWith("'") ? s.slice(0, -1) : `${s}'`))
    .join(" ");
}

/** The whole-cube rotation that brings a colour to the bottom. */
export const bottomRotation = (colour: ColourId): string => M_BOTTOM[colour];

/** Table index (crossDistances / layerDistances) of a scramble seen with the colour at the bottom. */
export function stepIndex(aScramble: readonly Move[], kind: "cross" | "layer", colour: ColourId): number {
  const start = kind === "cross" ? solvedOf([4, 5, 6, 7], []) : solvedOf([], [4, 5, 6, 7]);
  const state = rotateMoves(aScramble, M_BOTTOM[colour]).reduce((s, [face, k]) => applyMove(s, A_SOLVER_FACES.indexOf(face) * 3 + k - 1), start);
  const aCoords = kind === "cross" ? state.e : state.c;
  return aCoords.reduce((n, nCoord, j) => n + nCoord * 24 ** j, 0);
}
