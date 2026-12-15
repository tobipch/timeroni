/**
 * Smart cube scramble tracking (pure: no Bluetooth, no DOM, no clock). A smart cube reports face turns in
 * its own frame (the centres never move), so the scramble is first turned into face turns of that frame:
 * wide moves, slices and rotations become the face turns the cube really reports (Rw = L x, M = R L' x').
 * The tracker keeps a model of the cube from those turns and says what they mean: where the user is in
 * the scramble, which wrong turns have to be undone, when the cube is scrambled, when the solve starts
 * (first turn after the scramble) and when it is solved.
 */
import { applyFaceTurn, solvedState, type CubeState } from "@/lib/scramble/subsets";

type Face = "U" | "R" | "F" | "D" | "L" | "B";

/** A face turn in the cube's frame: n quarter turns clockwise (1, 2, 3 = counter-clockwise). */
export interface FaceTurn {
  face: Face;
  n: number;
}

/** Consecutive scramble turns on one axis (they commute, so their order on the cube does not matter). */
interface Group {
  aTurns: FaceTurn[];
  /** The scramble tokens this group comes from: [nFirst, nEnd). */
  nFirst: number;
  nEnd: number;
}

export interface ScramblePlan {
  aTokens: string[];
  aGroups: Group[];
  /** aStates[g]: the cube after the first g groups (aStates[0] solved, the last one the scrambled cube). */
  aStates: CubeState[];
}

/**
 * unsynced: the cube's state is not known yet (it reported "not solved" at connect); solving it or "Reset" syncs.
 * unsolved: the cube is not solved, so the scramble cannot be applied yet.
 * scrambling: following the scramble. scrambled: done, the next turn starts the solve.
 * solving: the solve runs until the cube is solved. done: solved, waiting for the next scramble.
 */
type TrackPhase = "unsynced" | "unsolved" | "scrambling" | "scrambled" | "solving" | "done";

export interface TrackState {
  plan: ScramblePlan | null;
  model: CubeState;
  bKnown: boolean;
  phase: TrackPhase;
  nGroup: number;
  /** Quarter turns made so far on each face of the current group. */
  acc: Partial<Record<Face, number>>;
  /** Wrong turns, oldest first, to be undone before the scramble goes on. */
  aWrong: FaceTurn[];
  /** When the solve is done (Alg Trainer: the case's part solved); default: the whole cube solved. */
  goal?: (state: CubeState) => boolean;
}

export type TrackEvent = { type: "scrambled" } | { type: "start" } | { type: "solved" } | null;

const M_OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };
const M_AXIS: Record<Face, number> = { U: 0, D: 0, R: 1, L: 1, F: 2, B: 2 };
/** Rotations, as "position <- position it takes its centre from". */
type Rotation = "x" | "y" | "z";
const M_ROTATION_SOURCE: Record<Rotation, Partial<Record<Face, Face>>> = {
  x: { U: "F", F: "D", D: "B", B: "U" },
  y: { F: "R", R: "B", B: "L", L: "F" },
  z: { U: "L", L: "D", D: "R", R: "U" },
};
/** Wide turn / slice of a face: the rotation it adds (n times) and its sign. */
const M_FACE_ROTATION: Record<Face, [Rotation, number]> = { R: ["x", 1], L: ["x", -1], U: ["y", 1], D: ["y", -1], F: ["z", 1], B: ["z", -1] };
/** The face a slice follows: M = R L' x', E = U D' y', S = B F' z. */
const M_SLICE: Record<string, Face> = { M: "L", E: "D", S: "F" };

/** Max wrong turns shown as "undo"; beyond that the user is asked to solve the cube. */
export const N_MAX_WRONG = 6;

const mod4 = (n: number) => ((n % 4) + 4) % 4;

/** "" = 1, "'" = 3, "2" / "2'" = 2 (the parser only lets these through). */
function parseAmount(sAmount: string): number {
  if (sAmount === "") return 1;
  return sAmount === "'" ? 3 : 2;
}

function rotate(frame: Record<Face, Face>, rotation: Rotation, n: number): Record<Face, Face> {
  let next = frame;
  for (let i = 0; i < mod4(n); i++) {
    const prev = next;
    next = { ...prev };
    for (const [to, from] of Object.entries(M_ROTATION_SOURCE[rotation]) as [Face, Face][]) next[to] = prev[from];
  }
  return next;
}

