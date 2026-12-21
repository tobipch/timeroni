/**
 * Big-cube method types for 5x5x5, 6x6x6 and 7x7x7 (user request): scrambles that leave the pieces a step of
 * Yau, Redux or Hoya starts from solved, in WCA notation (R, Uw, 3Dw). No browser-sized solver exists for
 * whole big-cube states, so:
 * - Yau cross edges (white and yellow centers): random outer turns and wide U / D turns, which never touch
 *   the U and D centers.
 * - Redux edges and Yau last 8 edges: a guided walk, then a search that solves what has to be solved.
 *   The walk uses outer U / D turns, wide U / D turns (Uw, 3Dw), half turns of the side faces, quarter turns
 *   of side faces whose center is one colour, and triggers P X P' (P a quarter turn of a side face, X a U or
 *   D turn: P' turns P's center back, X touches no side center). With these moves every side center stays
 *   made of whole rows of one colour each (a half turn only mirrors the rows), so the centers are a small
 *   puzzle of their own: rows of 4 side faces, which IDA* solves exactly (pruning tables per pair of rows a
 *   half turn swaps). Each step of the walk is the best of several random candidates on a model of all edge
 *   pieces (fewest pairs of pieces on one edge still alike per turn, neighbours or not), so about 50-75 turns
 *   mix the edges as much as a random state. L8E keeps the white cross edges whole: they never sit in a vertical (E-layer) slot while a
 *   wide turn runs, so after the centers they are solved like a 3x3 cross (table of all cross states).
 *   The center search also gives each wing orbit a random parity (the last-two-edges parity of a random
 *   state; a center-keeping flip after it when that search runs long), and 8 random outer turns at the end
 *   bring the places of single pieces to a random state's statistics.
 * - Hoya cross edges: Rw F Rw' (and its mirrors) swaps strips between the F and D centers only, so the white
 *   (U), orange (L), red (R) and blue (B) centers stay.
 * tests/unit/bigCubeMethods.test.ts checks the kept pieces on an NxN sticker model and on cubing.js, and how
 * well the rest mixes (single stickers, neighbouring wings that still look paired).
 */
export const A_BIG_METHOD_TYPES = ["yaul8e", "yaucross", "redges", "hoyacross"] as const;
export type BigMethodTypeId = (typeof A_BIG_METHOD_TYPES)[number];

type Face = "U" | "D" | "R" | "L" | "F" | "B";
type Vec = readonly [number, number, number];
/** A turn: face, layers from that face (1 = outer only, 2 = Rw, 3 = 3Rw) and quarter turns (1, 2, 3). */
interface Move {
  sFace: Face;
  nDepth: number;
  k: number;
}

const A_FACES: readonly Face[] = ["U", "D", "R", "L", "F", "B"];
/** Side faces in the order a U turn carries their rows: F to L to B to R. */
const A_SIDES: readonly Face[] = ["F", "L", "B", "R"];
const M_AXIS: Record<Face, number> = { U: 1, D: 1, R: 0, L: 0, F: 2, B: 2 };
const M_SIGN: Record<Face, 1 | -1> = { U: 1, D: -1, R: 1, L: -1, F: 1, B: -1 };

const randInt = (n: number, rand: () => number) => Math.floor(rand() * n);
const pick = <T>(a: readonly T[], rand: () => number): T => a[randInt(a.length, rand)] as T;
const power = (rand: () => number) => 1 + randInt(3, rand);
const inverse = (m: Move): Move => ({ ...m, k: 4 - m.k });

/** Wide depths of WCA scrambles: Rw on 5x5, up to 3Rw on 6x6 and 7x7. */
const wideDepths = (nSize: number) => Array.from({ length: Math.floor(nSize / 2) - 1 }, (_, i) => i + 2);

const bSameBlock = (a: Move, b: Move) => a.sFace === b.sFace && a.nDepth === b.nDepth;

/**
 * Moves after merging turns of the same layers within each run of turns on one axis (user report: "Dw Uw
 * Dw" on 7x7). Turns on one axis commute, so in such a run every layer block (U, Uw, 3Uw, D, Dw, 3Dw) turns
 * at most once: R R -> R2, Dw Uw Dw -> Dw2 Uw, R L R' -> L. On cubes up to 7x7 the blocks of a run are then
 * independent (no shorter way to write it).
 */
