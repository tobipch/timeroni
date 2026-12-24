/**
 * Square-1 scramble types (user picks from csTimer's list; own code and own solver). cubing.js has no
 * Square-1 solver for given states (its generic search hangs on deep ones), so this file has a small
 * two-phase solver in the twist metric (slashes counted, turns free):
 *
 * - The puzzle is 24 units of 30 degrees, as cubing.js: top 0-11, bottom 12-23. (a, b) turns the top
 *   by a units (new[i] = old[i - a]) and the bottom by b; "/" swaps units 6-11 with 12-17 and flips the
 *   middle layer; it is only allowed when no corner crosses the cut (between 11|0, 5|6, 23|12, 17|18).
 *   Solved: top corners on 0-1, 3-4, 6-7, 9-10, bottom edges on 12, 15, 18, 21 (checked against
 *   cubing.js scrambles).
 * - Phase 1 brings the shape to the square "frame" (solved turned by (1, 0), where "/" keeps both
 *   layers square) with the right permutation parity. The parity is the parity of the 16 pieces read
 *   top then bottom in unit order; a turn and a slash change it by an amount that depends on the shape
 *   only, so (top shape, bottom shape, parity) has an exact distance table (built once).
 * - Phase 2 solves the frame: 8 corner slots and 8 edge slots with the same geometry (turns cycle the
 *   four slots of a layer, "/" swaps slots 2, 3 with 4, 5), one distance table for a permutation and the
 *   middle, used for corners and edges (IDA*).
 */
export const A_SQUARE1_TYPES = ["sq1csp", "sq1pll"] as const;
export type Square1TypeId = (typeof A_SQUARE1_TYPES)[number];

/** Piece in each unit (corners fill two neighbouring units) and the middle layer (0 = solved). */
export interface Square1State {
  aUnits: number[];
  nMiddle: number;
}

type Move = { a: number; b: number } | "/";

const A_TOP_CORNERS = [0, 3, 6, 9];
const A_BOTTOM_EDGES = [12, 15, 18, 21];

export function solvedSquare1(): Square1State {
  const aUnits = new Array<number>(24).fill(-1);
  let nId = 0;
  // Piece ids in reading order (unit order, top then bottom), so the solved reading parity is even.
  for (let u = 0; u < 24; u++) {
    if (aUnits[u] !== -1) continue;
    aUnits[u] = nId;
    if (A_TOP_CORNERS.includes(u) || (u >= 12 && !A_BOTTOM_EDGES.includes(u))) aUnits[u + 1] = nId;
    nId++;
  }
  return { aUnits, nMiddle: 0 };
}

const nPrev = (u: number) => (u < 12 ? (u + 11) % 12 : 12 + ((u - 1) % 12));
const bStart = (aUnits: readonly number[], u: number) => aUnits[u] !== aUnits[nPrev(u)];

function turnSquare1(state: Square1State, a: number, b: number): Square1State {
  const aUnits = state.aUnits.map((_, u) => (u < 12 ? (state.aUnits[(((u - a) % 12) + 12) % 12] as number) : (state.aUnits[12 + ((((u - 12 - b) % 12) + 12) % 12)] as number)));
  return { aUnits, nMiddle: state.nMiddle };
}

const bSlashLegal = (s: Square1State) => [0, 6, 12, 18].every((u) => bStart(s.aUnits, u));

function slashSquare1(state: Square1State): Square1State {
  const aUnits = state.aUnits.map((n, u) => (u >= 6 && u < 12 ? (state.aUnits[u + 6] as number) : u >= 12 && u < 18 ? (state.aUnits[u - 6] as number) : n));
  return { aUnits, nMiddle: 1 - state.nMiddle };
}

function parity(aSeq: readonly number[]): number {
  let n = 0;
  for (let i = 0; i < aSeq.length; i++) for (let j = i + 1; j < aSeq.length; j++) if ((aSeq[i] as number) > (aSeq[j] as number)) n++;
  return n % 2;
}

