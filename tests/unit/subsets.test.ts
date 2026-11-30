import { KPattern } from "cubing/kpuzzle";
import { cube2x2x2, cube3x3x3 } from "cubing/puzzles";
import { experimentalSolve2x2x2, experimentalSolve3x3x3IgnoringCenters } from "cubing/search";
import { describe, expect, it } from "vitest";
import { A_2X2_SUBSETS, applyFaceTurn, easyCrossWithMoves, M_SUBSETS, permutationParity, random2gllState, random2x2State, randomSubsetState, solvedState, type SubsetId } from "@/lib/scramble/subsets";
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

describe("2x2x2 subset states", () => {
  const isDown = (n: number) => n >= 4;
  it("bottom face one colour for CLL / EG; CLL solved, EG1 adjacent, EG2 diagonal swap; twist sums 0 mod 3", () => {
    const rand = seededRandom(21);
    for (const sId of A_2X2_SUBSETS) {
      for (let i = 0; i < 200; i++) {
        const state = random2x2State(sId, rand);
        expect(sum(state.orientation) % 3, sId).toBe(0);
        if (sId === "o222" || sId === "ls222") continue;
        const aDown = state.pieces.slice(4);
        expect(aDown.every(isDown), sId).toBe(true);
        const nMoved = aDown.filter((p, k) => p !== k + 4).length;
        if (sId === "cll" || sId.startsWith("tcll")) expect(nMoved, sId).toBe(0);
        if (sId === "eg1" || sId === "eg2") expect(nMoved, sId).toBe(2);
        if (sId === "eg2") expect([[4, 6], [5, 7]].some(([a, b]) => state.pieces[a as number] === b), sId).toBe(true);
        if (sId === "eg1") expect([[4, 6], [5, 7]].some(([a, b]) => state.pieces[a as number] === b), sId).toBe(false);
        if (sId === "tcllp") expect(state.orientation[4]).toBe(1);
        if (sId === "tclln") expect(state.orientation[4]).toBe(2);
      }
    }
  });

  it("cubing.js 2x2x2 solutions invert to scrambles that produce exactly the state", async () => {
    const kpuzzle = await cube2x2x2.kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const rand = seededRandom(8);
    for (const sId of A_2X2_SUBSETS) {
      const corners = random2x2State(sId, rand);
      const scramble = (await experimentalSolve2x2x2(new KPattern(kpuzzle, { CORNERS: corners }))).invert();
      expect(solved.applyAlg(scramble).patternData.CORNERS, sId).toEqual(corners);
    }
  }, 120_000);
});

describe("easy cross / xcross", () => {
  it("the own face-turn tables match cubing.js", async () => {
    const kpuzzle = await cube3x3x3.kpuzzle();
    const rand = seededRandom(31);
    let state = solvedState();
    const aAlg: string[] = [];
    for (let i = 0; i < 40; i++) {
      const sFace = "URFDLB"[Math.floor(rand() * 6)] as string;
      const k = 1 + Math.floor(rand() * 3);
      state = applyFaceTurn(state, sFace, k);
      aAlg.push(sFace + (k === 2 ? "2" : k === 3 ? "'" : ""));
    }
    const reached = kpuzzle.defaultPattern().applyAlg(aAlg.join(" ")).patternData;
    expect({ EDGES: reached.EDGES, CORNERS: reached.CORNERS }).toEqual(state);
  });

  it("undoing the n placing turns solves the cross (and the front right pair for xcross); states stay solvable", () => {
    const rand = seededRandom(41);
    for (const bXcross of [false, true]) {
      for (let i = 0; i < 300; i++) {
        const nMoves = 1 + (i % 6);
        const { state, aMoves } = easyCrossWithMoves(nMoves, bXcross, rand);
        expect(permutationParity(state.EDGES.pieces)).toBe(permutationParity(state.CORNERS.pieces));
        expect(sum(state.EDGES.orientation) % 2).toBe(0);
        expect(sum(state.CORNERS.orientation) % 3).toBe(0);
        let undone = state;
        for (const [sFace, k] of [...aMoves].reverse()) undone = applyFaceTurn(undone, sFace, 4 - k);
        for (const slot of bXcross ? [4, 5, 6, 7, 8] : [4, 5, 6, 7]) {
          expect(undone.EDGES.pieces[slot]).toBe(slot);
          expect(undone.EDGES.orientation[slot]).toBe(0);
        }
        if (bXcross) expect([undone.CORNERS.pieces[4], undone.CORNERS.orientation[4]]).toEqual([4, 0]);
      }
    }
  });
});

describe("2GLL", () => {
  it("cubing.js solves 2GLL states and the inverted solution reproduces them", async () => {
    const kpuzzle = await cube3x3x3.kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const rand = seededRandom(19);
    for (let i = 0; i < 3; i++) {
      const state = random2gllState(rand);
      const pattern = new KPattern(kpuzzle, { ...solved.patternData, EDGES: state.EDGES, CORNERS: state.CORNERS });
      const reached = solved.applyAlg((await experimentalSolve3x3x3IgnoringCenters(pattern)).invert()).patternData;
      expect({ EDGES: reached.EDGES, CORNERS: reached.CORNERS }).toEqual(state);
    }
  }, 120_000);
});
