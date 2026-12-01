import { describe, expect, it } from "vitest";
import { A_FTO_TYPES, randomFtoState } from "@/lib/scramble/fto";
import { applyFtoAlg, ftoRotations, solveFtoState } from "@/scripts/vendor/fto-cs0x7f";
import { seededRandom } from "./support/syncSamples";

/** Centers of one colour (uf / rl index / 3) look alike, so compare their colours only. */
const colours = (a: readonly number[]) => a.map((n) => Math.floor(n / 3));

describe("FTO", () => {
  it("type scrambles produce the generated state (centers by colour; the solver may end in a whole-puzzle rotation)", () => {
    const rand = seededRandom(4);
    for (const sId of A_FTO_TYPES) {
      for (let i = 0; i < 3; i++) {
        const state = randomFtoState(sId, rand);
        const sScramble = solveFtoState(state.cp, state.co, state.ep, state.uf, state.rl) as string;
        expect(sScramble, sId).toMatch(/^((U|F|BR|BL|D|B|R|L)'? ?)+$/);
        const key = (x: typeof state) => JSON.stringify({ cp: x.cp, co: x.co, ep: x.ep, uf: colours(x.uf), rl: colours(x.rl) });
        const aGot = (ftoRotations(applyFtoAlg(sScramble)) as (typeof state)[]).map(key);
        expect(aGot, sId).toContain(key(state));
      }
    }
  }, 60_000);

  it("types only scramble their pieces", () => {
    const rand = seededRandom(8);
    const l3t = randomFtoState("ftol3t", rand);
    expect(l3t.ep).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(l3t.cp.slice(3)).toEqual([3, 4, 5]);
    const edges = randomFtoState("ftoedge", rand);
    expect([edges.cp, edges.uf]).toEqual([[0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]]);
  });
});