/** Shape key: piece starts of the top (12 bits) and bottom (12 bits) and the reading parity. */
function shapeKey(state: Square1State): number {
  let nTop = 0;
  let nBottom = 0;
  const aRead: number[] = [];
  for (let u = 0; u < 24; u++) {
    if (!bStart(state.aUnits, u)) continue;
    aRead.push(state.aUnits[u] as number);
    if (u < 12) nTop |= 1 << u;
    else nBottom |= 1 << (u - 12);
  }
  return (nTop << 13) | (nBottom << 1) | parity(aRead);
}

const popcount = (n: number) => {
  let c = 0;
  for (let m = n; m; m &= m - 1) c++;
  return c;
};
const rotMask = (m: number) => ((m << 1) | (m >> 11)) & 0xfff;

/** A turn of one unit on a shape key (piece starting at the last unit becomes the first). */
function keyTurnTop(k: number): number {
  const nTop = k >> 13;
  const p = (k & 1) ^ (nTop & 0x800 ? (popcount(nTop) - 1) & 1 : 0);
  return (rotMask(nTop) << 13) | (k & 0x1ffe & ~1) | p;
}
function keyTurnBottom(k: number): number {
  const nBottom = (k >> 1) & 0xfff;
  const p = (k & 1) ^ (nBottom & 0x800 ? (popcount(nBottom) - 1) & 1 : 0);
  return (k & ~0x1fff) | (rotMask(nBottom) << 1) | p;
}
function keySlash(k: number): number | null {
  const nTop = k >> 13;
  const nBottom = (k >> 1) & 0xfff;
  if (!(nTop & 1) || !(nTop & 0x40) || !(nBottom & 1) || !(nBottom & 0x40)) return null;
  const p = (k & 1) ^ ((popcount(nTop >> 6) * popcount(nBottom & 0x3f)) & 1);
  const nNewTop = (nTop & 0x3f) | ((nBottom & 0x3f) << 6);
  const nNewBottom = (nTop >> 6) | (nBottom & 0xfc0);
  return (nNewTop << 13) | (nNewBottom << 1) | p;
}
/** All 144 turns of a key, with their (a, b). */
function keyTurns(k: number): { k: number; a: number; b: number }[] {
  const aOut: { k: number; a: number; b: number }[] = [];
  let kTop = k;
  for (let a = 0; a < 12; a++) {
    let kBoth = kTop;
    for (let b = 0; b < 12; b++) {
      aOut.push({ k: kBoth, a, b });
      kBoth = keyTurnBottom(kBoth);
    }
    kTop = keyTurnTop(kTop);
  }
  return aOut;
}

const A_SQUARE_MASKS = [0, 1, 2].map((t) => [0, 3, 6, 9].reduce((m, u) => m | (1 << (u + t)) | (1 << (u + ((t + 2) % 3))), 0));
const bSquareKey = (k: number) => A_SQUARE_MASKS.includes(k >> 13) && A_SQUARE_MASKS.includes((k >> 1) & 0xfff);

let mPhase1: Map<number, number> | null = null;

/**
 * Slashes from each shape key to a square-square key that phase 2 can solve (turns free); built once.
 * Level 0 is every key reachable from solved without leaving the square shape.
 */
function phase1Table(): Map<number, number> {
  if (mPhase1) return mPhase1;
  const m = new Map<number, number>();
  const aStack = [shapeKey(solvedSquare1())];
  m.set(aStack[0] as number, 0);
  while (aStack.length > 0) {
    const k = aStack.pop() as number;
    for (const kNext of [keyTurnTop(k), keyTurnBottom(k), keySlash(k)]) {
      if (kNext === null || !bSquareKey(kNext) || m.has(kNext)) continue;
      m.set(kNext, 0);
      aStack.push(kNext);
    }
  }
  let aLevel = [...m.keys()];
  for (let nDepth = 1; aLevel.length > 0; nDepth++) {
    const aNext: number[] = [];
    for (const k of aLevel) {
      const kSlashed = keySlash(k);
      if (kSlashed === null) continue;
      for (const t of keyTurns(kSlashed)) {
        if (m.has(t.k)) continue;
        m.set(t.k, nDepth);
        aNext.push(t.k);
      }
    }
    aLevel = aNext;
  }
  mPhase1 = m;
  return m;
}

