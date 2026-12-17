import { KPattern } from "cubing/kpuzzle";
import { cube3x3x3, puzzles } from "cubing/puzzles";
import { experimentalSolve3x3x3IgnoringCenters } from "cubing/search";
import { describe, expect, it } from "vitest";
import { nxnAfter, type Sticker } from "@/lib/algs/nxn";
import { A_BIG_METHOD_TYPES, bigMethodScramble, bld5Scramble, M_BIG_METHOD_3X3, randomMoveScramble, type BigMethodTypeId } from "@/lib/scramble/bigCubeMethods";
import { effectiveScrambleType, scrambleTypesFor } from "@/lib/scramble/scrambleTypes";
import { randomSubsetState } from "@/lib/scramble/subsets";
import { seededRandom } from "./support/syncSamples";

/** The 3x3x3 part of a type, as lib/scramble/cubing.ts makes it (cubing.js solves the random state). */
async function part3x3(sId: BigMethodTypeId, rand: () => number): Promise<string> {
  const spec = M_BIG_METHOD_3X3[sId];
  if (!spec) return "";
  const kpuzzle = await cube3x3x3.kpuzzle();
  const state = randomSubsetState(spec, rand);
  const pattern = new KPattern(kpuzzle, { ...kpuzzle.defaultPattern().patternData, EDGES: state.EDGES, CORNERS: state.CORNERS });
  return (await experimentalSolve3x3x3IgnoringCenters(pattern)).invert().toString().replace(/2'/g, "2");
}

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

/**
 * Share of neighbouring edge pieces (wings, midges) on one edge that still look alike (same colours, same
 * way round): blocks of wings an unmixed scramble leaves. Edges in the U layer count only when bTop.
 */
function blockShare(st: readonly Sticker[], nSize: number, bTop: boolean): number {
  const nH = (nSize - 1) / 2;
  const mAt = new Map<string, Sticker[]>();
  for (const s of st) mAt.set(s.p.join(","), [...(mAt.get(s.p.join(",")) ?? []), s]);
  const look = (a: readonly Sticker[]) => a.map((s) => faceOf(s.n) + s.c).sort().join("");
  let nPairs = 0;
  let nAlike = 0;
  for (const a of mAt.values()) {
    const p = (a[0] as Sticker).p;
    if (a.length !== 2 || (!bTop && p[1] === nH)) continue;
    const nAlong = [0, 1, 2].find((d) => Math.abs(p[d] as number) !== nH) as number;
    const next = mAt.get(p.map((v, d) => (d === nAlong ? v + 1 : v)).join(","));
    if (next?.length !== 2) continue;
    nPairs++;
    if (look(a) === look(next)) nAlike++;
  }
  return nAlike / nPairs;
}

const M_AXIS: Record<string, number> = { U: 1, D: 1, R: 0, L: 0, F: 2, B: 2 };
/**
 * Each run of turns on one axis turns every layer block (face + depth) at most once: no "Dw Uw Dw" (user
 * report); and (bHalfCube) the two half-cube blocks of an even cube never share a run.
 */
function expectRunsWithoutRepeats(sScramble: string, nSize: number, bHalfCube = true): void {
  const aBlocks = sScramble.split(" ").map((s) => {
    const m = /^(\d?)([UDRLFB])(w?)/.exec(s) as RegExpExecArray;
    return { sFace: m[2] as string, nDepth: m[1] ? Number(m[1]) : m[3] ? 2 : 1 };
  });
  let aRun: typeof aBlocks = [];
  for (const b of aBlocks) {
    if (aRun.length && M_AXIS[(aRun[0] as (typeof aBlocks)[number]).sFace] !== M_AXIS[b.sFace]) aRun = [];
    expect(aRun.some((r) => r.sFace === b.sFace && r.nDepth === b.nDepth), sScramble).toBe(false);
    if (bHalfCube && nSize % 2 === 0 && b.nDepth === nSize / 2) expect(aRun.some((r) => r.nDepth === nSize / 2), sScramble).toBe(false);
    aRun.push(b);
  }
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

  it("keep the step's pieces solved and mix the rest about as a random state would", async () => {
    const rand = seededRandom(7);
    for (const nSize of A_SIZES)
      for (const sId of A_BIG_METHOD_TYPES) {
        const kept = M_KEPT[sId];
        let nFree = 0;
        let nHome = 0;
        let nLength = 0;
        let nBlocks = 0;
        for (let i = 0; i < 12; i++) {
          const sScramble = bigMethodScramble(sId, nSize, rand, await part3x3(sId, rand));
          expect(sScramble).toMatch(nSize === 5 ? /^([UDRLFB]w?[2']? ?)+$/ : /^(3?[UDRLFB]w?[2']? ?)+$/);
          // Merged: no layer block twice in a run of turns on one axis.
          // (Method scrambles may turn 3Uw and 3Dw in one run on 6x6: with the centers solved that is no rotation.)
          expectRunsWithoutRepeats(sScramble, nSize, false);
          const aTokens = sScramble.split(" ");
          nLength += aTokens.length;
          const st = nxnAfter(nSize, sScramble);
          nBlocks += blockShare(st, nSize, !kept.bCross);
          for (const s of st) {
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
        // A random state: about 0.04-0.07; one wide turn out and back around each trigger left 0.2-0.47, a blind
        // walk 0.25-0.32. The guided walk (L8E, Redux) measures 0.02-0.05 in 40-65 turns, plus the parity flip
        // and the 3x3x3 part: about 57-64 / 71-78 / 78-86. Yau cross and Hoya (random turns, approved as they
        // are) leave more.
        const bGuided = sId === "yaul8e" || sId === "redges";
        expect(nBlocks / 12, `${sId} ${nSize} blocks`).toBeLessThan(bGuided ? 0.08 : sId === "hoyacross" ? 0.3 : 0.16);
        expect(nLength / 12, `${sId} ${nSize}`).toBeLessThanOrEqual(bGuided ? 72 + 12 * (nSize - 5) : 90 + 25 * (nSize - 5));
      }
    // Dozens of guided walks with centre and cross solves: well over 5 s under coverage in CI.
  }, 60_000);

  it("leave each wing orbit odd about half the time, as a random state does (last-two-edges parity)", async () => {
    // Before: the shortest centre solution left the wings even 88-99 % of the time.
    const rand = seededRandom(5);
    for (const nSize of A_SIZES) {
      const kpuzzle = await (puzzles[`${nSize}x${nSize}x${nSize}`] as NonNullable<(typeof puzzles)["5x5x5"]>).kpuzzle();
      for (const sId of ["redges", "yaul8e"] as const) {
        const M_ODD = new Map<string, number>();
        const nRuns = 160;
        for (let i = 0; i < nRuns; i++) {
          const data = kpuzzle.algToTransformation(bigMethodScramble(sId, nSize, rand)).transformationData;
          for (const [sOrbit, orbit] of Object.entries(data)) {
            if (!sOrbit.startsWith("EDGES") || orbit.permutation.length !== 24) continue;
            const aSeen = new Array<boolean>(24).fill(false);
            let nSwaps = 0;
            for (let j = 0; j < 24; j++)
              for (let k = j; !aSeen[k]; k = orbit.permutation[k] as number) {
                aSeen[k] = true;
                if (k !== j) nSwaps++;
              }
            M_ODD.set(sOrbit, (M_ODD.get(sOrbit) ?? 0) + (nSwaps % 2));
          }
        }
        expect(M_ODD.size, `${sId} ${nSize}`).toBe(nSize === 5 ? 1 : 2);
        for (const [sOrbit, nOdd] of M_ODD) {
          expect(nOdd / nRuns, `${sId} ${nSize} ${sOrbit}`).toBeGreaterThan(0.35);
          expect(nOdd / nRuns, `${sId} ${nSize} ${sOrbit}`).toBeLessThan(0.65);
        }
      }
    }
  }, 60_000);

  it("WCA scrambles: 60 / 80 / 100 turns up to 3Rw, no block twice per axis run; 5BLD ends with an orientation", () => {
    const rand = seededRandom(3);
    for (const nSize of A_SIZES)
      for (let i = 0; i < 50; i++) {
        const sScramble = randomMoveScramble(nSize, rand);
        expect(sScramble).toMatch(nSize === 5 ? /^([UDRLFB]w?[2']? ?)+$/ : /^(3?[UDRLFB]w?[2']? ?)+$/);
        expect(sScramble.split(" ")).toHaveLength(60 + 20 * (nSize - 5));
        expectRunsWithoutRepeats(sScramble, nSize);
      }
    for (let i = 0; i < 20; i++) {
      const aTokens = bld5Scramble(rand).split(" ");
      expect(aTokens.length).toBeGreaterThanOrEqual(60);
      expect(aTokens.slice(60).every((s) => /^3[RFU]w[2']?$/.test(s))).toBe(true);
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
          const data = kpuzzle.defaultPattern().applyAlg(bigMethodScramble(sId, nSize, rand, await part3x3(sId, rand))).patternData;
          for (const [sOrbit, orbit] of Object.entries(data)) {
            // The fixed centers (an orbit of 6) are ordered differently in cubing.js; the sticker model checks them.
            if (!sOrbit.startsWith("CENTERS") || orbit.pieces.length === 6) continue;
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
