import { KPattern } from "cubing/kpuzzle";
import { puzzles } from "cubing/puzzles";
import { solveMegaminx } from "cubing/search";
import { describe, expect, it } from "vitest";
import { A_F2L_CORNERS, A_F2L_EDGES, A_MEGAMINX_TYPES, A_U_CORNERS, A_U_EDGES, randomMegaminxState } from "@/lib/scramble/megaminx";
import { permutationParity } from "@/lib/scramble/subsets";
import { seededRandom } from "./support/syncSamples";

async function megaminx() {
  const loader = puzzles.megaminx;
  if (!loader) throw new Error("cubing.js has no megaminx");
  return loader.kpuzzle();
}

const sum = (a: readonly number[]) => a.reduce((n, x) => n + x, 0);

describe("megaminx", () => {
  it("piece sets match cubing.js: U turns the U set, D and the pair faces keep F2L in the first two layers", async () => {
    const kpuzzle = await megaminx();
    const moved = (sMove: string, sOrbit: "CORNERS" | "EDGES") =>
      (kpuzzle.definition.moves[sMove]?.[sOrbit]?.permutation ?? []).flatMap((p, i) => (p !== i ? [i] : [])).sort((a, b) => a - b);
    expect(moved("U", "CORNERS")).toEqual([...A_U_CORNERS].sort((a, b) => a - b));
    expect(moved("U", "EDGES")).toEqual([...A_U_EDGES].sort((a, b) => a - b));
    // The D face's pieces are part of the F2L set.
    for (const n of moved("D", "CORNERS")) expect(A_F2L_CORNERS).toContain(n);
    for (const n of moved("D", "EDGES")) expect(A_F2L_EDGES).toContain(n);
    // U never touches F2L pieces.
    expect(moved("U", "CORNERS").filter((n) => A_F2L_CORNERS.includes(n))).toEqual([]);
  });

  it("type states are reachable (even permutations, orientation sums 0)", () => {
    const rand = seededRandom(5);
    for (const sId of A_MEGAMINX_TYPES) {
      for (let i = 0; i < 100; i++) {
        const s = randomMegaminxState(sId, rand);
        expect(permutationParity(s.CORNERS.pieces), sId).toBe(0);
        expect(permutationParity(s.EDGES.pieces), sId).toBe(0);
        expect(sum(s.CORNERS.orientation) % 3, sId).toBe(0);
        expect(sum(s.EDGES.orientation) % 2, sId).toBe(0);
        if (sId === "mgmpll") expect(sum(s.CORNERS.orientation) + sum(s.EDGES.orientation)).toBe(0);
        if (sId === "mgms2l") for (const n of A_F2L_EDGES) expect([s.EDGES.pieces[n], s.EDGES.orientation[n]]).toEqual([n, 0]);
        if (sId !== "mgms2l" && sId !== "mgmlsll") expect(s.CORNERS.pieces.filter((n, j) => n !== j).every((n) => A_U_CORNERS.includes(n))).toBe(true);
      }
    }
  });

  it("cubing.js solutions invert to scrambles that produce the state", async () => {
    const kpuzzle = await megaminx();
    const rand = seededRandom(9);
    for (const sId of A_MEGAMINX_TYPES) {
      const state = randomMegaminxState(sId, rand);
      const pattern = new KPattern(kpuzzle, { ...kpuzzle.defaultPattern().patternData, ...state });
      const solution = await solveMegaminx(pattern);
      const data = kpuzzle.defaultPattern().applyAlg(solution.invert()).patternData;
      expect({ CORNERS: data.CORNERS, EDGES: data.EDGES }, sId).toEqual(state);
    }
  }, 60_000);
});