/** Phase 1: turns and slashes that bring the state to a square shape phase 2 can solve. */
function solvePhase1(state: Square1State, rand: () => number): { aMoves: Move[]; state: Square1State } {
  const m = phase1Table();
  const aMoves: Move[] = [];
  let current = state;
  for (;;) {
    const nDist = m.get(shapeKey(current));
    if (nDist === undefined) throw new Error("Square-1 state not reachable");
    const aTurns = keyTurns(shapeKey(current));
    if (nDist === 0) {
      // Already square: the turn that keeps it square (a key of level 0 is square only at some turns).
      const t = aTurns.find((x) => m.get(x.k) === 0 && bSquareKey(x.k)) as (typeof aTurns)[number];
      aMoves.push({ a: t.a, b: t.b });
      return { aMoves, state: turnSquare1(current, t.a, t.b) };
    }
    // A random one of the shortest ways, so scrambles of similar states do not share their moves.
    const aGood = aTurns.filter((x) => {
      const kSlashed = keySlash(x.k);
      return kSlashed !== null && m.get(kSlashed) === nDist - 1;
    });
    const t = aGood[Math.floor(rand() * aGood.length)] as (typeof aTurns)[number];
    aMoves.push({ a: t.a, b: t.b }, "/");
    current = slashSquare1(turnSquare1(current, t.a, t.b));
  }
}

/*
 * Phase 2: square shape. Each layer has an offset t (top) / s (bottom) in 0..2: corners start at units
 * = t mod 3, edges at t + 2 mod 3. Pieces sit in places floor(unit / 3) (top 0-3, bottom 4-7). Turning a
 * layer one unit adds 1 to its offset; corners move one place on when the offset was 2, edges when it
 * was 0. "/" needs t = s in {0, 1} and swaps places 2, 3 with 4, 5 (corners and edges alike). Solved:
 * t = 0, s = 1.
 */
const N_PERMS = 40320;
function permIndex(a: readonly number[]): number {
  let n = 0;
  for (let i = 0; i < 8; i++) {
    let c = 0;
    for (let j = i + 1; j < 8; j++) if ((a[j] as number) < (a[i] as number)) c++;
    n = n * (8 - i) + c;
  }
  return n;
}
function permFromIndex(nIndex: number): number[] {
  const aCodes = new Array<number>(8).fill(0);
  let n = nIndex;
  for (let i = 7; i >= 0; i--) {
    aCodes[i] = n % (8 - i);
    n = Math.floor(n / (8 - i));
  }
  const aLeft = [0, 1, 2, 3, 4, 5, 6, 7];
  return aCodes.map((c) => aLeft.splice(c, 1)[0] as number);
}

interface Phase2Tables {
  aTop: Uint16Array;
  aBottom: Uint16Array;
  aSlash: Uint16Array;
  /** Slashes to solved (turns free) for corners / edges: ((perm * 3 + t) * 3 + s) * 2 + middle. */
  aCornerDist: Int8Array;
  aEdgeDist: Int8Array;
}
let tables2: Phase2Tables | null = null;

/** A one-unit turn of the top (bTop) or bottom: new offset and the perm (pieces move when nCycleAt). */
function turnCoord(t: Phase2Tables, nPerm: number, nOffset: number, bTop: boolean, nCycleAt: number): number {
  return nOffset === nCycleAt ? ((bTop ? t.aTop : t.aBottom)[nPerm] as number) : nPerm;
}