/** The scramble as face turns of the cube's frame, grouped by axis; null if it has a move a 3x3 cube cannot make. */
export function planScramble(sScramble: string): ScramblePlan | null {
  const aTokens = sScramble.trim().split(/\s+/).filter(Boolean);
  // frame[position] = the centre that is at that position now.
  let frame: Record<Face, Face> = { U: "U", R: "R", F: "F", D: "D", L: "L", B: "B" };
  const aGroups: Group[] = [];
  const push = (turn: FaceTurn, nToken: number) => {
    const last = aGroups.at(-1);
    if (last && M_AXIS[last.aTurns[0]!.face] === M_AXIS[turn.face]) {
      const same = last.aTurns.find((t) => t.face === turn.face);
      if (same) same.n = mod4(same.n + turn.n);
      else last.aTurns.push({ ...turn });
      last.aTurns = last.aTurns.filter((t) => t.n !== 0);
      last.nEnd = nToken + 1;
      if (last.aTurns.length === 0) aGroups.pop();
      return;
    }
    aGroups.push({ aTurns: [{ ...turn }], nFirst: nToken, nEnd: nToken + 1 });
  };
  for (const [nToken, sToken] of aTokens.entries()) {
    const match = /^([URFDLBurfdlbxyzMES])(w?)(2'|2|'|)$/.exec(sToken);
    if (!match) return null;
    const [, sBase = "", sWide, sAmount = ""] = match;
    const n = parseAmount(sAmount);
    if (sBase === "x" || sBase === "y" || sBase === "z") {
      frame = rotate(frame, sBase, n);
      continue;
    }
    const follows = M_SLICE[sBase];
    if (follows) {
      // A slice = the opposite face turned with it, its own face against it, plus the rotation of its face.
      push({ face: frame[M_OPPOSITE[follows]], n }, nToken);
      push({ face: frame[follows], n: mod4(-n) }, nToken);
      const [rotation, nSign] = M_FACE_ROTATION[follows];
      frame = rotate(frame, rotation, nSign * n);
      continue;
    }
    const bWide = sWide === "w" || sBase === sBase.toLowerCase();
    const face = sBase.toUpperCase() as Face;
    if (bWide) {
      // Xw = the opposite face turned the same way (in its own notation), plus the rotation of X.
      push({ face: frame[M_OPPOSITE[face]], n }, nToken);
      const [rotation, nSign] = M_FACE_ROTATION[face];
      frame = rotate(frame, rotation, nSign * n);
    } else {
      push({ face: frame[face], n }, nToken);
    }
  }
  const aStates = [solvedState()];
  for (const group of aGroups) {
    let state = aStates.at(-1)!;
    for (const turn of group.aTurns) state = applyFaceTurn(state, turn.face, turn.n);
    aStates.push(state);
  }
  return { aTokens, aGroups, aStates };
}

export function sameState(a: CubeState, b: CubeState): boolean {
  const same = (x: readonly number[], y: readonly number[]) => x.length === y.length && x.every((n, i) => n === y[i]);
  return (
    same(a.EDGES.pieces, b.EDGES.pieces) &&
    same(a.EDGES.orientation, b.EDGES.orientation) &&
    same(a.CORNERS.pieces, b.CORNERS.pieces) &&
    same(a.CORNERS.orientation, b.CORNERS.orientation)
  );
}

const isSolved = (state: CubeState) => sameState(state, solvedState());
const reached = (state: TrackState) => (state.goal ?? isSolved)(state.model);

export function initialTrack(): TrackState {
  return { plan: null, model: solvedState(), bKnown: false, phase: "unsynced", nGroup: 0, acc: {}, aWrong: [] };
}

/** Phase for a fresh look at the scramble: where the model stands in it, if anywhere. */
function restart(state: TrackState): TrackState {
  const base = { ...state, nGroup: 0, acc: {}, aWrong: [] };
  if (!state.bKnown) return { ...base, phase: "unsynced" };
  const plan = state.plan;
  if (!plan) return { ...base, phase: isSolved(state.model) ? "scrambling" : "unsolved" };
  const nAt = lastMatch(plan, state.model);
  if (nAt === null) return { ...base, phase: "unsolved" };
  if (nAt === plan.aGroups.length) return { ...base, nGroup: nAt, phase: "scrambled" };
  return { ...base, nGroup: nAt, phase: "scrambling" };
}

function lastMatch(plan: ScramblePlan, model: CubeState): number | null {
  for (let g = plan.aStates.length - 1; g >= 0; g--) if (sameState(plan.aStates[g]!, model)) return g;
  return null;
}

/** A new scramble to follow (null: none, only solved detection). */
export function setScramble(state: TrackState, sScramble: string | null): TrackState {
  return restart({ ...state, plan: sScramble ? planScramble(sScramble) : null });
}

/** The cube reported its state, or the user said it is solved (Reset). Only "solved" carries information. */
export function syncSolved(state: TrackState): TrackState {
  if (state.phase === "solving" || state.phase === "done") return { ...state, model: solvedState(), bKnown: true };
  return restart({ ...state, model: solvedState(), bKnown: true });
}

/** The cube reported "not solved" while the model is unknown: the user has to solve it first. */
export function syncUnsolved(state: TrackState): TrackState {
  return state.bKnown ? state : { ...state, phase: "unsynced" };
}

