import { KPattern } from "cubing/kpuzzle";
import { cube2x2x2 } from "cubing/puzzles";
import { experimentalSolve2x2x2 } from "cubing/search";
import { describe, expect, it } from "vitest";
import { longScramble2x2, scramble2x2 } from "@/lib/scramble/solve2x2";
import { A_2X2_SUBSETS, random2x2State, type OrbitState } from "@/lib/scramble/subsets";
import { seededRandom } from "./support/syncSamples";

const key = (s: OrbitState) => `${s.pieces.join()}|${s.orientation.join()}`;

describe("2x2x2 scrambles in R, U, F", () => {
  it("produce the state, or the same case recoloured about U / D, or the cube held another way", async () => {
    const kpuzzle = await cube2x2x2.kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const rand = seededRandom(5);
    for (const sId of A_2X2_SUBSETS)
      for (let i = 0; i < 30; i++) {
        const corners = random2x2State(sId, rand);
        const sScramble = scramble2x2(corners, rand);
        expect(sScramble, sId).toMatch(/^([RUF][2']?( |$))*$/);
        expect(sScramble.split(" ").length, sId).toBeLessThanOrEqual(11);
        const reached = solved.applyAlg(sScramble).patternData.CORNERS as OrbitState;
        // DBL home in the state: exactly the state.
        if (corners.pieces[6] === 6 && corners.orientation[6] === 0) {
          expect(key(reached), `${sId} ${sScramble}`).toBe(key(corners));
          continue;
        }
        const state = new KPattern(kpuzzle, { CORNERS: corners });
        const aRecoloured = ["y", "y2", "y'"].map((y) => solved.applyAlg(y).applyTransformation(state.experimentalToTransformation()!).applyAlg(y === "y2" ? y : y === "y" ? "y'" : "y"));
        const aHeld = ["", "x", "x2", "x'", "z", "z'"].flatMap((r) => ["", "y", "y2", "y'"].map((y) => state.applyAlg(`${r} ${y}`)));
        const bSame = [...aRecoloured, ...aHeld].some((p) => key(p.patternData.CORNERS as OrbitState) === key(reached));
        expect(bSame, `${sId} ${sScramble}`).toBe(true);
      }
  });

  it("are optimal", async () => {
    const kpuzzle = await cube2x2x2.kpuzzle();
    const rand = seededRandom(9);
    for (let i = 0; i < 20; i++) {
      const corners = random2x2State("o222", rand);
      const nOptimal = (await experimentalSolve2x2x2(new KPattern(kpuzzle, { CORNERS: corners }))).experimentalNumChildAlgNodes();
      expect(scramble2x2(corners, rand).split(" ").filter(Boolean).length).toBe(nOptimal);
    }
  }, 60_000);

  it("WCA random states: exactly 11 moves that reach the same state as the optimal scramble", async () => {
    const kpuzzle = await cube2x2x2.kpuzzle();
    const solved = kpuzzle.defaultPattern();
    const rand = seededRandom(13);
    for (let i = 0; i < 40; i++) {
      const corners = random2x2State("o222", rand);
      const sLong = longScramble2x2(corners, rand);
      expect(sLong).toMatch(/^([RUF][2']? ){10}[RUF][2']?$/);
      // Never the same face twice in a row.
      const aFaces = sLong.split(" ").map((m) => m[0]);
      expect(aFaces.every((f, j) => j === 0 || f !== aFaces[j - 1])).toBe(true);
      // DBL is home in "o222" states, so both scrambles reach the very same corners.
      const reach = (s: string) => key(solved.applyAlg(s).patternData.CORNERS as OrbitState);
      expect(reach(sLong)).toBe(reach(scramble2x2(corners, rand)));
    }
  });
});
