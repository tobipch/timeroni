import { puzzles } from "cubing/puzzles";
import { describe, expect, it } from "vitest";
import { nxnAfter, type Sticker } from "@/lib/algs/nxn";
import { A_BIG_METHOD_TYPES, bigMethodScramble, type BigMethodTypeId } from "@/lib/scramble/bigCubeMethods";
import { effectiveScrambleType, scrambleTypesFor } from "@/lib/scramble/scrambleTypes";
import { seededRandom } from "./support/syncSamples";

const A_SIZES = [5, 6, 7] as const;
type Face = "U" | "D" | "R" | "L" | "F" | "B";
const faceOf = (n: Sticker["n"]): Face => (n[1] === 1 ? "U" : n[1] === -1 ? "D" : n[0] === 1 ? "R" : n[0] === -1 ? "L" : n[2] === 1 ? "F" : "B");

/** Center, edge (wing or midge) or corner sticker; bTop: in the U layer. */
function kindOf(s: Sticker, nSize: number): { sKind: "center" | "edge" | "corner"; bTop: boolean } {
  const nH = (nSize - 1) / 2;
  const nAxis = s.n.findIndex((v) => v !== 0);
  const nOuter = [0, 1, 2].filter((d) => d !== nAxis && Math.abs(s.p[d] as number) === nH).length;
  return { sKind: nOuter === 0 ? "center" : nOuter === 1 ? "edge" : "corner", bTop: s.p[1] === nH };
}

/** Faces whose centers stay solved, and whether the U-layer edges (white cross) stay. */
const M_KEPT: Record<BigMethodTypeId, { aCenters: readonly Face[]; bCross: boolean }> = {
  yaul8e: { aCenters: ["U", "D", "R", "L", "F", "B"], bCross: true },
  yaucross: { aCenters: ["U", "D"], bCross: false },
  redges: { aCenters: ["U", "D", "R", "L", "F", "B"], bCross: false },
  hoyacross: { aCenters: ["U", "L", "R", "B"], bCross: false },
};

describe("big-cube method scrambles", () => {
  it("are offered for 5x5, 6x6 and 7x7 in the Yau, Redux and Hoya groups", () => {
    for (const sEvent of ["555", "666", "777"] as const) {
      const aTypes = scrambleTypesFor(sEvent);
      expect(aTypes.map((t) => t.id)).toEqual([...A_BIG_METHOD_TYPES]);
      expect([...new Set(aTypes.map((t) => t.group))]).toEqual(["Yau", "Redux", "Hoya"]);
    }
    expect(effectiveScrambleType("444", "redges")).toBeNull();
  });

  it("keep the step's pieces solved and mix the rest about as a random state would", () => {
    const rand = seededRandom(7);
    for (const nSize of A_SIZES)
      for (const sId of A_BIG_METHOD_TYPES) {
        const kept = M_KEPT[sId];
        let nFree = 0;
        let nHome = 0;
        let nLength = 0;
        for (let i = 0; i < 12; i++) {
          const sScramble = bigMethodScramble(sId, nSize, rand);
          expect(sScramble).toMatch(nSize === 5 ? /^([UDRLFB]w?[2']? ?)+$/ : /^(3?[UDRLFB]w?[2']? ?)+$/);
          // Merged: never two turns of the same layers in a row.
          const aTokens = sScramble.split(" ");
          aTokens.forEach((s, j) => expect(s.replace(/[2']$/, "")).not.toBe((aTokens[j + 1] ?? "").replace(/[2']$/, "")));
          nLength += aTokens.length;
          for (const s of nxnAfter(nSize, sScramble)) {
            const { sKind, bTop } = kindOf(s, nSize);
            const sFace = faceOf(s.n);
            const bKept = sKind === "center" ? kept.aCenters.includes(sFace) : kept.bCross && sKind === "edge" && bTop;
            if (bKept) expect(s.c, `${sId} ${nSize} ${sScramble}`).toBe(sFace);
            else if (sKind !== "center") {
              nFree++;
              if (s.c === sFace) nHome++;
            }
          }
        }
        // A random state has about 1/6 (L8E: about 1/5) of the free edge and corner stickers on their own face.
        expect(nHome / nFree, `${sId} ${nSize}`).toBeLessThan(0.27);
        expect(nLength / 12, `${sId} ${nSize}`).toBeLessThanOrEqual(110 + 10 * (nSize - 5));
      }
  });

  it("keep the centers on cubing.js's big cubes too", async () => {
    // cubing.js: center orbits of 24 hold 4 pieces per face (U L F R B D), the fixed centers are their own orbit.
    const A_CUBING_FACES: readonly Face[] = ["U", "L", "F", "R", "B", "D"];
    const rand = seededRandom(3);
    for (const nSize of A_SIZES) {
      const loader = puzzles[`${nSize}x${nSize}x${nSize}`];
      if (!loader) throw new Error(`cubing.js has no ${nSize}x${nSize}x${nSize}`);
      const kpuzzle = await loader.kpuzzle();
      for (const sId of A_BIG_METHOD_TYPES)
        for (let i = 0; i < 4; i++) {
          const data = kpuzzle.defaultPattern().applyAlg(bigMethodScramble(sId, nSize, rand)).patternData;
          for (const [sOrbit, orbit] of Object.entries(data)) {
            if (!sOrbit.startsWith("CENTERS")) continue;
            const nPer = orbit.pieces.length / 6;
            orbit.pieces.forEach((p, j) => {
              const sFace = A_CUBING_FACES[Math.floor(j / nPer)] as Face;
              if (M_KEPT[sId].aCenters.includes(sFace)) expect(Math.floor(p / nPer), `${sId} ${nSize} ${sOrbit}`).toBe(Math.floor(j / nPer));
            });
          }
        }
    }
  });
});