/** One face turn reported by the cube (n = 1 or 3). */
export function turn(state: TrackState, move: FaceTurn): { state: TrackState; event: TrackEvent } {
  const model = applyFaceTurn(state.model, move.face, mod4(move.n));
  const next: TrackState = { ...state, model };
  if (!state.bKnown) return { state: next, event: null };
  switch (state.phase) {
    case "unsynced":
    case "unsolved": {
      const fresh = restart(next);
      return { state: fresh, event: fresh.phase === "scrambled" ? { type: "scrambled" } : null };
    }
    case "scrambled":
      // Any turn after the scramble starts the solve.
      return { state: { ...next, phase: reached(next) ? "done" : "solving" }, event: { type: "start" } };
    case "solving":
      return reached(next) ? { state: { ...next, phase: "done" }, event: { type: "solved" } } : { state: next, event: null };
    case "done":
      return { state: next, event: null };
    case "scrambling":
      return followScramble(next, move);
  }
}

function followScramble(state: TrackState, move: FaceTurn): { state: TrackState; event: TrackEvent } {
  const plan = state.plan;
  // Without a scramble (one the cube cannot follow) nothing starts the solve; it is only detected as solved.
  if (!plan) {
    if (isSolved(state.model)) return { state: { ...state, phase: "scrambling" }, event: null };
    return reached(state) ? { state: { ...state, phase: "done" }, event: { type: "solved" } } : { state: { ...state, phase: "solving" }, event: null };
  }
  // The model decides first: commuting turns, slices and detours that land on a step of the scramble.
  const nAt = lastMatch(plan, state.model);
  if (nAt !== null) {
    const at = { ...state, nGroup: nAt, acc: {}, aWrong: [] };
    if (nAt === plan.aGroups.length) return { state: { ...at, phase: "scrambled" }, event: { type: "scrambled" } };
    return { state: at, event: null };
  }
  const aWrong = [...state.aWrong];
  const last = aWrong.at(-1);
  const group = plan.aGroups[state.nGroup];
  if (last && last.face === move.face) {
    const n = mod4(last.n + move.n);
    if (n === 0) aWrong.pop();
    else aWrong[aWrong.length - 1] = { face: last.face, n };
  } else if (aWrong.length === 0 && group?.aTurns.some((t) => t.face === move.face)) {
    return { state: { ...state, acc: { ...state.acc, [move.face]: mod4((state.acc[move.face] ?? 0) + move.n) } }, event: null };
  } else {
    aWrong.push({ face: move.face, n: mod4(move.n) });
  }
  return { state: { ...state, aWrong, phase: aWrong.length > N_MAX_WRONG ? "unsolved" : "scrambling" }, event: null };
}

export function formatTurn(turn: FaceTurn): string {
  const n = mod4(turn.n);
  return turn.face + (n === 2 ? "2" : n === 3 ? "'" : "");
}

interface TrackToken {
  s: string;
  status: "done" | "next" | "todo";
}

/** What the scramble bar shows while tracking. */
export interface TrackView {
  phase: TrackPhase;
  aTokens: TrackToken[];
  /** Turns that undo the wrong ones, in order ("" when none). */
  sUndo: string;
  /** What is left of a group the user has started (e.g. "R" after R' of an R2), or null. */
  sRest: string | null;
}

export function trackView(state: TrackState): TrackView {
  const plan = state.plan;
  const sUndo = [...state.aWrong]
    .reverse()
    .map((t) => formatTurn({ face: t.face, n: -t.n }))
    .join(" ");
  if (!plan) return { phase: state.phase, aTokens: [], sUndo, sRest: null };
  const bAllDone = state.phase === "scrambled" || state.phase === "solving" || state.phase === "done";
  const group = plan.aGroups[state.nGroup];
  const aTokens = plan.aTokens.map((s, i): TrackToken => {
    if (bAllDone) return { s, status: "done" };
    if (state.phase !== "scrambling" || !group) return { s, status: "todo" };
    if (i < group.nFirst) return { s, status: "done" };
    return { s, status: i < group.nEnd ? "next" : "todo" };
  });
  let sRest: string | null = null;
  if (group && state.phase === "scrambling" && Object.values(state.acc).some((n) => n !== 0)) {
    sRest = group.aTurns
      .map((t) => ({ face: t.face, n: mod4(t.n - (state.acc[t.face] ?? 0)) }))
      .filter((t) => t.n !== 0)
      .map(formatTurn)
      .join(" ");
  }
  return { phase: state.phase, aTokens, sUndo, sRest };
}

export function parseCubeMove(sMove: string): FaceTurn | null {
  const match = /^([URFDLB])(2|'|)$/.exec(sMove.trim());
  if (!match) return null;
  const face = match[1] as Face;
  return { face, n: match[2] === "'" ? 3 : match[2] === "2" ? 2 : 1 };
}
