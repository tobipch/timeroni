import { Alg } from "cubing/alg";
import { KPattern } from "cubing/kpuzzle";
import { cube3x3x3, puzzles } from "cubing/puzzles";
import { describe, expect, it } from "vitest";
import { applyFaceAlg, compose, decodeState, encodeState, invertFaceAlg, topStickers, uState, withAuf, type Face } from "@/lib/algs/cube";
import {
  A_PYRAMINX_SPOTS,
  applyPyraminxAlg,
  composePyraminx,
  decodePyraminx,
  edgeSpots,
  encodePyraminx,
  invertPyraminxAlg,
  netCorners,
  pyraminxStickers,
} from "@/lib/algs/pyraminx";
import { A_ALG_SETS, caseSetup, cornerShape, getAlgSet, groupsOf, pllCases, pyraminxCaseStickers, type AlgCase, type AlgSet } from "@/lib/algs/sets";
import { solvedCube, applyScramble } from "@/lib/scramble/bldMemo";
import { solvedPyraminx, turnVertex, type PyraminxState } from "@/lib/scramble/pyraminx";
import { solvedState, type CubeState } from "@/lib/scramble/subsets";

/** The sets built from our own search (stored states); the others are tested in algPuzzles.test.ts. */
const A_OWN = A_ALG_SETS.filter((s) => s.puzzle === "333" || s.puzzle === "222" || s.puzzle === "pyram");

const mCases = new Map<string, AlgCase[]>();
async function casesOf(set: AlgSet): Promise<AlgCase[]> {
  const aCached = mCases.get(set.sId);
  if (aCached) return aCached;
  const aCases = await set.load();
  mCases.set(set.sId, aCases);
  return aCases;
}

/** Applies an algorithm with cubing.js (any notation) to a state; centers must stay home. */
async function after(state: CubeState, sAlg: string): Promise<CubeState> {
  const kpuzzle = await cube3x3x3.kpuzzle();
  const solved = kpuzzle.defaultPattern();
  const data = new KPattern(kpuzzle, {
    ...solved.patternData,
    EDGES: state.EDGES,
    CORNERS: state.CORNERS,
  }).applyAlg(sAlg).patternData;
  expect(data.CENTERS, sAlg).toEqual(solved.patternData.CENTERS);
  return {
    EDGES: data.EDGES as CubeState["EDGES"],
    CORNERS: data.CORNERS as CubeState["CORNERS"],
  };
}

const atU = (orbitPieces: readonly number[], k: number, nTop = 4) => orbitPieces.every((p, i) => (i < nTop ? p === (i + k) % 4 : p === i));
const cornersSolvedAtU = (s: CubeState) => s.CORNERS.orientation.every((n) => n === 0) && [0, 1, 2, 3].some((k) => atU(s.CORNERS.pieces, k));
const edgesKept = (s: CubeState, aSlots: number[]) => aSlots.every((i) => s.EDGES.pieces[i] === i && s.EDGES.orientation[i] === 0);
const llSolved = (s: CubeState) => [0, 1, 2, 3].some((k) => atU(s.CORNERS.pieces, k) && atU(s.EDGES.pieces, k)) && [...s.CORNERS.orientation, ...s.EDGES.orientation].every((n) => n === 0);
const F2L_EDGES = [4, 5, 6, 7, 8, 9, 10, 11];

/** What each set's algorithm must reach from its case. */
const M_GOAL: Record<string, (s: CubeState) => boolean> = {
  pll: llSolved,
  zbll: llSolved,
  oll: (s) => edgesKept(s, F2L_EDGES) && s.EDGES.orientation.every((n) => n === 0) && s.CORNERS.orientation.every((n) => n === 0) && s.CORNERS.pieces.slice(4).every((p, i) => p === i + 4),
  coll: (s) => cornersSolvedAtU(s) && edgesKept(s, F2L_EDGES) && s.EDGES.orientation.every((n) => n === 0),
  cmll: (s) => cornersSolvedAtU(s) && edgesKept(s, [5, 7, 8, 9, 10, 11]),
  cll: cornersSolvedAtU,
  eg1: cornersSolvedAtU,
  eg2: cornersSolvedAtU,
};

function pyraminxSolvedAtU(s: PyraminxState): boolean {
  return [0, 1, 2].some((k) => {
    const goal = turnVertex(solvedPyraminx(), 0, k);
    return JSON.stringify([s.EDGES, s.CORNERS.orientation]) === JSON.stringify([goal.EDGES, goal.CORNERS.orientation]);
  });
}

