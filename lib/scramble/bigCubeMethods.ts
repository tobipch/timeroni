/**
 * Big-cube method types for 5x5x5, 6x6x6 and 7x7x7 (user request): scrambles that leave the pieces a step of
 * Yau, Redux or Hoya starts from solved. No browser-sized solver exists for big-cube states, so these are
 * random-move scrambles built from moves that keep those pieces (R, Rw, 3Rw; 2U / 3D = one inner layer):
 * - outer turns keep every center's colour (a face turn only spins its own center);
 * - Yau cross edges: outer turns and single inner U / D layers never touch the white and yellow centers;
 * - Redux edges and Yau last 8 edges: inner layers of one axis are turned independently and stay open while
 *   "triggers" P X P' run in between (X a face turn on that axis, P a turn of a side face): P' undoes P on its
 *   face's centers and X does not touch the side centers, so the centers come back once every layer is turned
 *   back, at random points of the walk (not one layer out and back at a time, which looks like edge pairing
 *   backwards and leaves blocks of wings). L8E: X = D and P a quarter turn, which never moves a U-layer edge
 *   for good, so the white cross on U stays;
 * - Hoya: Rw F Rw' (and its mirrors) swaps strips between the F and D centers only, so the white (U), orange (L),
 *   red (R) and blue (B) centers stay.
 * tests/unit/bigCubeMethods.test.ts checks the kept pieces on an NxN sticker model and how well the rest mixes
 * (single stickers and neighbouring wings that still look paired).
 */
export const A_BIG_METHOD_TYPES = ["yaul8e", "yaucross", "redges", "hoyacross"] as const;
export type BigMethodTypeId = (typeof A_BIG_METHOD_TYPES)[number];

type Face = "U" | "D" | "R" | "L" | "F" | "B";
/**
 * A turn: face, layers from that face (1 = outer only, 2 = Rw, 3 = 3Rw) and quarter turns (1, 2, 3); bSlice:
 * only the layer at that depth (2U, 3D).
 */
interface Move {
  sFace: Face;
  nDepth: number;
  k: number;
  bSlice?: boolean;
}

const A_FACES: readonly Face[] = ["U", "D", "R", "L", "F", "B"];
const M_AXIS: Record<Face, number> = { U: 0, D: 0, R: 1, L: 1, F: 2, B: 2 };
const M_OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };

const randInt = (n: number, rand: () => number) => Math.floor(rand() * n);
const pick = <T>(a: readonly T[], rand: () => number): T => a[randInt(a.length, rand)] as T;
const power = (rand: () => number) => 1 + randInt(3, rand);
const inverse = (m: Move): Move => ({ ...m, k: 4 - m.k });
const sides = (sAxisFace: Face) => A_FACES.filter((f) => M_AXIS[f] !== M_AXIS[sAxisFace]);

/** Wide depths of WCA scrambles: Rw on 5x5, up to 3Rw on 6x6 and 7x7. */
const wideDepths = (nSize: number) => Array.from({ length: Math.floor(nSize / 2) - 1 }, (_, i) => i + 2);

/** Moves after merging repeated turns of the same layers (R R -> R2, R R' -> nothing). */
function merged(aMoves: readonly Move[]): Move[] {
  const aOut: Move[] = [];
  for (const m of aMoves) {
    const prev = aOut[aOut.length - 1];
    if (prev && prev.sFace === m.sFace && prev.nDepth === m.nDepth && Boolean(prev.bSlice) === Boolean(m.bSlice)) {
      prev.k = (prev.k + m.k) % 4;
      if (prev.k === 0) aOut.pop();
    } else aOut.push({ ...m });
  }
  return aOut;
}

const S_SUFFIX = ["", "", "2", "'"] as const;
const notation = (m: Move) =>
  m.bSlice ? `${m.nDepth}${m.sFace}${S_SUFFIX[m.k] as string}` : `${m.nDepth > 2 ? m.nDepth : ""}${m.sFace}${m.nDepth > 1 ? "w" : ""}${S_SUFFIX[m.k] as string}`;

/**
 * The inner layer nLayer (2..N-1, counted from sAxis) turned k quarter turns the way sAxis turns, named from
 * the nearer face (layer 6 of a 7x7 from U is 2D, turned the other way); the middle layer keeps sAxis.
 */
function slice(nSize: number, sAxis: Face, nLayer: number, k: number): Move {
  if (nLayer * 2 <= nSize + 1) return { sFace: sAxis, nDepth: nLayer, k, bSlice: true };
  return { sFace: M_OPPOSITE[sAxis], nDepth: nSize + 1 - nLayer, k: (4 - k) % 4, bSlice: true };
}

const innerLayers = (nSize: number) => Array.from({ length: nSize - 2 }, (_, i) => i + 2);

/** A random outer or wide turn, not on the face of the previous turn. */
function freeTurn(aFaces: readonly Face[], aDepths: readonly number[], prev: Move | undefined, rand: () => number): Move {
  for (;;) {
    const sFace = pick(aFaces, rand);
    if (prev && prev.sFace === sFace) continue;
    return { sFace, nDepth: pick(aDepths, rand), k: power(rand) };
  }
}

