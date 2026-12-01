/**
 * Skewb scramble types (user picks from csTimer's list; own code). Own sticker model in 3D (x = R,
 * y = U, z = F): corners at (+-1, +-1, +-1) with three stickers, centers at the face normals. The WCA
 * moves turn the half of the puzzle around a corner a third clockwise (seen from that corner): R = DRB,
 * U = UBL, L = DLF, B = DBL. A state is a random walk of these moves, kept only when it fits the type;
 * cubing.js then solves the walk's state and the inverted solution is the scramble.
 */
export const A_SKEWB_TYPES = ["skbnb", "skbll"] as const;
export type SkewbTypeId = (typeof A_SKEWB_TYPES)[number];

type Vec = [number, number, number];

const key = (v: readonly number[]) => v.join(",");

const M_VERTEX: Record<string, Vec> = { R: [1, -1, -1], U: [-1, 1, -1], L: [-1, -1, 1], B: [-1, -1, -1] };
export const A_SKEWB_MOVES = ["R", "U", "L", "B"] as const;

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A third of a turn clockwise seen from outside along v (Rodrigues for -120 degrees, |v|^2 = 3). */
function turn(p: Vec, v: Vec): Vec {
  const n = dot(p, v);
  const c = cross(v, p);
  return [0, 1, 2].map((i) => ((n * (v[i] as number)) - (p[i] as number) - (c[i] as number)) / 2) as Vec;
}

const A_NORMALS: Vec[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

interface Sticker {
  /** Colour = the home normal. */
  readonly sColour: string;
  readonly pos: Vec;
  readonly normal: Vec;
}

/** The 30 sticker slots of the solved puzzle (per face: center, then four corner stickers). */
export const A_SKEWB_SLOTS: readonly Sticker[] = A_NORMALS.flatMap((normal) => {
  const nAxis = normal.findIndex((n) => n !== 0);
  const [i, j] = [0, 1, 2].filter((n) => n !== nAxis) as [number, number];
  const aCorners = [-1, 1].flatMap((a) =>
    [-1, 1].map((b) => {
      const pos = [0, 0, 0] as Vec;
      pos[nAxis] = normal[nAxis] as number;
      pos[i] = a;
      pos[j] = b;
      return { sColour: key(normal), pos, normal };
    }),
  );
  return [{ sColour: key(normal), pos: normal, normal }, ...aCorners];
});
const M_SLOT = new Map(A_SKEWB_SLOTS.map((s, i) => [`${key(s.pos)}|${key(s.normal)}`, i]));

/** Where one clockwise turn sends each slot's sticker. */
const M_PERMS = new Map<string, number[]>(
  A_SKEWB_MOVES.map((sMove) => {
    const v = M_VERTEX[sMove] as Vec;
    return [sMove, A_SKEWB_SLOTS.map((s, i) => (dot(s.pos, v) > 0 ? (M_SLOT.get(`${key(turn(s.pos, v))}|${key(turn(s.normal, v))}`) as number) : i))];
  }),
);

/** A state: the sticker (index of its home slot) in each slot. */
export type SkewbState = number[];

export const solvedSkewb = (): SkewbState => A_SKEWB_SLOTS.map((_, i) => i);

/** Applies moves like "R" and "U'" (a counter-clockwise turn is two clockwise ones). */
export function applySkewbAlg(state: SkewbState, aMoves: readonly string[]): SkewbState {
  let aCurrent = state;
  for (const sMove of aMoves) {
    const aPerm = M_PERMS.get(sMove[0] as string);
    if (!aPerm) throw new Error(`Unknown skewb move ${sMove}`);
    for (let n = sMove.endsWith("'") ? 2 : 1; n > 0; n--) {
      const aNext = new Array<number>(aCurrent.length);
      aCurrent.forEach((nSticker, i) => (aNext[aPerm[i] as number] = nSticker));
      aCurrent = aNext;
    }
  }
  return aCurrent;
}

export const bSolvedSkewb = (state: SkewbState) => state.every((n, i) => n === i);

const A_BOTTOM_SLOTS = A_SKEWB_SLOTS.flatMap((s, i) => (s.pos[1] === -1 ? [i] : []));

/** The D layer (D center and the four D corners, all their stickers) is home. */
export const bBottomSolved = (state: SkewbState) => A_BOTTOM_SLOTS.every((i) => state[i] === i);

/** A bar: on some face a corner sticker has the colour of that face's center (slots 5f .. 5f + 4). */
export function hasSkewbBar(state: SkewbState): boolean {
  const colour = (nSlot: number) => A_SKEWB_SLOTS[state[nSlot] as number]?.sColour;
  for (let nFace = 0; nFace < 30; nFace += 5) {
    for (let j = 1; j < 5; j++) if (colour(nFace) === colour(nFace + j)) return true;
  }
  return false;
}

/** Random walk of n moves (never the same move twice in a row), as WCA notation. */
function randomWalk(nMoves: number, rand: () => number): string[] {
  const aOut: string[] = [];
  while (aOut.length < nMoves) {
    const sMove = A_SKEWB_MOVES[Math.floor(rand() * 4)] as string;
    if (aOut.at(-1)?.[0] === sMove) continue;
    aOut.push(sMove + (rand() < 0.5 ? "" : "'"));
  }
  return aOut;
}

/**
 * No bar: a random state where no corner sticker matches its face's center. Last layer: a random
 * state with the D layer solved (the rest random, not solved). Returns the moves of a walk that
 * reaches it (25 moves mix the 3.1 million states well; God's number is 11).
 */
export function randomSkewbWalk(sId: SkewbTypeId, rand: () => number = Math.random): string {
  for (;;) {
    const aMoves = randomWalk(25, rand);
    const state = applySkewbAlg(solvedSkewb(), aMoves);
    if (bSolvedSkewb(state)) continue;
    if (sId === "skbll" ? bBottomSolved(state) : !hasSkewbBar(state)) return aMoves.join(" ");
  }
}