/** Classes up to U turns before and after (2x2: also the bottom); for the uniqueness check. */
function classKey(set: AlgSet, sState: string): string {
  if (set.puzzle === "pyram") {
    const top = (k: number) => turnVertex(solvedPyraminx(), 0, k);
    const s = decodePyraminx(sState);
    return [0, 1, 2].map((a) => encodePyraminx(composePyraminx(composePyraminx(top(a), s), top((3 - a) % 3)))).sort()[0] as string;
  }
  const state = decodeState(sState);
  const aTurns = set.puzzle === "222" ? [0, 1, 2, 3].flatMap((u) => [0, 1, 2, 3].map((d) => applyFaceAlg(uState(u), ["", "D", "D2", "D'"][d] as string) as CubeState)) : [0, 1, 2, 3].map(uState);
  const bCornersOnly = set.puzzle === "222" || ["coll", "cmll"].includes(set.sId);
  const aKeys: string[] = [];
  for (const l of aTurns) for (const r of aTurns) aKeys.push(encodeState(compose(compose(l, state), r)).slice(bCornersOnly ? 24 : 0));
  if (set.sId === "oll") {
    // OLL: only the orientation pattern matters.
    const s = decodeState(sState);
    return [0, 1, 2, 3]
      .map((r) => {
        const e = s.EDGES.orientation.slice(0, 4);
        const c = s.CORNERS.orientation.slice(0, 4);
        return [...e.slice(r), ...e.slice(0, r), ...c.slice(r), ...c.slice(0, r)].join("");
      })
      .sort()[0] as string;
  }
  return aKeys.sort()[0] as string;
}

describe("alg sets", () => {
  it("have the announced number of different cases with unique names and groups", async () => {
    for (const set of A_OWN) {
      const aCases = await casesOf(set);
      expect(aCases, set.sId).toHaveLength(set.nCases);
      expect(new Set(aCases.map((c) => c.sName)).size, set.sId).toBe(set.nCases);
      expect(new Set(aCases.map((c) => classKey(set, c.sState))).size, set.sId).toBe(set.nCases);
      expect(groupsOf(aCases).length, set.sId).toBeGreaterThan(1);
      for (const c of aCases) expect(c.sName.length, c.sName).toBeLessThanOrEqual(16);
    }
    expect(getAlgSet("nope").sId).toBe("pll");
    expect(getAlgSet("zbll").nCases).toBe(472);
  });

  it("solve their cases: every algorithm reaches the set's goal from the stored state", async () => {
    for (const set of A_OWN.filter((s) => s.puzzle !== "pyram")) {
      const goal = M_GOAL[set.sId] as (s: CubeState) => boolean;
      for (const c of await casesOf(set)) expect(goal(await after(decodeState(c.sState), c.sBase)), `${set.sId} ${c.sName}`).toBe(true);
    }
  });

  it("store the state each OLL / PLL algorithm sets up", async () => {
    const kpuzzle = await cube3x3x3.kpuzzle();
    for (const sId of ["oll", "pll"]) {
      for (const c of await casesOf(getAlgSet(sId))) {
        const data = kpuzzle.defaultPattern().applyAlg(new Alg(c.sBase).invert()).patternData;
        expect(
          encodeState({
            EDGES: data.EDGES as CubeState["EDGES"],
            CORNERS: data.CORNERS as CubeState["CORNERS"],
          }),
          c.sName,
        ).toBe(c.sState);
      }
    }
    expect(pllCases().find((c) => c.sName === "T")?.sGroup).toBe("Adjacent");
    expect(pllCases().find((c) => c.sName === "Gc")?.sGroup).toBe("G perms");
  });

  it("L4E: cubing.js agrees with the piece model, and every algorithm solves its case", async () => {
    const kpuzzle = await (puzzles.pyraminx as NonNullable<typeof puzzles.pyraminx>).kpuzzle();
    for (const c of await casesOf(getAlgSet("l4e"))) {
      const state = decodePyraminx(c.sState);
      const solvedByModel = applyPyraminxAlg(state, c.sBase) as PyraminxState;
      expect(pyraminxSolvedAtU(solvedByModel), c.sName).toBe(true);
      const data = new KPattern(kpuzzle, {
        ...kpuzzle.defaultPattern().patternData,
        EDGES: state.EDGES,
        CORNERS: state.CORNERS,
      }).applyAlg(c.sBase).patternData;
      expect(data.EDGES, c.sName).toEqual(solvedByModel.EDGES);
      expect(data.CORNERS?.orientation, c.sName).toEqual(solvedByModel.CORNERS.orientation);
      // The diagram shows the stored state: its top turn, then the inverse algorithm.
      const aStickers = pyraminxCaseStickers(c);
      expect(aStickers).toHaveLength(36);
    }
    expect(applyPyraminxAlg(solvedPyraminx(), "u r' b l")?.CORNERS2.orientation).toEqual([1, 1, 2, 1]);
    expect(invertPyraminxAlg("R U' L")).toBe("L' U R'");
    // A case whose stored state is not reached by the algorithm's inverse still draws something.
    expect(
      pyraminxCaseStickers({
        sName: "x",
        sGroup: "x",
        sAlg: "R",
        aAlgs: ["R"],
        bSourced: false,
        sBase: "R",
        sState: "0123450000000000",
      }),
    ).toHaveLength(36);
  });
});

