import { KPattern } from "cubing/kpuzzle";
import { puzzles } from "cubing/puzzles";
import { solvePyraminx, solveSkewb } from "cubing/search";
import { describe, expect, it } from "vitest";
import { A_PYRAMINX_TYPES, hasBar, randomPyraminxState, solvedPyraminx, turnVertex, type PyraminxState } from "@/lib/scramble/pyraminx";
import { A_SKEWB_SLOTS, applySkewbAlg, bBottomSolved, bSolvedSkewb, hasSkewbBar, randomSkewbWalk, solvedSkewb } from "@/lib/scramble/skewb";
import { seededRandom } from "./support/syncSamples";

const sum = (a: readonly number[]) => a.reduce((n, x) => n + x, 0);
const A_VERTEX = ["U", "B", "R", "L"];

async function kpuzzleOf(sId: "pyraminx" | "skewb") {
  const loader = puzzles[sId];
  if (!loader) throw new Error(`cubing.js has no ${sId}`);
  return loader.kpuzzle();
}

describe("pyraminx", () => {
  it("own vertex turns match cubing.js", async () => {
    const kpuzzle = await kpuzzleOf("pyraminx");
    const rand = seededRandom(3);
    for (let i = 0; i < 30; i++) {
      let state = solvedPyraminx();
      const aMoves: string[] = [];
      for (let j = 0; j < 12; j++) {
        const nVertex = Math.floor(rand() * 4);
        const k = 1 + Math.floor(rand() * 2);
        state = turnVertex(state, nVertex, k);
        aMoves.push(A_VERTEX[nVertex] + (k === 2 ? "'" : ""));
      }
      expect(kpuzzle.defaultPattern().applyAlg(aMoves.join(" ")).patternData).toEqual(state);
    }
  });

  it("type states are reachable and keep their pieces", () => {
    const rand = seededRandom(7);
    for (const sId of A_PYRAMINX_TYPES) {
      for (let i = 0; i < 300; i++) {
        const s = randomPyraminxState(sId, rand);
        expect(sum(s.EDGES.orientation) % 2, sId).toBe(0);
        expect([...s.EDGES.pieces].sort(), sId).toEqual([0, 1, 2, 3, 4, 5]);
        if (sId === "l4e") {
          expect(s.EDGES.pieces[3]).toBe(3);
          expect(s.EDGES.pieces[4]).toBe(4);
          expect([s.EDGES.orientation[3], s.EDGES.orientation[4]]).toEqual([0, 0]);
          expect(s.CORNERS.orientation.slice(1)).toEqual([0, 0, 0]);
        }
        if (sId === "pyrtop") {
          // Turning the top back by its center's twist solves the top block.
          const back = turnVertex(s, 0, 3 - (s.CORNERS.orientation[0] as number));
          for (const n of [0, 1, 5]) expect([back.EDGES.pieces[n], back.EDGES.orientation[n]]).toEqual([n, 0]);
        }
        if (sId === "4tips") expect(s.CORNERS2.orientation.every((n) => n !== 0)).toBe(true);
        if (sId === "pyrnb") expect(hasBar(s)).toBe(false);
      }
    }
  });

  it("finds bars: solved has them, an edge attached to a turned center is one", () => {
    expect(hasBar(solvedPyraminx())).toBe(true);
    // U turned: the top edges stay attached to the U center.
    expect(hasBar(turnVertex(turnVertex(solvedPyraminx(), 1, 1), 0, 1))).toBe(true);
  });

  it("cubing.js solutions invert to scrambles that produce the state", async () => {
    const kpuzzle = await kpuzzleOf("pyraminx");
    const rand = seededRandom(11);
    for (const sId of A_PYRAMINX_TYPES) {
      const state: PyraminxState = randomPyraminxState(sId, rand);
      const solution = await solvePyraminx(new KPattern(kpuzzle, { ...state }));
      expect(kpuzzle.defaultPattern().applyAlg(solution.invert()).patternData, sId).toEqual(state);
    }
  });
});

describe("skewb", () => {
  it("own moves turn the centers as cubing.js does (centers: F R D U L B)", async () => {
    const kpuzzle = await kpuzzleOf("skewb");
    const A_FACES = ["0,0,1", "1,0,0", "0,-1,0", "0,1,0", "-1,0,0", "0,0,-1"];
    const nCenterSlot = (sFace: string) => A_SKEWB_SLOTS.findIndex((s) => s.pos.join() === sFace);
    for (const sMove of ["R", "U", "L", "B", "R'", "B'"]) {
      const state = applySkewbAlg(solvedSkewb(), [sMove]);
      const aOwn = A_FACES.map((sFace) => A_FACES.indexOf(A_SKEWB_SLOTS[state[nCenterSlot(sFace)] as number]?.sColour ?? ""));
      expect(aOwn, sMove).toEqual(kpuzzle.defaultPattern().applyAlg(sMove).patternData.CENTERS?.pieces);
    }
  });

  it("type walks fit their type, and cubing.js scrambles reproduce them", async () => {
    const kpuzzle = await kpuzzleOf("skewb");
    const rand = seededRandom(13);
    for (const sId of ["skbnb", "skbll"] as const) {
      for (let i = 0; i < 5; i++) {
        const sWalk = randomSkewbWalk(sId, rand);
        const state = applySkewbAlg(solvedSkewb(), sWalk.split(" "));
        expect(bSolvedSkewb(state)).toBe(false);
        if (sId === "skbll") expect(bBottomSolved(state)).toBe(true);
        else expect(hasSkewbBar(state)).toBe(false);
        const sScramble = (await solveSkewb(kpuzzle.defaultPattern().applyAlg(sWalk))).invert().toString();
        expect(applySkewbAlg(solvedSkewb(), sScramble.split(" ")), sId).toEqual(state);
      }
    }
  }, 30000);

  it("finds bars and the solved bottom", () => {
    expect(hasSkewbBar(solvedSkewb())).toBe(true);
    expect(bBottomSolved(solvedSkewb())).toBe(true);
    // Every move turns a D corner (U turns DBL with the UBL half).
    expect(bBottomSolved(applySkewbAlg(solvedSkewb(), ["U"]))).toBe(false);
  });

  // A coarse guard (CI runs with coverage and in parallel: several times slower).
  it("generates in reasonable time", () => {
    const rand = seededRandom(17);
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) randomSkewbWalk("skbll", rand);
    expect((performance.now() - t0) / 5).toBeLessThan(2000);
  });
});
