import { KPattern } from "cubing/kpuzzle";
import { cube3x3x3 } from "cubing/puzzles";
import { experimentalSolve3x3x3IgnoringCenters } from "cubing/search";
import { describe, expect, it } from "vitest";
import { M_SUBSETS, permutationParity, randomSubsetState, type SubsetId } from "@/lib/scramble/subsets";
import { seededRandom } from "./support/syncSamples";

const sum = (a: readonly number[]) => a.reduce((n, x) => n + x, 0);

describe("3x3x3 subset states", () => {
  it("are always solvable: equal permutation parity, edge twists even, corner twists 0 mod 3", () => {
    const rand = seededRandom(5);
    for (const sId of Object.keys(M_SUBSETS) as SubsetId[]) {
      for (let i = 0; i < 200; i++) {
        const state = randomSubsetState(M_SUBSETS[sId], rand);
        expect(permutationParity(state.EDGES.pieces), sId).toBe(permutationParity(state.CORNERS.pieces));
        expect(sum(state.EDGES.orientation) % 2, sId).toBe(0);
        expect(sum(state.CORNERS.orientation) % 3, sId).toBe(0);
      }
    }
  });

  it("only touch their own pieces (PLL: last layer moves, nothing twists; cross solved: D edges stay)", () => {
    const rand = seededRandom(9);
    for (let i = 0; i < 100; i++) {
      const pll = randomSubsetState(M_SUBSETS.pll, rand);
      expect(pll.EDGES.pieces.slice(4)).toEqual([4, 5, 6, 7, 8, 9, 10, 11]);
      expect(pll.CORNERS.pieces.slice(4)).toEqual([4, 5, 6, 7]);
      expect(sum(pll.EDGES.orientation) + sum(pll.CORNERS.orientation)).toBe(0);
      const f2l = randomSubsetState(M_SUBSETS.f2l, rand);
      expect(f2l.EDGES.pieces.slice(4, 8)).toEqual([4, 5, 6, 7]);
      expect(f2l.EDGES.orientation.slice(4, 8)).toEqual([0, 0, 0, 0]);
      // COLL: the last layer edges stay solved relative to each other (only a U turn).
      const coll = randomSubsetState(M_SUBSETS.coll, rand);
      const nShift = coll.EDGES.pieces[0] as number;
      expect(coll.EDGES.pieces.slice(0, 4)).toEqual([0, 1, 2, 3].map((k) => (k + nShift) % 4));
    }
  });

  it("the inverted cubing.js solution of a state is a scramble that produces exactly that state", async () => {
    const kpuzzle = await cube3x3x3.kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const rand = seededRandom(3);
    for (const sId of ["pll", "oll", "zbll", "coll", "lsll", "cmll", "lse", "edges", "corners"] as SubsetId[]) {
      const state = randomSubsetState(M_SUBSETS[sId], rand);
      const pattern = new KPattern(kpuzzle, { ...solved.patternData, EDGES: state.EDGES, CORNERS: state.CORNERS });
      const scramble = (await experimentalSolve3x3x3IgnoringCenters(pattern)).invert();
      const reached = solved.applyAlg(scramble).patternData;
      expect({ EDGES: reached.EDGES, CORNERS: reached.CORNERS }, sId).toEqual({ EDGES: state.EDGES, CORNERS: state.CORNERS });
    }
  }, 120_000);
});