function merged(aMoves: readonly Move[]): Move[] {
  const aOut: Move[] = [];
  for (const m of aMoves) {
    let i = aOut.length - 1;
    while (i >= 0 && M_AXIS[(aOut[i] as Move).sFace] === M_AXIS[m.sFace] && !bSameBlock(aOut[i] as Move, m)) i--;
    const same = i >= 0 && bSameBlock(aOut[i] as Move, m) ? (aOut[i] as Move) : null;
    if (!same) aOut.push({ ...m });
    else {
      same.k = (same.k + m.k) % 4;
      if (same.k === 0) aOut.splice(i, 1);
    }
  }
  return aOut;
}

const notation = (m: Move) => `${m.nDepth > 2 ? m.nDepth : ""}${m.sFace}${m.nDepth > 1 ? "w" : ""}${["", "", "2", "'"][m.k] as string}`;

/** A random outer or wide turn, not on the face of the previous turn. */
function freeTurn(aFaces: readonly Face[], aDepths: readonly number[], prev: Move | undefined, rand: () => number): Move {
  for (;;) {
    const sFace = pick(aFaces, rand);
    if (prev && prev.sFace === sFace) continue;
    return { sFace, nDepth: pick(aDepths, rand), k: power(rand) };
  }
}

/* ---------- Side centers as rows ---------- */

/**
 * Labels (colour = index into A_SIDES) of the center rows 2..N-1 of the four side faces, face by face. A wide
 * U / D turn carries rows to the next face, a half turn mirrors a face's rows; nothing else moves them.
 */
type Rows = number[];
const solvedRows = (nSize: number): Rows => A_SIDES.flatMap((_, f) => Array.from({ length: nSize - 2 }, () => f));

function turnRows(rows: Rows, nSize: number, m: Move): Rows {
  const nRows = nSize - 2;
  const out = [...rows];
  if (m.sFace === "U" || m.sFace === "D") {
    if (m.nDepth < 2) return out;
    // Rows (counted from 1 at U) the wide turn holds, and how many faces it carries them (U direction).
    const nFrom = m.sFace === "U" ? 2 : nSize - m.nDepth + 1;
    const nTo = m.sFace === "U" ? m.nDepth : nSize - 1;
    const nShift = m.sFace === "U" ? m.k : 4 - m.k;
    for (let r = nFrom; r <= nTo; r++)
      for (let f = 0; f < 4; f++) out[((f + nShift) % 4) * nRows + r - 2] = rows[f * nRows + r - 2] as number;
    return out;
  }
  if (m.k !== 2) return out;
  const f = A_SIDES.indexOf(m.sFace);
  for (let r = 2; r <= nSize - 1; r++) out[f * nRows + r - 2] = rows[f * nRows + (nSize + 1 - r) - 2] as number;
  return out;
}

function oneColour(rows: Rows, nSize: number, sFace: Face): boolean {
  const nRows = nSize - 2;
  const f = A_SIDES.indexOf(sFace);
  const a = rows.slice(f * nRows, (f + 1) * nRows);
  return a.every((v) => v === a[0]);
}

/** Moves of the center search: wide U / D turns and side half turns. */
const centerMoves = (nSize: number): Move[] => [
  ...wideDepths(nSize).flatMap((nDepth) => (["U", "D"] as const).flatMap((sFace) => [1, 2, 3].map((k) => ({ sFace, nDepth, k })))),
  ...A_SIDES.map((sFace) => ({ sFace, nDepth: 1, k: 2 })),
];

/** Pairs of rows a half turn swaps (2 and N-1, 3 and N-2, ...); the middle row of odd cubes never moves. */
const rowPairs = (nSize: number) => Array.from({ length: Math.floor((nSize - 2) / 2) }, (_, i) => [i + 2, nSize - 1 - i] as const);

