import { compose, encodeState, uState } from "@/lib/algs/cube";
import { applyFaceTurn, permutationParity, solvedState, type CubeState } from "@/lib/scramble/subsets";

/* Case classes of the Alg Trainer sets: states equal up to turns of the U layer before and after. */

export function permutations(n: number): number[][] {
  if (n === 0) return [[]];
  const aOut: number[][] = [];
  for (const p of permutations(n - 1)) for (let i = 0; i <= p.length; i++) aOut.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return aOut;
}

/** Corner twists of the four top slots with sum 0 mod 3. */
export function twists4(): number[][] {
  const aOut: number[][] = [];
  for (let n = 0; n < 27; n++) {
    const a = [n % 3, Math.floor(n / 3) % 3, Math.floor(n / 9)];
    aOut.push([...a, (6 - (a[0] as number) - (a[1] as number) - (a[2] as number)) % 3]);
  }
  return aOut;
}

export function llState(aEdges: readonly number[], aEdgeFlips: readonly number[], aCorners: readonly number[], aTwists: readonly number[]): CubeState {
  const s = solvedState();
  s.EDGES.pieces = [...aEdges, 4, 5, 6, 7, 8, 9, 10, 11];
  s.EDGES.orientation = [...aEdgeFlips, 0, 0, 0, 0, 0, 0, 0, 0];
  s.CORNERS.pieces = [...aCorners, 4, 5, 6, 7];
  s.CORNERS.orientation = [...aTwists, 0, 0, 0, 0];
  return s;
}

/** Smallest code over U^a . state . U^b, with an optional projection (e.g. corners only). */
export function classKey(state: CubeState, project: (s: CubeState) => string = encodeState, aLeft: readonly CubeState[] = A_U, aRight: readonly CubeState[] = A_U): string {
  let sBest = "";
  for (const l of aLeft) {
    for (const r of aRight) {
      const s = project(compose(compose(l, state), r));
      if (sBest === "" || s < sBest) sBest = s;
    }
  }
  return sBest;
}

export const A_U = [0, 1, 2, 3].map(uState);
/** <U, D> (2x2x2 classes: the bottom layer may be turned too). */
export const A_UD = A_U.flatMap((u) => [0, 1, 2, 3].map((k) => applyFaceTurn(u, "D", k)));

/** Top layer: edges oriented (ZBLL, COLL) or any; legal states only. */
export function llStates(bEdgesOriented: boolean): CubeState[] {
  const aOut: CubeState[] = [];
  const aFlips = bEdgesOriented
    ? [[0, 0, 0, 0]]
    : [0, 1, 2, 3, 4, 5, 6, 7].map((n) => {
        const a = [n & 1, (n >> 1) & 1, (n >> 2) & 1];
        return [...a, ((a[0] as number) + (a[1] as number) + (a[2] as number)) % 2];
      });
  for (const ep of permutations(4)) {
    for (const cp of permutations(4)) {
      if (permutationParity(ep) !== permutationParity(cp)) continue;
      for (const co of twists4()) for (const eo of aFlips) aOut.push(llState(ep, eo, cp, co));
    }
  }
  return aOut;
}

export const cornersOnly = (s: CubeState) => encodeState(s).slice(24);
