import { KPattern } from "cubing/kpuzzle";
import { cube3x3x3, puzzles } from "cubing/puzzles";
import { experimentalSolve3x3x3IgnoringCenters } from "cubing/search";
import { describe, expect, it } from "vitest";
import { A_4X4_LL_TYPES, M_3X3_PART, parityPrefix, S_OLL_PARITY, S_PLL_PARITY } from "@/lib/scramble/bigCube";
import { randomSubsetState } from "@/lib/scramble/subsets";
import { seededRandom } from "./support/syncSamples";

async function cube4() {
  const loader = puzzles["4x4x4"];
  if (!loader) throw new Error("cubing.js has no 4x4x4");
  return loader.kpuzzle();
}

/** Pieces a 4x4x4 alg leaves out of place (centers by colour: four of each look alike). */
async function changed(sAlg: string) {
  const kpuzzle = await cube4();
  const d = kpuzzle.defaultPattern().applyAlg(sAlg).patternData;
  const moved = (o: { pieces: number[]; orientation: number[] } | undefined) => (o?.pieces ?? []).flatMap((p, i) => (p !== i || o?.orientation[i] ? [i] : []));
  return {
    aCorners: moved(d.CORNERS),
    aEdges: moved(d.EDGES),
    bCentersOk: (d.CENTERS?.pieces ?? []).every((p, i) => Math.floor(p / 4) === Math.floor(i / 4)),
  };
}

// Last-layer pieces in cubing.js's 4x4x4 (the ones U turns).
const A_U_CORNERS = [0, 1, 2, 3];
const A_U_EDGES = [0, 1, 2, 3, 4, 8, 12, 16];

describe("4x4x4 last layer", () => {
  it("parity algorithms touch only last-layer edges and keep the centers", async () => {
    expect(await changed(S_OLL_PARITY)).toEqual({ aCorners: [], aEdges: [2, 8], bCentersOk: true });
    const pll = await changed(S_PLL_PARITY);
    expect(pll.aCorners).toEqual([]);
    expect(pll.aEdges.every((n) => A_U_EDGES.includes(n))).toBe(true);
    expect(pll.bCentersOk).toBe(true);
  });

  it("whole scrambles change only the last layer (ELL: only its edges)", async () => {
    const kpuzzle3 = await cube3x3x3.kpuzzle();
    const rand = seededRandom(21);
    for (const sId of A_4X4_LL_TYPES) {
      for (let i = 0; i < 4; i++) {
        const state = randomSubsetState(M_3X3_PART[sId], rand);
        const pattern = new KPattern(kpuzzle3, { ...kpuzzle3.defaultPattern().patternData, ...state });
        const s3x3 = (await experimentalSolve3x3x3IgnoringCenters(pattern)).invert().toString();
        const result = await changed(`${parityPrefix(rand)} ${s3x3}`);
        expect(result, `${sId} ${s3x3}`).toEqual({ ...result, bCentersOk: true });
        expect(result.aEdges.every((n) => A_U_EDGES.includes(n)), sId).toBe(true);
        expect(result.aCorners.filter((n) => sId === "444ell" || !A_U_CORNERS.includes(n)), `${sId} ${s3x3}`).toEqual([]);
      }
    }
  }, 60_000);

  it("adds each parity half of the time", () => {
    const rand = seededRandom(3);
    const a = Array.from({ length: 400 }, () => parityPrefix(rand));
    const nOll = a.filter((s) => s.includes(S_OLL_PARITY)).length;
    const nPll = a.filter((s) => s.includes(S_PLL_PARITY)).length;
    expect(nOll).toBeGreaterThan(150);
    expect(nOll).toBeLessThan(250);
    expect(nPll).toBeGreaterThan(150);
    expect(nPll).toBeLessThan(250);
  });
});