/** Index of one pair's 8 labels (base 4). */
function pairKey(rows: Rows, nSize: number, pair: readonly [number, number]): number {
  const nRows = nSize - 2;
  let n = 0;
  for (let f = 0; f < 4; f++) for (const r of pair) n = n * 4 + (rows[f * nRows + r - 2] as number);
  return n;
}

const M_PRUNE = new Map<number, Uint8Array[]>();
/**
 * Distance tables per row pair and the parity of its wing orbit (index pair key * 2 + parity; the other rows
 * ignored), by breadth-first search from solved. Every turn that flips orbit i moves a row of pair i.
 */
function pruneTables(nSize: number): Uint8Array[] {
  const cached = M_PRUNE.get(nSize);
  if (cached) return cached;
  const aMoves = centerMoves(nSize);
  const aTables = rowPairs(nSize).map((pair, i) => {
    const table = new Uint8Array(2 * 4 ** 8).fill(255);
    let aFront = [{ rows: solvedRows(nSize), nBit: 0 }];
    table[pairKey(solvedRows(nSize), nSize, pair) * 2] = 0;
    for (let nDist = 1; aFront.length; nDist++) {
      const aNext: typeof aFront = [];
      for (const { rows, nBit } of aFront)
        for (const m of aMoves) {
          const next = turnRows(rows, nSize, m);
          const nNextBit = nBit ^ ((wingParityFlips(m) >> i) & 1);
          const nKey = pairKey(next, nSize, pair) * 2 + nNextBit;
          if (table[nKey] !== 255) continue;
          table[nKey] = nDist;
          aNext.push({ rows: next, nBit: nNextBit });
        }
      aFront = aNext;
    }
    return table;
  });
  M_PRUNE.set(nSize, aTables);
  return aTables;
}

/** Search nodes the center solution may spend on a parity target before it falls back to the flip. */
const N_PARITY_BUDGET = 20_000;

/**
 * Shortest move sequence (IDA* over the rows) that solves the side centers and, unless nFlips is null, flips
 * the wing orbits in nFlips; null when that takes more than nBudget nodes (rare, on 6x6 / 7x7).
 */
function solveCenters(start: Rows, nSize: number, nFlips: number | null, nBudget = Infinity): Move[] | null {
  const aTables = pruneTables(nSize);
  const aPairs = rowPairs(nSize);
  const aMoves = centerMoves(nSize);
  const h = (rows: Rows, nNeed: number | null) =>
    Math.max(
      0,
      ...aPairs.map((pair, i) => {
        const table = aTables[i] as Uint8Array;
        const nKey = pairKey(rows, nSize, pair) * 2;
        return nNeed === null ? Math.min(table[nKey] as number, table[nKey + 1] as number) : (table[nKey + ((nNeed >> i) & 1)] as number);
      }),
    );
  const aPath: Move[] = [];
  let nNodes = 0;
  // Turns that commute (all U / D turns; F2 and B2; R2 and L2) are tried in one order only.
  const search = (rows: Rows, nNeed: number | null, nLeft: number, nPrev: number): boolean => {
    nNodes++;
    const nH = h(rows, nNeed);
    if (nH === 0) return true;
    if (nH > nLeft || nNodes > nBudget) return false;
    const prev = aMoves[nPrev];
    for (let i = 0; i < aMoves.length; i++) {
      const m = aMoves[i] as Move;
      if (prev && (bSameBlock(prev, m) || (M_AXIS[prev.sFace] === M_AXIS[m.sFace] && i < nPrev))) continue;
      aPath.push(m);
      if (search(turnRows(rows, nSize, m), nNeed === null ? null : nNeed ^ wingParityFlips(m), nLeft - 1, i)) return true;
      aPath.pop();
    }
    return false;
  };
  for (let nDepth = 0; nNodes <= nBudget; nDepth++) if (search(start, nFlips, nDepth, -1)) return aPath;
  return null;
}

/* ---------- White cross edges (L8E) as whole 3x3 edges ---------- */

/** An edge: its place and the direction of its white sticker. */
interface Edge {
  p: Vec;
  w: Vec;
}