describe("case setups (scrambles)", () => {
  it("set up each case with random U turns; the algorithm solves it after the pre-AUF", async () => {
    let nSeed = 7;
    const rand = () => {
      nSeed = (nSeed * 16807) % 2147483647;
      return nSeed / 2147483647;
    };
    for (const set of A_OWN) {
      const aCases = await casesOf(set);
      for (const c of aCases.slice(0, 12)) {
        const setup = caseSetup(set, c, true, rand);
        if (setup.puzzle === "pyram") {
          // Some top turn first, then the algorithm.
          const bSolvable = ["", "U", "U'"].some((sPre) => pyraminxSolvedAtU(applyPyraminxAlg(setup.state, `${sPre} ${c.sBase}`) as PyraminxState));
          expect(bSolvable, `${set.sId} ${c.sName}`).toBe(true);
          expect(setup.state.CORNERS2.orientation.every((n) => n >= 0 && n < 3)).toBe(true);
          continue;
        }
        if (setup.puzzle !== "222" && setup.puzzle !== "333") throw new Error(`${set.sId}: unexpected set-up`);
        const state: CubeState = setup.puzzle === "222" ? { EDGES: solvedState().EDGES, CORNERS: setup.corners } : setup.state;
        const goal = M_GOAL[set.sId] as (s: CubeState) => boolean;
        let bSolvable = false;
        for (const sPre of ["", "U", "U2", "U'"]) if (goal(await after(state, `${sPre} ${c.sBase}`))) bSolvable = true;
        expect(bSolvable, `${set.sId} ${c.sName}`).toBe(true);
      }
    }
  });

  it("keep the case without AUF and randomise only what the set leaves open", async () => {
    const oll = getAlgSet("oll");
    const c = (await casesOf(oll))[0] as AlgCase;
    const setup = caseSetup(oll, c, false, () => 0.3);
    if (setup.puzzle !== "333") throw new Error("3x3 expected");
    expect(setup.state.EDGES.orientation).toEqual(decodeState(c.sState).EDGES.orientation);
    const zbll = getAlgSet("pll");
    const t = (await casesOf(zbll))[0] as AlgCase;
    const exact = caseSetup(zbll, t, false);
    expect(exact.puzzle === "333" && encodeState(exact.state)).toBe(t.sState);
    const l4e = getAlgSet("l4e");
    const p = (await casesOf(l4e))[0] as AlgCase;
    const pyra = caseSetup(l4e, p, false, () => 0.5);
    expect(pyra.puzzle === "pyram" && encodePyraminx(pyra.state)).toBe(p.sState);
  });
});