function distTable(t: Phase2Tables, nCycleAt: number): Int8Array {
  const aDist = new Int8Array(N_PERMS * 18).fill(-1);
  const key = (p: number, tt: number, s: number, m: number) => ((p * 3 + tt) * 3 + s) * 2 + m;
  // Closure under the free turns, all at nDepth.
  const close = (aSeeds: number[], nDepth: number): number[] => {
    const aOut: number[] = [];
    const aStack = aSeeds.filter((k) => {
      if (aDist[k] !== -1) return false;
      aDist[k] = nDepth;
      return true;
    });
    while (aStack.length > 0) {
      const k = aStack.pop() as number;
      aOut.push(k);
      const m = k & 1;
      const s = (k >> 1) % 3;
      const tt = Math.floor((k >> 1) / 3) % 3;
      const p = Math.floor((k >> 1) / 9);
      for (const kNext of [key(turnCoord(t, p, tt, true, nCycleAt), (tt + 1) % 3, s, m), key(turnCoord(t, p, s, false, nCycleAt), tt, (s + 1) % 3, m)]) {
        if (aDist[kNext] !== -1) continue;
        aDist[kNext] = nDepth;
        aStack.push(kNext);
      }
    }
    return aOut;
  };
  let aLevel = close([key(0, 0, 1, 0)], 0);
  for (let nDepth = 1; aLevel.length > 0; nDepth++) {
    const aSeeds: number[] = [];
    for (const k of aLevel) {
      const s = (k >> 1) % 3;
      const tt = Math.floor((k >> 1) / 3) % 3;
      if (tt !== s || tt === 2) continue;
      aSeeds.push(key(t.aSlash[Math.floor((k >> 1) / 9)] as number, tt, s, 1 - (k & 1)));
    }
    aLevel = close(aSeeds, nDepth);
  }
  return aDist;
}

function phase2Tables(): Phase2Tables {
  if (tables2) return tables2;
  const aTop = new Uint16Array(N_PERMS);
  const aBottom = new Uint16Array(N_PERMS);
  const aSlash = new Uint16Array(N_PERMS);
  const move = (a: readonly number[], aFrom: readonly number[]) => aFrom.map((j) => a[j] as number);
  for (let i = 0; i < N_PERMS; i++) {
    const a = permFromIndex(i);
    // new[place] = old[aFrom[place]]: turning a layer moves place j to j + 1.
    aTop[i] = permIndex(move(a, [3, 0, 1, 2, 4, 5, 6, 7]));
    aBottom[i] = permIndex(move(a, [0, 1, 2, 3, 7, 4, 5, 6]));
    aSlash[i] = permIndex(move(a, [0, 1, 4, 5, 2, 3, 6, 7]));
  }
  const t: Phase2Tables = { aTop, aBottom, aSlash, aCornerDist: new Int8Array(0), aEdgeDist: new Int8Array(0) };
  t.aCornerDist = distTable(t, 2);
  t.aEdgeDist = distTable(t, 0);
  tables2 = t;
  return t;
}

interface Coord {
  c: number;
  e: number;
  t: number;
  s: number;
  m: number;
}

/** Square-shape coordinates: which home place's piece sits in each place, offsets, middle. */
function squareCoordinates(state: Square1State): Coord {
  const solved = solvedSquare1();
  const nTop = [0, 1, 2].find((t) => state.aUnits[t] !== state.aUnits[nPrev(t)] && state.aUnits[t] === state.aUnits[t + 1]) as number;
  const nBottom = [0, 1, 2].find((s) => state.aUnits[12 + s] !== state.aUnits[nPrev(12 + s)] && state.aUnits[12 + s] === state.aUnits[13 + s]) as number;
  const cornerUnits = (t: number, s: number) => [0, 1, 2, 3].map((j) => 3 * j + t).concat([0, 1, 2, 3].map((j) => 12 + 3 * j + s));
  const edgeUnits = (t: number, s: number) => cornerUnits((t + 2) % 3, (s + 2) % 3);
  const places = (aUnits: number[], aHome: number[]) => aUnits.map((u) => aHome.findIndex((v) => solved.aUnits[v] === state.aUnits[u]));
  return {
    c: permIndex(places(cornerUnits(nTop, nBottom), cornerUnits(0, 1))),
    e: permIndex(places(edgeUnits(nTop, nBottom), edgeUnits(0, 1))),
    t: nTop,
    s: nBottom,
    m: state.nMiddle,
  };
}