/** Quarter turn right-handed about an axis. */
function rot(v: Vec, nAxis: number): Vec {
  const [x, y, z] = v;
  if (nAxis === 0) return [x, -z, y];
  if (nAxis === 1) return [z, y, -x];
  return [-y, x, z];
}

/** An outer turn on a 3x3 edge (clockwise seen from the face). */
function turnEdge(e: Edge, sFace: Face, k: number): Edge {
  const nAxis = M_AXIS[sFace];
  if (e.p[nAxis] !== M_SIGN[sFace]) return e;
  let { p, w } = e;
  // Clockwise seen from the + side is three right-handed quarter turns.
  const nTimes = (M_SIGN[sFace] > 0 ? 3 * k : k) % 4;
  for (let i = 0; i < nTimes; i++) {
    p = rot(p, nAxis);
    w = rot(w, nAxis);
  }
  return { p, w };
}

const A_CROSS_HOME: readonly Edge[] = [
  { p: [0, 1, 1], w: [0, 1, 0] },
  { p: [1, 1, 0], w: [0, 1, 0] },
  { p: [0, 1, -1], w: [0, 1, 0] },
  { p: [-1, 1, 0], w: [0, 1, 0] },
];
/** The 24 edge slots (place + white sticker direction); a cross state is 4 slot numbers. */
const A_SLOTS: readonly Edge[] = [-1, 0, 1].flatMap((x) =>
  [-1, 0, 1].flatMap((y) =>
    [-1, 0, 1].flatMap((z): Edge[] => {
      const p: Vec = [x, y, z];
      if (p.filter((v) => v !== 0).length !== 2) return [];
      return [0, 1, 2].filter((d) => p[d] !== 0).map((d) => ({ p, w: [d === 0 ? x : 0, d === 1 ? y : 0, d === 2 ? z : 0] }));
    }),
  ),
);
const same = (a: Vec, b: Vec) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const slotOf = (e: Edge) => A_SLOTS.findIndex((s) => same(s.p, e.p) && same(s.w, e.w));
const crossKey = (aSlots: readonly number[]) => aSlots.reduce((n, s) => n * 24 + s, 0);

const A_OUTER_MOVES: readonly Move[] = A_FACES.flatMap((sFace) => [1, 2, 3].map((k) => ({ sFace, nDepth: 1, k })));
let crossCache: { table: Uint8Array; aSlotMoves: number[][] } | null = null;

/** Distance of every cross state to solved (breadth-first search over outer turns), built once. */
function crossTable(): { table: Uint8Array; aSlotMoves: number[][] } {
  if (crossCache) return crossCache;
  const aSlotMoves = A_OUTER_MOVES.map((m) => A_SLOTS.map((s) => slotOf(turnEdge(s, m.sFace, m.k))));
  const table = new Uint8Array(24 ** 4).fill(255);
  const aHome = A_CROSS_HOME.map(slotOf);
  let aFront = [aHome];
  table[crossKey(aHome)] = 0;
  for (let nDist = 1; aFront.length; nDist++) {
    const aNext: number[][] = [];
    for (const a of aFront)
      for (const aMove of aSlotMoves) {
        const next = a.map((s) => aMove[s] as number);
        const nKey = crossKey(next);
        if (table[nKey] !== 255) continue;
        table[nKey] = nDist;
        aNext.push(next);
      }
    aFront = aNext;
  }
  crossCache = { table, aSlotMoves };
  return crossCache;
}

/** Shortest outer-turn sequence that brings the cross edges home (the centers are solved by then). */
function solveCross(aCross: readonly Edge[]): Move[] {
  const { table, aSlotMoves } = crossTable();
  let a = aCross.map(slotOf);
  const aOut: Move[] = [];
  for (let nDist = table[crossKey(a)] as number; nDist > 0; nDist--) {
    const i = aSlotMoves.findIndex((aMove) => table[crossKey(a.map((s) => aMove[s] as number))] === nDist - 1);
    const aMove = aSlotMoves[i] as number[];
    aOut.push(A_OUTER_MOVES[i] as Move);
    a = a.map((s) => aMove[s] as number);
  }
  return aOut;
}

/* ---------- Edge pieces (wings, midges) to measure mixing ---------- */

