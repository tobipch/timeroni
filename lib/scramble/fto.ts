import { permutationParity } from "./subsets";

/**
 * FTO scramble types (user picks from csTimer's list; own state code, behaviour as csTimer's). States
 * use the layout of Chen Shuang's FTO solver (MIT, scripts/vendor/fto-cs0x7f.ts, which solves them):
 * cp / co = 6 corners (orientation 2), ep = 12 edges, uf / rl = the two kinds of 12 centers.
 * Corners 0-2 and centers 0-2 form the U triangle.
 */
export const A_FTO_TYPES = ["ftol3t", "ftol4t", "ftoedge", "ftocent", "ftocorn"] as const;
export type FtoTypeId = (typeof A_FTO_TYPES)[number];

export interface FtoState {
  cp: number[];
  co: number[];
  ep: number[];
  uf: number[];
  rl: number[];
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Free slots get a random arrangement of their pieces; the permutation is kept even. */
function randomPerm(nSize: number, aFree: readonly number[], rand: () => number): number[] {
  const a = range(nSize);
  const aShuffled = [...aFree];
  for (let i = aShuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [aShuffled[i], aShuffled[j]] = [aShuffled[j] as number, aShuffled[i] as number];
  }
  aFree.forEach((nSlot, i) => (a[nSlot] = aShuffled[i] as number));
  if (aFree.length > 1 && permutationParity(a) === 1) {
    const [x, y] = aFree as [number, number];
    [a[x], a[y]] = [a[y] as number, a[x] as number];
  }
  return a;
}

/** Corner twists of the free corners, sum even. */
function randomTwists(aFree: readonly number[], rand: () => number): number[] {
  const a = new Array<number>(6).fill(0);
  let nSum = 0;
  aFree.slice(1).forEach((n) => {
    a[n] = Math.floor(rand() * 2);
    nSum += a[n] as number;
  });
  if (aFree.length > 0) a[aFree[0] as number] = nSum % 2;
  return a;
}

/** Which pieces each type scrambles (the others stay solved). */
const M_FREE: Record<FtoTypeId, { aCorners: number[]; aEdges: number[]; aUf: number[]; aRl: number[] }> = {
  // Last three / four triangles: edges and the rl centers solved.
  ftol3t: { aCorners: [0, 1, 2], aEdges: [], aUf: [0, 1, 2, 3, 7, 11], aRl: [] },
  ftol4t: { aCorners: [0, 1, 2, 3], aEdges: [], aUf: [0, 1, 2, 3, 6, 7, 9, 11], aRl: [] },
  ftoedge: { aCorners: [], aEdges: range(12), aUf: [], aRl: [] },
  ftocent: { aCorners: [], aEdges: [], aUf: range(12), aRl: range(12) },
  ftocorn: { aCorners: range(6), aEdges: [], aUf: [], aRl: [] },
};

export function randomFtoState(sId: FtoTypeId, rand: () => number = Math.random): FtoState {
  const free = M_FREE[sId];
  return {
    cp: randomPerm(6, free.aCorners, rand),
    co: randomTwists(free.aCorners, rand),
    ep: randomPerm(12, free.aEdges, rand),
    uf: randomPerm(12, free.aUf, rand),
    rl: randomPerm(12, free.aRl, rand),
  };
}
