import { puzzles } from "cubing/puzzles";
import { randomScrambleForEvent } from "cubing/scramble";
import { describe, expect, it } from "vitest";
import { applySquare1, randomSquare1State, solvedSquare1, square1Scramble, type Square1State } from "@/lib/scramble/square1";
import { seededRandom } from "./support/syncSamples";

async function square1Kpuzzle() {
  const loader = puzzles.square1;
  if (!loader) throw new Error("cubing.js has no square1");
  return loader.kpuzzle();
}

/** The same state as cubing.js's (wedge = unit), middle from the equator's twist. */
function fromCubing(aWedges: readonly number[], aEquator: readonly number[]): Square1State {
  const solved = solvedSquare1();
  return { aUnits: aWedges.map((n) => solved.aUnits[n] as number), nMiddle: ((aEquator[1] ?? 0) / 3) % 2 };
}

describe("square-1", () => {
  it("cubing.js random-state scrambles are legal here and give the same state", async () => {
    const kpuzzle = await square1Kpuzzle();
    for (let i = 0; i < 5; i++) {
      const sScramble = (await randomScrambleForEvent("sq1")).toString();
      const own = applySquare1(solvedSquare1(), sScramble);
      const data = kpuzzle.defaultPattern().applyAlg(sScramble).patternData;
      expect(own).toEqual(fromCubing(data.WEDGES?.pieces ?? [], data.EQUATOR?.orientation ?? []));
    }
  }, 60_000);

  it("type states fit their type", () => {
    const rand = seededRandom(3);
    const solved = solvedSquare1();
    for (let i = 0; i < 50; i++) {
      const pll = randomSquare1State("sq1pll", rand);
      expect(pll.aUnits.slice(12)).toEqual(solved.aUnits.slice(12));
      expect(pll.nMiddle).toBe(0);
      expect(new Set(pll.aUnits.slice(0, 12))).toEqual(new Set(solved.aUnits.slice(0, 12)));
      const csp = randomSquare1State("sq1csp", rand);
      expect([...csp.aUnits].sort((a, b) => a - b)).toEqual([...solved.aUnits].sort((a, b) => a - b));
    }
  });

  it("scrambles are legal and produce the generated state", () => {
    for (const sId of ["sq1pll", "sq1csp"] as const) {
      for (let i = 0; i < 6; i++) {
        const state = randomSquare1State(sId, seededRandom(100 + i));
        const sScramble = square1Scramble(sId, seededRandom(100 + i));
        expect(sScramble).toMatch(/^(\(-?\d, -?\d\) )?(\/ (\(-?\d, -?\d\) )?)*(\/|\(-?\d, -?\d\))?$/);
        expect(applySquare1(solvedSquare1(), sScramble), `${sId} ${sScramble}`).toEqual(state);
      }
    }
  }, 60_000);

  // A coarse guard against a solver that hangs (CI runs with coverage and in parallel: ~5x slower).
  it("generates in reasonable time", () => {
    square1Scramble("sq1csp", seededRandom(1));
    const rand = seededRandom(2);
    const t0 = performance.now();
    for (let i = 0; i < 6; i++) square1Scramble(i % 2 ? "sq1csp" : "sq1pll", rand);
    expect((performance.now() - t0) / 6).toBeLessThan(3000);
  }, 60_000);
});