/**
 * Steps of the walk (22 / 26 / 30 on 5x5 / 6x6 / 7x7), each the best of 20 random candidates (enough to split the pairs, also the ones that
 * are not neighbours, as well as a WCA scramble does on 5x5 to 7x7), and random outer turns at the end.
 */
const nSteps = (nSize: number) => 22 + 4 * (nSize - 5);
const N_CANDIDATES = 20;
const N_OUTER_TURNS = 8;
/** Score per turn a candidate costs, and the weight of pairs in vertical slots (the centers' solution moves them). */
const N_TURN_COST = 0.3;
const N_RING_WEIGHT = 0.5;


/** An edge piece: place (doubled coordinates, -(N-1)..N-1) and its two stickers (direction, colour = home face). */
interface Wing {
  p: Vec;
  a: Vec;
  b: Vec;
  ca: Face;
  cb: Face;
}

const faceOfVec = (v: Vec): Face => (A_FACES.find((f) => v[M_AXIS[f]] === M_SIGN[f]) as Face);

function solvedWings(nSize: number): Wing[] {
  const nH = nSize - 1;
  const aOut: Wing[] = [];
  for (let d = 0; d < 3; d++)
    for (const s1 of [-1, 1])
      for (const s2 of [-1, 1])
        for (let t = -nH + 2; t <= nH - 2; t += 2) {
          const [d1, d2] = [0, 1, 2].filter((x) => x !== d) as [number, number];
          const p = [0, 0, 0];
          p[d] = t;
          p[d1] = s1 * nH;
          p[d2] = s2 * nH;
          const a = [0, 0, 0];
          a[d1] = s1;
          const b = [0, 0, 0];
          b[d2] = s2;
          aOut.push({ p: p as unknown as Vec, a: a as unknown as Vec, b: b as unknown as Vec, ca: faceOfVec(a as unknown as Vec), cb: faceOfVec(b as unknown as Vec) });
        }
  return aOut;
}

function turnWings(aWings: readonly Wing[], nSize: number, m: Move): Wing[] {
  const nAxis = M_AXIS[m.sFace];
  const nSign = M_SIGN[m.sFace];
  const nMin = nSize - 1 - 2 * (m.nDepth - 1);
  const nTimes = (nSign > 0 ? 3 * m.k : m.k) % 4;
  return aWings.map((w) => {
    if (nSign * (w.p[nAxis] as number) < nMin) return w;
    let { p, a, b } = w;
    for (let i = 0; i < nTimes; i++) {
      p = rot(p, nAxis);
      a = rot(a, nAxis);
      b = rot(b, nAxis);
    }
    return { ...w, p, a, b };
  });
}

/**
 * Pairs of edge pieces on one edge that look alike (same colours on the same faces), neighbours or not: a
 * wing next to its midge, and also the two wings of one edge around a wrong midge (user report 2026-12-21:
 * counting only neighbours left 5x5 wing pairs at 5 times a random state's rate). Neighbours count double;
 * pairs in vertical slots count N_RING_WEIGHT.
 */
function alikePairs(aWings: readonly Wing[], nSize: number): number {
  const look = (w: Wing) => {
    const x = A_FACES.indexOf(faceOfVec(w.a)) * 6 + A_FACES.indexOf(w.ca);
    const y = A_FACES.indexOf(faceOfVec(w.b)) * 6 + A_FACES.indexOf(w.cb);
    return x < y ? x * 36 + y : y * 36 + x;
  };
  // Per edge: the looks of its pieces by place along the edge (every place holds one piece).
  const mSlots = new Map<number, number[]>();
  for (const w of aWings) {
    const nAlong = w.p.findIndex((v) => Math.abs(v) !== nSize - 1);
    const nKey = w.p.reduce((n, v, d) => n * 64 + (d === nAlong ? 0 : v) + nSize, 0);
    const aLooks = mSlots.get(nKey) ?? [];
    aLooks[(w.p[nAlong] as number) + nSize] = look(w);
    mSlots.set(nKey, aLooks);
  }
  let n = 0;
  for (const [nKey, aSparse] of mSlots) {
    // The key's y part is nSize (y zeroed) for a vertical slot.
    const nWeight = Math.floor(nKey / 64) % 64 === nSize ? N_RING_WEIGHT : 1;
    const aLooks = aSparse.filter((x) => x !== undefined);
    for (let i = 0; i < aLooks.length; i++)
      for (let j = i + 1; j < aLooks.length; j++) if (aLooks[i] === aLooks[j]) n += j === i + 1 ? 2 * nWeight : nWeight;
  }
  return n;
}