describe("cube helpers", () => {
  it("encode, decode, compose and turn the top", () => {
    const s = applyFaceAlg(solvedState(), "R U F' D2 L B") as CubeState;
    expect(decodeState(encodeState(s))).toEqual(s);
    expect(compose(solvedState(), s)).toEqual(s);
    expect(compose(uState(1), uState(3))).toEqual(solvedState());
    expect(withAuf(solvedState(), 1, 1)).toEqual(solvedState());
    expect(withAuf(solvedState(), 0, 2)).toEqual(uState(2));
    expect(applyFaceAlg(solvedState(), "R x")).toBeNull();
    expect(invertFaceAlg("R U2 F'")).toBe("F U2 R'");
    expect(applyFaceAlg(s, invertFaceAlg("R U F' D2 L B"))).toEqual(solvedState());
  });

  it("names corner shapes like the OLL cases", () => {
    const shape = (sAlg: string) => cornerShape(applyFaceAlg(solvedState(), invertFaceAlg(sAlg)) as CubeState);
    expect(shape("R U R' U R U2 R'")).toBe("Sune");
    expect(shape("R U2 R' U' R U' R'")).toBe("Antisune");
    expect(shape("R U2 R' U' R U R' U' R U' R'")).toBe("H");
    expect(shape("R U2 R2 U' R2 U' R2 U2 R")).toBe("Pi");
    expect(shape("R2 D' R U2 R' D R U2 R")).toBe("U");
    const twisted = (a: number[]) =>
      cornerShape({
        ...solvedState(),
        CORNERS: {
          pieces: [0, 1, 2, 3, 4, 5, 6, 7],
          orientation: [...a, 0, 0, 0, 0],
        },
      });
    expect([twisted([1, 2, 0, 0]), twisted([2, 1, 0, 0])].sort()).toEqual(["T", "U"]);
    expect(shape("R U R' U' R' F R2 U' R' U' R U R' F'")).toBe("O");
    expect(
      cornerShape({
        ...solvedState(),
        CORNERS: {
          pieces: [0, 1, 2, 3, 4, 5, 6, 7],
          orientation: [1, 0, 2, 0, 0, 0, 0, 0],
        },
      }),
    ).toBe("L");
  });

  it("draws the top layer as the 54-sticker model sees it", () => {
    const M_NORMAL_FACE: Record<string, Face> = {
      "0,1,0": "U",
      "0,-1,0": "D",
      "1,0,0": "R",
      "-1,0,0": "L",
      "0,0,1": "F",
      "0,0,-1": "B",
    };
    for (const sAlg of ["R U R' U'", "F R U' R' U' R U R' F' R U R' U' R' F R F'", "L' B2 D R F2 U' B L2"]) {
      const s = topStickers(applyFaceAlg(solvedState(), sAlg) as CubeState);
      const aStickers = solvedCube();
      applyScramble(aStickers, sAlg);
      const at = (pos: number[], normal: number[]) => {
        const st = aStickers.find((x) => x.pos.join() === pos.join() && x.normal.join() === normal.join());
        return M_NORMAL_FACE[(st?.home.split("|")[1] as string).split(",").map(Number).join(",")];
      };
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) expect(s.aTop[i]?.[j], `${sAlg} top ${i}${j}`).toBe(at([j - 1, 1, i - 1], [0, 1, 0]));
        expect(s.B[i], `${sAlg} B${i}`).toBe(at([i - 1, 1, -1], [0, 0, -1]));
        expect(s.F[i], `${sAlg} F${i}`).toBe(at([i - 1, 1, 1], [0, 0, 1]));
        expect(s.R[i], `${sAlg} R${i}`).toBe(at([1, 1, i - 1], [1, 0, 0]));
        expect(s.L[i], `${sAlg} L${i}`).toBe(at([-1, 1, i - 1], [-1, 0, 0]));
      }
    }
  });

  it("turns Pyraminx stickers the way cubing.js turns the pieces", () => {
    expect(A_PYRAMINX_SPOTS).toHaveLength(36);
    const solved = pyraminxStickers("") as number[];
    // cubing.js: U takes the U-R edge to U-L; R takes U-R to R-B; L takes U-L to L-R; B takes U-B to B-L.
    for (const [sMove, aFrom, aTo] of [
      ["U", [0, 2], [0, 3]],
      ["R", [0, 2], [2, 1]],
      ["L", [0, 3], [3, 2]],
      ["B", [0, 1], [1, 3]],
    ] as const) {
      const turned = pyraminxStickers(sMove) as number[];
      const aBefore = edgeSpots(aFrom[0], aFrom[1])
        .map((i) => solved[i])
        .sort();
      const aAfter = edgeSpots(aTo[0], aTo[1])
        .map((i) => turned[i])
        .sort();
      expect(aAfter, sMove).toEqual(aBefore);
    }
    expect(pyraminxStickers("U U U")).toEqual(solved);
    expect(pyraminxStickers("u u u")).toEqual(solved);
    expect(pyraminxStickers("u")).not.toEqual(solved);
    expect(pyraminxStickers("F")).toBeNull();
    for (let nFace = 0; nFace < 4; nFace++) expect(netCorners(nFace)).toHaveLength(3);
  });

  it("matches cubing.js's Pyraminx moves", async () => {
    const kpuzzle = await (puzzles.pyraminx as NonNullable<typeof puzzles.pyraminx>).kpuzzle();
    const sAlg = "R U' L B R' L' U B'";
    const mine = applyPyraminxAlg(solvedPyraminx(), sAlg) as PyraminxState;
    const theirs = kpuzzle.defaultPattern().applyAlg(sAlg).patternData;
    expect(theirs.EDGES).toEqual(mine.EDGES);
    expect(theirs.CORNERS?.orientation).toEqual(mine.CORNERS.orientation);
  });
});