/**
 * P X P' with P a quarter turn of a side face of X's axis (a half turn would swap U- and D-layer edges and
 * never bring one into the ring the inner layers turn); sometimes P is two opposite side faces at once.
 */
function trigger(aX: readonly Face[], rand: () => number): Move[] {
  const sX = pick(aX, rand);
  const x: Move = { sFace: sX, nDepth: 1, k: power(rand) };
  const p: Move = { sFace: pick(sides(sX), rand), nDepth: 1, k: pick([1, 3], rand) };
  if (rand() < 0.3) {
    const q: Move = { sFace: M_OPPOSITE[p.sFace], nDepth: 1, k: pick([1, 3], rand) };
    return [p, q, x, inverse(q), inverse(p)];
  }
  return [p, x, inverse(p)];
}

function shuffled<T>(a: readonly T[], rand: () => number): T[] {
  const aOut = [...a];
  for (let i = aOut.length - 1; i > 0; i--) {
    const j = randInt(i + 1, rand);
    [aOut[i], aOut[j]] = [aOut[j] as T, aOut[i] as T];
  }
  return aOut;
}

/** Yau cross edges: white (U) and yellow (D) centers solved: outer turns plus single inner U / D layers. */
function yauCross(nSize: number, rand: () => number): Move[] {
  const aOut: Move[] = [];
  const nLength = 70 + 20 * (nSize - 5);
  while (aOut.length < nLength) {
    const prev = aOut[aOut.length - 1];
    const m = rand() < 0.45 ? slice(nSize, "U", pick(innerLayers(nSize), rand), power(rand)) : freeTurn(A_FACES, [1], prev, rand);
    if (prev && prev.sFace === m.sFace && prev.nDepth === m.nDepth) continue;
    aOut.push(m);
  }
  return aOut;
}

/**
 * Inner layers of one axis turned independently (55 % of the steps), triggers (38 %) and turns of the axis'
 * faces in between; open layers are turned back by later random turns, the rest at the end (each after a
 * trigger). Measured on the sticker model: neighbouring wings that still look paired drop to near a random
 * state's rate, unlike one wide turn out and back around each trigger (3 times as many blocks).
 */
function sliceWalk(nSize: number, sAxis: Face, aX: readonly Face[], nSteps: number, rand: () => number): Move[] {
  const mOpen = new Map<number, number>();
  const aOut: Move[] = [];
  let nLast = 0;
  const turnLayer = (nLayer: number, k: number) => {
    aOut.push(slice(nSize, sAxis, nLayer, k));
    mOpen.set(nLayer, ((mOpen.get(nLayer) ?? 0) + k) % 4);
    nLast = nLayer;
  };
  for (let i = 0; i < nSteps; i++) {
    const r = rand();
    if (r < 0.55) {
      turnLayer(pick(innerLayers(nSize).filter((n) => n !== nLast), rand), power(rand));
      continue;
    }
    aOut.push(...(r < 0.93 ? trigger(aX, rand) : [{ sFace: pick(aX, rand), nDepth: 1, k: power(rand) }]));
    nLast = 0;
  }
  for (const nLayer of shuffled([...mOpen].filter(([, k]) => k !== 0).map(([n]) => n), rand)) {
    aOut.push(...trigger(aX, rand));
    turnLayer(nLayer, 4 - (mOpen.get(nLayer) as number));
  }
  return aOut;
}

/** Yau last 8 edges: centers and the white cross on U solved; inner U / D layers with D triggers. */
const yauL8e = (nSize: number, rand: () => number): Move[] => sliceWalk(nSize, "U", ["D"], 32 + 12 * (nSize - 5), rand);

/**
 * Redux edges: all centers solved. One axis' layers only mix the four edges of its ring (plus those the
 * triggers bring in), so there is a walk on each axis, in random order, outer turns in between.
 */
function reduxEdges(nSize: number, rand: () => number): Move[] {
  const aOut: Move[] = [];
  for (const sAxis of shuffled<Face>(["U", "R", "F"], rand)) {
    aOut.push(freeTurn(A_FACES, [1], aOut[aOut.length - 1], rand));
    aOut.push(...sliceWalk(nSize, sAxis, [sAxis, M_OPPOSITE[sAxis]], 8 + 3 * (nSize - 5), rand));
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

/** A scramble of a big-cube method type for an N x N x N cube (5, 6 or 7). */
export function bigMethodScramble(sId: BigMethodTypeId, nSize: number, rand: () => number = Math.random): string {
  const M_MAKE: Record<BigMethodTypeId, (nSize: number, rand: () => number) => Move[]> = { yaul8e: yauL8e, yaucross: yauCross, redges: reduxEdges, hoyacross: hoyaCross };
  const aMoves = M_MAKE[sId](nSize, rand);
  return merged(aMoves).map(notation).join(" ");
}