/* ---------- The walk ---------- */

/** Whether an edge sits in a vertical (E-layer) slot, where a wide U / D turn would split it. */
const bVertical = (e: Edge) => e.p[1] === 0;

/**
 * Redux edges / Yau L8E: a guided walk on the moves that keep the side centers in rows, then the exact
 * solution of the centers (and the L8E cross). Each step is the best of a few random candidates (wide U / D
 * turn, outer U / D turn, side half turn, quarter turn of a one-colour side face, trigger P X P'): the one
 * that leaves the fewest pairs of edge pieces still alike (alikePairs), on a model of all edge pieces, per turn it
 * costs. Wings in vertical slots count half, since the wide turns of the centers' solution move them again.
 * L8E keeps the white cross edges whole: no wide turn while one sits in a vertical slot, and no step ends
 * with one there.
 */
function walkAndSolve(nSize: number, bL8e: boolean, rand: () => number): Move[] {
  let rows = solvedRows(nSize);
  let aCross: Edge[] = A_CROSS_HOME.map((e) => ({ ...e }));
  let aWings = solvedWings(nSize);
  const aOut: Move[] = [];
  /** The state after a step, or null when L8E would split a cross edge or leave one in a vertical slot. */
  const tryStep = (aMoves: readonly Move[]) => {
    let next = { rows, aCross, aWings };
    for (const m of aMoves) {
      if (bL8e && m.nDepth > 1 && next.aCross.some(bVertical)) return null;
      next = {
        rows: turnRows(next.rows, nSize, m),
        aCross: next.aCross.map((e) => turnEdge(e, m.sFace, m.k)),
        aWings: turnWings(next.aWings, nSize, m),
      };
    }
    return bL8e && next.aCross.some(bVertical) ? null : next;
  };
  const randomStep = (prev: Move | undefined): Move[] => {
    const r = rand();
    if (r < 0.3) return [freeTurn(["U", "D"], wideDepths(nSize), prev, rand)];
    if (r < 0.33) return [freeTurn(["U", "D"], [1], prev, rand)];
    if (r < 0.38) return [{ sFace: pick(A_SIDES, rand), nDepth: 1, k: 2 }];
    if (r < 0.4) {
      const aOne = A_SIDES.filter((f) => oneColour(rows, nSize, f));
      return aOne.length ? [{ sFace: pick(aOne, rand), nDepth: 1, k: pick([1, 3], rand) }] : [];
    }
    const p: Move = { sFace: pick(A_SIDES, rand), nDepth: 1, k: pick([1, 3], rand) };
    return [p, { sFace: pick(["U", "D"] as const, rand), nDepth: 1, k: power(rand) }, inverse(p)];
  };
  for (let nDone = 0; nDone < nSteps(nSize); ) {
    const prev = aOut[aOut.length - 1];
    let best: { aStep: Move[]; next: NonNullable<ReturnType<typeof tryStep>> } | null = null;
    let nBest = Infinity;
    for (let nTry = 0; nTry < N_CANDIDATES; nTry++) {
      const aStep = randomStep(prev);
      if (!aStep.length || aStep[0]?.sFace === prev?.sFace) continue;
      const next = tryStep(aStep);
      if (!next) continue;
      const nScore = alikePairs(next.aWings, nSize) + N_TURN_COST * aStep.length + rand() * 0.5;
      if (nScore < nBest) {
        best = { aStep, next };
        nBest = nScore;
      }
    }
    if (!best) continue;
    ({ rows, aCross, aWings } = best.next);
    aOut.push(...best.aStep);
    nDone++;
  }
  // A random parity per wing orbit (the shortest center solution alone left them even 88-99 % of the time):
  // solved together with the centers, or, when that search runs long, by a flip after them.
  const parityOf = (aMoves: readonly Move[]) => aMoves.reduce((n, m) => n ^ wingParityFlips(m), 0);
  const nFlips = parityOf(aOut) ^ randInt(2 ** wideDepths(nSize).length, rand);
  const aCenters = solveCenters(rows, nSize, nFlips, N_PARITY_BUDGET) ?? (solveCenters(rows, nSize, null) as Move[]);
  const aFlip = parityFlip(nFlips ^ parityOf(aCenters), rand);
  // Random outer turns (they never move a center piece off its face): the walk leaves single edge pieces
  // biased in place, 8 turns bring their places, corners and pairs of pieces to a random state's statistics.
  const aOuter: Move[] = [];
  while (aOuter.length < N_OUTER_TURNS) aOuter.push(freeTurn(A_FACES, [1], aOuter[aOuter.length - 1], rand));
  aOut.push(...aCenters, ...aFlip, ...aOuter);
  if (bL8e) {
    // The centers' solution and the parity flip only turn U / D layers and half turn sides, the rest are outer
    // turns: the cross edges stay whole.
    for (const m of [...aCenters, ...aFlip, ...aOuter]) aCross = aCross.map((e) => turnEdge(e, m.sFace, m.k));
    aOut.push(...solveCross(aCross));
  }
  return aOut;
}