/** Phase 2: IDA*; a step is a turn to a slashable alignment and "/", then a final turn. Null when the node budget runs out. */
function solvePhase2(state: Square1State, nBudget: number): Move[] | null {
  const t = phase2Tables();
  const start = squareCoordinates(state);
  const aPath: Move[] = [];
  const h = (x: Coord) => {
    const nOff = (x.t * 3 + x.s) * 2 + x.m;
    return Math.max(t.aCornerDist[x.c * 18 + nOff] as number, t.aEdgeDist[x.e * 18 + nOff] as number);
  };
  /** All 144 turns of a coordinate, with their unit amounts. */
  const turns = (x: Coord) => {
    const aOut: { x: Coord; a: number; b: number }[] = [];
    let top = x;
    for (let a = 0; a < 12; a++) {
      let both = top;
      for (let b = 0; b < 12; b++) {
        aOut.push({ x: both, a, b });
        both = { ...both, c: turnCoord(t, both.c, both.s, false, 2), e: turnCoord(t, both.e, both.s, false, 0), s: (both.s + 1) % 3 };
      }
      top = { ...top, c: turnCoord(t, top.c, top.t, true, 2), e: turnCoord(t, top.e, top.t, true, 0), t: (top.t + 1) % 3 };
    }
    return aOut;
  };
  let nNodes = 0;
  const search = (x: Coord, nLeft: number, bFirst: boolean): boolean => {
    if (++nNodes > nBudget || h(x) > nLeft) return false;
    const aTurns = turns(x);
    if (nLeft === 0) {
      const done = aTurns.find((y) => y.x.c === 0 && y.x.e === 0 && y.x.t === 0 && y.x.s === 1 && y.x.m === 0);
      if (!done) return false;
      aPath.push({ a: done.a, b: done.b });
      return true;
    }
    for (const y of aTurns) {
      if (y.x.t !== y.x.s || y.x.t === 2 || (!bFirst && y.a === 0 && y.b === 0)) continue;
      const next = { c: t.aSlash[y.x.c] as number, e: t.aSlash[y.x.e] as number, t: y.x.t, s: y.x.s, m: 1 - y.x.m };
      aPath.push({ a: y.a, b: y.b }, "/");
      if (search(next, nLeft - 1, false)) return true;
      aPath.length -= 2;
    }
    return false;
  };
  for (let nDepth = h(start); nNodes <= nBudget; nDepth++) {
    if (search(start, nDepth, true)) return aPath;
  }
  return null;
}

/** Phase-2 start up to turns (turns are free there), to skip starts already tried. */
function squareKey(state: Square1State): string {
  let sBest = "";
  for (let a = 0; a < 12; a++) {
    for (let b = 0; b < 12; b++) {
      const turned = turnSquare1(state, a, b);
      const x = squareCoordinates(turned);
      if (x.t !== 0 || x.s !== 1) continue;
      const sKey = `${x.c},${x.e},${x.m}`;
      if (sBest === "" || sKey < sBest) sBest = sKey;
    }
  }
  return sBest;
}

/** Two slices with nothing turned between them would cancel. */
function bHasIdleSlices(aMoves: readonly Move[]): boolean {
  let nA = 0;
  let nB = 0;
  let bAfterSlice = false;
  for (const move of aMoves) {
    if (move === "/") {
      if (bAfterSlice && nA % 12 === 0 && nB % 12 === 0) return true;
      bAfterSlice = true;
      nA = 0;
      nB = 0;
    } else {
      nA += move.a;
      nB += move.b;
    }
  }
  return false;
}

