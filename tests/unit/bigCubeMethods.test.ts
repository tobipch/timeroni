import { puzzles } from "cubing/puzzles";
import { describe, expect, it } from "vitest";
import { nxnAfter, type Sticker } from "@/lib/algs/nxn";
import { A_BIG_METHOD_TYPES, bigMethodScramble, bld5Scramble, randomMoveScramble, type BigMethodTypeId } from "@/lib/scramble/bigCubeMethods";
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

/**
 * Share of pairs of edge pieces (wings, midges) on one edge that still look alike (same colours, same way
 * round): neighbours only (blocks an unmixed scramble leaves), or (bAll) any two pieces on the edge, e.g.
 * the two wings of one edge around a wrong midge (user report 2026-12-21). Edges in the U layer count only
 * when bTop.
 */
function blockShare(st: readonly Sticker[], nSize: number, bTop: boolean, bAll = false): number {
  const nH = (nSize - 1) / 2;
  const look = (a: readonly Sticker[]) => a.map((s) => faceOf(s.n) + s.c).sort().join("");
  const mEdges = new Map<string, Map<number, Sticker[]>>();
  for (const s of st) {
    const nAlong = [0, 1, 2].find((d) => Math.abs(s.p[d] as number) !== nH);
    if (nAlong === undefined || [0, 1, 2].filter((d) => Math.abs(s.p[d] as number) === nH).length !== 2) continue;
    if (!bTop && s.p[1] === nH) continue;
    const sEdge = s.p.map((v, d) => (d === nAlong ? "*" : v)).join(",");
    const mEdge = mEdges.get(sEdge) ?? new Map<number, Sticker[]>();
    mEdges.set(sEdge, mEdge.set(s.p[nAlong] as number, [...(mEdge.get(s.p[nAlong] as number) ?? []), s]));
  }
  let nPairs = 0;
  let nAlike = 0;
  for (const mEdge of mEdges.values()) {
    const aPieces = [...mEdge.entries()].sort(([a], [b]) => a - b).map(([, a]) => look(a));
    for (let i = 0; i < aPieces.length; i++)
      for (let j = i + 1; j < (bAll ? aPieces.length : Math.min(i + 2, aPieces.length)); j++) {
        nPairs++;
        if (aPieces[i] === aPieces[j]) nAlike++;
      }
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

  it("keep the step's pieces solved and mix the rest about as a random state would", () => {
    const rand = seededRandom(7);
    for (const nSize of A_SIZES)
      for (const sId of A_BIG_METHOD_TYPES) {
        const kept = M_KEPT[sId];
        let nFree = 0;
        let nHome = 0;
        let nLength = 0;
        let nBlocks = 0;
        let nAllPairs = 0;
        for (let i = 0; i < 12; i++) {
          const sScramble = bigMethodScramble(sId, nSize, rand);
          expect(sScramble).toMatch(nSize === 5 ? /^([UDRLFB]w?[2']? ?)+$/ : /^(3?[UDRLFB]w?[2']? ?)+$/);
          // Merged: no layer block twice in a run of turns on one axis.
          // (Method scrambles may turn 3Uw and 3Dw in one run on 6x6: with the centers solved that is no rotation.)
          expectRunsWithoutRepeats(sScramble, nSize, false);
          const aTokens = sScramble.split(" ");
          nLength += aTokens.length;
          const st = nxnAfter(nSize, sScramble);
          nBlocks += blockShare(st, nSize, !kept.bCross);
          nAllPairs += blockShare(st, nSize, !kept.bCross, true);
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
        // walk 0.25-0.32. The guided walk (L8E, Redux) with 22 / 26 / 30 steps, the parity and 8 outer turns measures
        // 0.02-0.06, shorter than WCA scrambles. Yau cross and Hoya (random turns, approved as they are) leave more.
        const bGuided = sId === "yaul8e" || sId === "redges";
        expect(nBlocks / 12, `${sId} ${nSize} blocks`).toBeLessThan(bGuided ? 0.08 : sId === "hoyacross" ? 0.3 : 0.16);
        // Any two pieces on one edge (e.g. two matching wings around a wrong midge): WCA scrambles 0.036-0.043;
        // a walk scored on neighbours only left 0.10-0.14 (user report 2026-12-21), now 0.02-0.05.
        if (bGuided) expect(nAllPairs / 12, `${sId} ${nSize} all pairs`).toBeLessThan(0.07);
        expect(nLength / 12, `${sId} ${nSize}`).toBeLessThanOrEqual(bGuided ? 54 + 11 * (nSize - 5) : 90 + 25 * (nSize - 5));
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
          const data = kpuzzle.defaultPattern().applyAlg(bigMethodScramble(sId, nSize, rand)).patternData;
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