/* ---------- Wing parity ---------- */

/**
 * Wing orbits whose permutation parity a turn flips (bit i: the orbit of inner layer i + 2). A quarter turn
 * of a block N layers deep turns inner layers 2..N once each, a 4-cycle of each one's wings; outer turns and
 * half turns leave every wing parity as it is.
 */
const wingParityFlips = (m: Move) => (m.k % 2 === 1 && m.nDepth > 1 ? (1 << (m.nDepth - 1)) - 1 : 0);

const uwF2 = (nDepth: number): Move[] => [
  ...Array.from({ length: 4 }, (): Move[] => [{ sFace: "U", nDepth, k: 1 }, { sFace: "F", nDepth: 1, k: 2 }]).flat(),
  { sFace: "U", nDepth, k: 1 },
];
/**
 * Shortest center-keeping sequences that flip the wing orbits in the mask (IDA* on the rows model): Uw F2 x4
 * Uw for the outer wings, the same with 3Uw for both orbits, and a 12-turn one for the inner wings alone.
 */
const M_PARITY_FLIPS: Record<number, () => Move[]> = {
  1: () => uwF2(2),
  2: () =>
    [[2, "U", 1], [3, "U", 1], [1, "F", 2], [2, "U", 3], [3, "U", 1], [1, "F", 2], [3, "U", 1], [1, "F", 2], [2, "U", 3], [3, "U", 1], [1, "F", 2], [3, "U", 1]].map(
      ([nDepth, sFace, k]) => ({ sFace: sFace as Face, nDepth: nDepth as number, k: k as number }),
    ),
  3: () => uwF2(3),
};

/**
 * The flip for a mask, seen from a random one of 8 sides (a turn of the whole cube about U, then maybe z2),
 * so it does not always read the same. A whole-cube rotation keeps a sequence center-keeping.
 */
function parityFlip(nMask: number, rand: () => number): Move[] {
  const make = M_PARITY_FLIPS[nMask];
  if (!make) return [];
  const nShift = randInt(4, rand);
  const bZ2 = rand() < 0.5;
  const M_Z2: Partial<Record<Face, Face>> = { U: "D", D: "U", R: "L", L: "R" };
  return make().map((m) => {
    const nSide = A_SIDES.indexOf(m.sFace);
    const sFace = nSide < 0 ? m.sFace : (A_SIDES[(nSide + nShift) % 4] as Face);
    return { ...m, sFace: bZ2 ? (M_Z2[sFace] ?? sFace) : sFace };
  });
}