/**
 * Moves that solve the state. Phase 2 is slow for some square states (millions of nodes), so, as
 * sq12phase does by trying many phase-1 solutions, each attempt gets a node budget, and a failed attempt
 * is followed by one that starts with 1-3 random turns and slashes (a different square state for phase
 * 2; starts already tried are skipped). The budget grows every 20 attempts, so every state ends. With
 * bDetour the first attempt starts with random turns too, out of the cube shape (scrambles of Alg Trainer
 * cases). Ways with two slices that cancel are not taken.
 */
function solveSquare1(state: Square1State, rand: () => number = Math.random, bDetour = false): Move[] {
  const tried = new Set<string>();
  for (let nAttempt = 0; ; nAttempt++) {
    const aPrefix: Move[] = [];
    let start = state;
    for (let n = bDetour ? 2 + Math.floor(rand() * 2) : nAttempt === 0 ? 0 : 1 + Math.floor(rand() * 3); n > 0; n--) {
      const aLegal: { a: number; b: number }[] = [];
      for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) if ((a || b) && bSlashLegal(turnSquare1(start, a, b))) aLegal.push({ a, b });
      const turn = aLegal[Math.floor(rand() * aLegal.length)] as { a: number; b: number };
      aPrefix.push(turn, "/");
      start = slashSquare1(turnSquare1(start, turn.a, turn.b));
    }
    const p1 = solvePhase1(start, rand);
    if (bDetour && !p1.aMoves.includes("/")) continue;
    const sKey = squareKey(p1.state);
    if (tried.has(sKey) && nAttempt < 1000) continue;
    tried.add(sKey);
    const aPhase2 = solvePhase2(p1.state, 100_000 * (1 + Math.floor(nAttempt / 20)));
    if (!aPhase2) continue;
    const aMoves = [...aPrefix, ...p1.aMoves, ...aPhase2];
    if (!bHasIdleSlices(aMoves)) return aMoves;
  }
}

/** "(a, b) / (a, b) /": turns merged, (0, 0) dropped, amounts in -5 .. 6. */
function formatSquare1(aMoves: readonly Move[]): string {
  const aOut: string[] = [];
  let a = 0;
  let b = 0;
  const norm = (n: number) => ((((n + 5) % 12) + 12) % 12) - 5;
  const flush = () => {
    if (norm(a) !== 0 || norm(b) !== 0) aOut.push(`(${norm(a)}, ${norm(b)})`);
    a = 0;
    b = 0;
  };
  for (const move of aMoves) {
    if (move === "/") {
      flush();
      aOut.push("/");
    } else {
      a += move.a;
      b += move.b;
    }
  }
  flush();
  return aOut.join(" ");
}

function invertSquare1(aMoves: readonly Move[]): Move[] {
  return [...aMoves].reverse().map((m) => (m === "/" ? m : { a: -m.a, b: -m.b }));
}

