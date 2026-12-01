import { describe, expect, it } from "vitest";
import { A_MOVE_SUBSETS, moveSubsetScramble } from "@/lib/scramble/moveScrambles";
import { permutationParity, random2gllState } from "@/lib/scramble/subsets";
import { seededRandom } from "./support/syncSamples";

const M_ALLOWED: Record<string, RegExp> = {
  "2gen": /^[RU][2']?$/,
  domino: /^([UD][2']?|[RLFB]2)$/,
  half: /^[UDRLFB]2$/,
  lsemu: /^[MU][2']?$/,
  rruu: /^[RrUu][2']?$/,
};
const axis = (s: string) => ("UDu".includes(s[0] as string) ? 1 : "RLMr".includes(s[0] as string) ? 0 : 2);

describe("move-subset scrambles", () => {
  it("use only their moves, never the same face twice, never three turns on one axis", () => {
    const rand = seededRandom(13);
    for (const sId of A_MOVE_SUBSETS) {
      for (let i = 0; i < 200; i++) {
        const aMoves = moveSubsetScramble(sId, rand).split(" ");
        expect(aMoves.length, sId).toBeGreaterThanOrEqual(20);
        aMoves.forEach((m, k) => {
          expect(m, sId).toMatch(M_ALLOWED[sId] as RegExp);
          if (k > 0) expect(m[0], sId).not.toBe(aMoves[k - 1]?.[0]);
          if (k > 1) expect([axis(aMoves[k - 2] as string), axis(aMoves[k - 1] as string), axis(m)].every((a) => a === axis(m)), sId).toBe(false);
        });
      }
    }
  });
});

describe("2GLL states", () => {
  it("edges oriented, corners solved relative to each other, parity matching", () => {
    const rand = seededRandom(17);
    for (let i = 0; i < 300; i++) {
      const state = random2gllState(rand);
      expect(state.EDGES.orientation.every((o) => o === 0)).toBe(true);
      const nShift = state.CORNERS.pieces[0] as number;
      expect(state.CORNERS.pieces.slice(0, 4)).toEqual([0, 1, 2, 3].map((k) => (k + nShift) % 4));
      expect(state.EDGES.pieces.slice(4)).toEqual([4, 5, 6, 7, 8, 9, 10, 11]);
      expect(permutationParity(state.EDGES.pieces)).toBe(permutationParity(state.CORNERS.pieces));
      expect(state.CORNERS.orientation.reduce((a, b) => a + b, 0) % 3).toBe(0);
    }
  });
});