/** Yau cross edges: white (U) and yellow (D) centers solved: outer turns plus wide U and D turns. */
function yauCross(nSize: number, rand: () => number): Move[] {
  const aOut: Move[] = [];
  const nLength = 60 + 20 * (nSize - 5);
  while (aOut.length < nLength) {
    const prev = aOut[aOut.length - 1];
    aOut.push(rand() < 0.4 ? freeTurn(["U", "D"], wideDepths(nSize), prev, rand) : freeTurn(A_FACES, [1], prev, rand));
  }
  return aOut;
}

/**
 * Hoya cross edges: white (U), orange (L), red (R) and blue (B) centers solved, the yellow (D) and green (F)
 * ones mixed. A wide R or L turn that carries a D strip to F, a turn of F, the wide turn back (or the
 * other way round with D); outer turns in between.
 */
function hoyaCross(nSize: number, rand: () => number): Move[] {
  const aOut: Move[] = [];
  const nLength = 60 + 20 * (nSize - 5);
  while (aOut.length < nLength) {
    if (rand() < 0.5) {
      aOut.push(freeTurn(A_FACES, [1], aOut[aOut.length - 1], rand));
      continue;
    }
    const sSide: Face = rand() < 0.5 ? "R" : "L";
    const nDepth = pick(wideDepths(nSize), rand);
    // Rw and Lw' carry D to F (then turn F); Rw' and Lw carry F to D (then turn D).
    const bToF = rand() < 0.5;
    const s: Move = { sFace: sSide, nDepth, k: (sSide === "R") === bToF ? 1 : 3 };
    aOut.push(s, { sFace: bToF ? "F" : "D", nDepth: 1, k: power(rand) }, inverse(s));
  }
  return aOut;
}

/**
 * WCA scramble for 5x5x5 to 7x7x7: 60 / 80 / 100 random turns (outer and wide, up to 3Rw), as TNoodle
 * makes them. Own generator instead of cubing.js's, whose scrambles repeat blocks within a run of turns on
 * one axis ("3Lw' R 3Rw'", user report): here each block turns at most once per run, and on even cubes the
 * two half-cube blocks (3Uw, 3Dw on 6x6) never share a run (together they are a cube rotation and a turn).
 */
export function randomMoveScramble(nSize: number, rand: () => number = Math.random): string {
  const nHalf = Math.floor(nSize / 2);
  const aOut: Move[] = [];
  while (aOut.length < 60 + 20 * (nSize - 5)) {
    const m: Move = { sFace: pick(A_FACES, rand), nDepth: 1 + randInt(nHalf, rand), k: power(rand) };
    const aRun: Move[] = [];
    for (let i = aOut.length - 1; i >= 0 && M_AXIS[(aOut[i] as Move).sFace] === M_AXIS[m.sFace]; i--) aRun.push(aOut[i] as Move);
    if (aRun.some((r) => bSameBlock(r, m))) continue;
    if (nSize % 2 === 0 && m.nDepth === nHalf && aRun.some((r) => r.nDepth === nHalf)) continue;
    aOut.push(m);
  }
  return aOut.map(notation).join(" ");
}

/**
 * 5BLD: the 5x5x5 scramble, then a random one of the 24 orientations as wide turns (3Rw / 3Fw picks the top
 * face, 3Uw the front), as cubing.js and TNoodle end their 5BLD scrambles.
 */
export function bld5Scramble(rand: () => number = Math.random): string {
  const sTop = pick(["", "3Rw", "3Rw2", "3Rw'", "3Fw", "3Fw'"], rand);
  const sFront = pick(["", "3Uw", "3Uw2", "3Uw'"], rand);
  return [randomMoveScramble(5, rand), sTop, sFront].filter(Boolean).join(" ");
}

/** A scramble of a big-cube method type for an N x N x N cube (5, 6 or 7). */
export function bigMethodScramble(sId: BigMethodTypeId, nSize: number, rand: () => number = Math.random): string {
  const M_MAKE: Record<BigMethodTypeId, () => Move[]> = {
    yaul8e: () => walkAndSolve(nSize, true, rand),
    yaucross: () => yauCross(nSize, rand),
    redges: () => walkAndSolve(nSize, false, rand),
    hoyacross: () => hoyaCross(nSize, rand),
  };
  return merged(M_MAKE[sId]()).map(notation).join(" ");
}