/** Applies "(a, b) / ..." notation; throws on an illegal slash. */
export function applySquare1(state: Square1State, sAlg: string): Square1State {
  let current = state;
  for (const sToken of sAlg.match(/\(\s*-?\d+\s*,\s*-?\d+\s*\)|\//g) ?? []) {
    if (sToken === "/") {
      if (!bSlashLegal(current)) throw new Error("Illegal Square-1 slash");
      current = slashSquare1(current);
    } else {
      const [a, b] = sToken.slice(1, -1).split(",").map(Number) as [number, number];
      current = turnSquare1(current, a, b);
    }
  }
  return current;
}

const bSameState = (x: Square1State, y: Square1State) => x.nMiddle === y.nMiddle && x.aUnits.every((n, i) => n === y.aUnits[i]);

function shuffle<T>(a: T[], rand: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

/** Layer shapes as piece-size sequences (2 = corner, 1 = edge) summing to 12, up to turning. */
function layerShapes(): number[][] {
  const aOut: number[][] = [];
  const seen = new Set<string>();
  const build = (a: number[], n: number) => {
    if (n === 12) {
      const aRots = a.map((_, i) => [...a.slice(i), ...a.slice(0, i)].join(""));
      if (aRots.some((s) => seen.has(s))) return;
      seen.add(a.join(""));
      aOut.push([...a]);
      return;
    }
    for (const nSize of [1, 2]) if (n + nSize <= 12) build([...a, nSize], n + nSize);
  };
  build([], 0);
  return aOut;
}

/** Whole-puzzle shapes: a top and a bottom layer with 8 corners and 8 edges together. */
let aShapes: [number[], number[]][] | null = null;
function puzzleShapes(): [number[], number[]][] {
  if (aShapes) return aShapes;
  const aLayers = layerShapes();
  const nCorners = (a: number[]) => a.filter((n) => n === 2).length;
  aShapes = aLayers.flatMap((top) => aLayers.filter((bottom) => nCorners(top) + nCorners(bottom) === 8).map((bottom) => [top, bottom] as [number[], number[]]));
  return aShapes;
}

/**
 * CSP: a shape chosen uniformly (rare shapes as often as common ones), pieces and middle random.
 * PLL: cube shape, bottom and middle solved, the top's corners and edges permuted at random (parity
 * included), top turned at random by quarters.
 */
export function randomSquare1State(sId: Square1TypeId, rand: () => number = Math.random): Square1State {
  const solved = solvedSquare1();
  for (;;) {
    let state: Square1State;
    if (sId === "sq1pll") {
      const aCorners = shuffle([0, 3, 6, 9].map((u) => solved.aUnits[u] as number), rand);
      const aEdges = shuffle([2, 5, 8, 11].map((u) => solved.aUnits[u] as number), rand);
      const aUnits = [...solved.aUnits];
      [0, 3, 6, 9].forEach((u, i) => (aUnits[u] = aUnits[u + 1] = aCorners[i] as number));
      [2, 5, 8, 11].forEach((u, i) => (aUnits[u] = aEdges[i] as number));
      state = turnSquare1({ aUnits, nMiddle: 0 }, 3 * Math.floor(rand() * 4), 0);
    } else {
      const aAll = puzzleShapes();
      const [top, bottom] = aAll[Math.floor(rand() * aAll.length)] as [number[], number[]];
      const aCornerIds = shuffle([0, 3, 6, 9, 13, 16, 19, 22].map((u) => solved.aUnits[u] as number), rand);
      const aEdgeIds = shuffle([2, 5, 8, 11, 12, 15, 18, 21].map((u) => solved.aUnits[u] as number), rand);
      const aUnits: number[] = [];
      for (const nSize of [...top, ...bottom]) {
        if (nSize === 2) {
          const n = aCornerIds.pop() as number;
          aUnits.push(n, n);
        } else aUnits.push(aEdgeIds.pop() as number);
      }
      state = turnSquare1({ aUnits, nMiddle: Math.floor(rand() * 2) }, Math.floor(rand() * 12), Math.floor(rand() * 12));
    }
    if (!bSameState(state, solved)) return state;
  }
}

/** A scramble for a type: the inverted solution of a random state of it. */
export function square1Scramble(sId: Square1TypeId, rand: () => number = Math.random): string {
  return formatSquare1(invertSquare1(solveSquare1(randomSquare1State(sId, rand), rand)));
}

/**
 * A scramble for the case that sSetup makes on a solved puzzle (Alg Trainer). It goes through other shapes, so
 * it looks like any scramble and does not show the algorithm backwards.
 */
export function square1CaseScramble(sSetup: string, rand: () => number = Math.random): string {
  return formatSquare1(invertSquare1(solveSquare1(applySquare1(solvedSquare1(), sSetup), rand, true)));
}
