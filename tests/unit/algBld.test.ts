import { cube3x3x3 } from "cubing/puzzles";
import { KPattern } from "cubing/kpuzzle";
import { describe, expect, it } from "vitest";
import { bldMoves, bldState, M_SPEFFZ, type BldCase } from "@/lib/algs/bld";
import { A_CORNER_BUFFERS, A_EDGE_BUFFERS, BLD_DEFAULTS, bldTrainerSchema, bufferOrder } from "@/lib/algs/bldScheme";
import { checkAlg, shownAlg } from "@/lib/algs/check";
import { applyFaceAlg, encodeState } from "@/lib/algs/cube";
import { expandAlg, simplifyMoves } from "@/lib/algs/notation";
import { nxnAfter, nxnCase } from "@/lib/algs/nxn";
import { setupMoves } from "@/lib/algs/setupMoves";
import { A_ALG_SETS, caseSetup, getAlgSet, groupsOf, isFolded, joinTurns, setsOf, type AlgCase } from "@/lib/algs/sets";
import { learnStateSchema } from "@/lib/algs/learn";
import { selectedOf, parseTrainer } from "@/lib/algs/trainer";
import { algGoal } from "@/lib/smartcube/goals";
import { solvedState, type CubeState } from "@/lib/scramble/subsets";

const A_BLD = A_ALG_SETS.filter((s) => s.puzzle === "bld");
const S_SOLVED = encodeState(solvedState());
const byName = (a: readonly AlgCase[], sName: string) => a.find((c) => c.sName === sName) as AlgCase;
const byLabel = (a: readonly AlgCase[], sLabel: string) => a.find((c) => c.bld?.sLabel === sLabel) as AlgCase;
const expanded = (s: string) => {
  const read = expandAlg(s);
  return "sMoves" in read ? read.sMoves : `bad ${read.sBad}`;
};

describe("commutator notation", () => {
  it("spells out set-up, commutator, groups and chains", () => {
    expect(expanded("U': [R' D R, U']")).toBe("U' R' D R U' R' D' R U2");
    expect(expanded("[U R U', M2]")).toBe("U R U' M2 U R' U' M2");
    expect(expanded("[U: [R, D]]")).toBe("U R D R' D' U'");
    expect(expanded("[R, D].[U, F]")).toBe("R D R' D' U F U' F'");
    expect(expanded("(R U2\u2019) Rw2'")).toBe("R U2 Rw2");
    expect(expanded("")).toBe("");
  });

  it("names what it cannot read", () => {
    expect(expandAlg("R Q U")).toEqual({ sBad: "Q" });
    expect(expandAlg("[R, U")).toEqual({ sBad: "[" });
    expect(expandAlg("(R]")).toEqual({ sBad: "(" });
    expect(expandAlg("R, U ]")).toEqual({ sBad: "]" });
    expect(expandAlg("[R, Q]")).toEqual({ sBad: "Q]" });
  });

  it("joins turns of one layer, also past a layer beside it", () => {
    expect(simplifyMoves(["R", "R"])).toEqual(["R2"]);
    expect(simplifyMoves(["R", "L", "R'"])).toEqual(["L"]);
    expect(simplifyMoves(["R", "U", "R'"])).toEqual(["R", "U", "R'"]);
  });
});

describe("3BLD sets", () => {
  it("have the announced number of different cases, each with up to four algorithms", async () => {
    expect(A_BLD.map((s) => s.nCases)).toEqual([1008, 1760, 38, 21, 812]);
    expect(setsOf("bld").map((s) => s.sKey)).toEqual(["bldc", "blde", "orozco", "m2", "bldpar"]);
    for (const set of A_BLD) {
      const aCases = await set.load();
      expect(aCases, set.sId).toHaveLength(set.nCases);
      expect(new Set(aCases.map((c) => c.sName)).size, set.sId).toBe(set.nCases);
      expect(new Set(aCases.map((c) => c.bld?.sLabel)).size, set.sId).toBe(set.nCases);
      expect(new Set(aCases.map((c) => encodeState(bldState(c.bld as BldCase)))).size, set.sId).toBe(set.nCases);
      for (const c of aCases) {
        expect(c.aAlgs.length, c.sName).toBeLessThanOrEqual(4);
        expect(new Set(c.aAlgs).size, c.sName).toBe(c.aAlgs.length);
      }
    }
  });

  it("every algorithm of every case solves the cube of its letters (cubing.js)", async () => {
    const kpuzzle = await cube3x3x3.kpuzzle();
    const solved = kpuzzle.defaultPattern();
    for (const set of A_BLD)
      for (const c of await set.load()) {
        const state = bldState(c.bld as BldCase);
        const start = new KPattern(kpuzzle, { ...solved.patternData, EDGES: state.EDGES, CORNERS: state.CORNERS });
        for (const sAlg of c.aAlgs) {
          const after = start.applyAlg(bldMoves(c, sAlg));
          // Some hold the cube differently at the end; that is still a solved cube.
          expect(after.experimentalIsSolved({ ignorePuzzleOrientation: true, ignoreCenterOrientation: true }), `${set.sId} ${c.bld?.sLabel}: ${sAlg}`).toBe(true);
        }
      }
  }, 120_000);

  it("name the case as it is memorised: buffer to the first letter, then the second", async () => {
    const edges = await getAlgSet("blde").load();
    // UF -> UB -> UR: the piece at UF belongs to UB, the one there to UR.
    const c = byLabel(edges, "UF AB");
    expect(c.bld?.sPieces).toBe("UB UR");
    expect(c.sSub).toBe("UF A");
    const state = bldState(c.bld as BldCase);
    expect([state.EDGES.pieces[0], state.EDGES.pieces[2], state.EDGES.pieces[1]]).toEqual([2, 1, 0]);
    expect(groupsOf(edges)).toEqual([...A_EDGE_BUFFERS]);
    expect(groupsOf(await getAlgSet("bldc").load())).toEqual([...A_CORNER_BUFFERS]);
    // Full floating: every buffer only has what the ones before it leave over.
    expect([...A_EDGE_BUFFERS].map((s) => edges.filter((x) => x.sGroup === s).length)).toEqual([440, 360, 288, 224, 168, 120, 80, 48, 24, 8]);
  });

  it("follow the user's buffers and letters; the stored names stay", async () => {
    const set = getAlgSet("blde");
    const aDefault = await set.load();
    const aOwn = await set.load({ aCorners: [], aEdges: ["DF"], mLetters: { UB: "Q", UR: "XY" } });
    expect(groupsOf(aOwn)[0]).toBe("DF");
    expect(aOwn.filter((c) => c.sGroup === "DF")).toHaveLength(440);
    expect(new Set(aOwn.map((c) => c.sName))).toEqual(new Set(aDefault.map((c) => c.sName)));
    const c = byLabel(aOwn, "DF QXY");
    expect(c.bld?.sPieces).toBe("UB UR");
    // The same cube however it is named.
    for (const x of aOwn) expect(encodeState(bldState(x.bld as BldCase))).toBe(encodeState(bldState(byName(aDefault, x.sName).bld as BldCase)));
  });

  it("M2: each target, solved with one more M2", async () => {
    const aCases = await getAlgSet("m2").load();
    expect(groupsOf(aCases)).toEqual(["U layer", "Middle layer", "D layer", "M slice"]);
    const c = byName(aCases, "DR");
    expect(c.bld).toMatchObject({ sLabel: "Target V", sLetters: "V", sAfter: "M2" });
    expect(bldMoves(c, c.sAlg)).toBe("U R2 U' M2 U R2 U' M2");
    // The set-up joins with the M2 that ends the target on the M slice.
    expect(setupMoves(getAlgSet("m2"), byName(aCases, "FU"), byName(aCases, "FU").sAlg)).not.toContain("M2 M2");
    const goal = algGoal("m2") as (s: CubeState) => boolean;
    expect(goal(solvedState())).toBe(true);
    expect(goal(applyFaceAlg(solvedState(), "R2 L2") as CubeState)).toBe(true);
    expect(goal(applyFaceAlg(solvedState(), "R2") as CubeState)).toBe(false);
  });

  it("Orozco: both directions through the helper, and its twists", async () => {
    const aCases = await getAlgSet("orozco").load();
    expect(groupsOf(aCases)).toEqual(["1st target", "2nd target", "Twist"]);
    expect(groupsOf(aCases).map((s) => aCases.filter((c) => c.sGroup === s).length)).toEqual([18, 18, 2]);
    const corners = await getAlgSet("bldc").load();
    expect(byLabel(aCases, "1st target D").sAlg).toBe(byLabel(corners, "UFR DB").sAlg);
    expect(byLabel(aCases, "2nd target D").sAlg).toBe(byLabel(corners, "UFR BD").sAlg);
    // The twists are the target memorised on the helper: buffer to RUB, then home to UBR.
    expect(aCases.filter((c) => c.sGroup === "Twist").map((c) => c.bld?.sPieces)).toEqual(["RUB", "BUR"]);
    // Orozco keeps its buffer, whatever the order of the commutators is.
    const aOwn = await getAlgSet("orozco").load({ ...BLD_DEFAULTS, aCorners: ["UBL"] });
    expect(aOwn.map((c) => c.sName)).toEqual(aCases.map((c) => c.sName));
  });

  it("parities: corner target within an edge swap, UF-UR first", async () => {
    const aCases = await getAlgSet("bldpar").load();
    expect(aCases[0]?.sSub).toBe("UFR UF-UR");
    expect(aCases[0]?.bld?.sLabel).toBe("UFR UF-UR A");
    expect(groupsOf(aCases).slice(0, 2)).toEqual(["UFR", "UFL"]);
  });

  it("scrambles set the case up, a different one each time, without AUF", async () => {
    for (const set of A_BLD) {
      const aCases = await set.load();
      const c = aCases[7] as AlgCase;
      const a = Array.from({ length: 30 }, () => caseSetup(set, c, true));
      const aAfter = a.map((s) => {
        if (s.puzzle !== "333" || !s.sAfter) throw new Error("3x3 with turns after it expected");
        // The solver's part leads to the state, the turns after it to the case.
        expect(encodeState(applyFaceAlg(s.state, s.sAfter) as CubeState)).toBe(encodeState(bldState(c.bld as BldCase)));
        const [s1, s2] = s.sAfter.split(" ") as [string, string];
        expect(["UD", "RL", "FB"].some((x) => x.includes(s1[0] as string) && x.includes(s2[0] as string))).toBe(false);
        return s.sAfter;
      });
      expect(new Set(aAfter).size).toBeGreaterThan(10);
    }
    expect(joinTurns("R U2 F", "F R")).toBe("R U2 F2 R");
    expect(joinTurns("R U F", "F' R")).toBe("R U R");
  });

  it("checks own algorithms: exactly this case, moves or commutators", async () => {
    const set = getAlgSet("blde");
    const c = byLabel(await set.load(), "UF AB");
    for (const s of c.aAlgs) expect(checkAlg(set, c, s), s).toEqual({ bOk: true });
    expect(checkAlg(set, c, bldMoves(c, c.sAlg))).toEqual({ bOk: true });
    expect(checkAlg(set, c, `${bldMoves(c, c.sAlg)} U`)).toEqual({ bOk: false, sWhy: "Doesn't solve this case" });
    expect(checkAlg(set, c, "R Q")).toEqual({ bOk: false, sWhy: 'Unknown move "Q"' });
    expect(shownAlg(set, c, "U R U'")).toBe("U R U'");
    const m2 = getAlgSet("m2");
    const dr = byName(await m2.load(), "DR");
    expect(checkAlg(m2, dr, "U R2 U' M2 U R2 U'")).toEqual({ bOk: true });
  });

  it("a set starts with the first buffer chosen; the other sets do not fold", async () => {
    const aCases = await getAlgSet("bldc").load();
    expect(selectedOf(parseTrainer({}), "bldc", aCases)).toHaveLength(378);
    expect(isFolded(getAlgSet("bldc"))).toBe(true);
    expect(isFolded(getAlgSet("sq1pbl"))).toBe(true);
    expect(isFolded(getAlgSet("m2"))).toBe(false);
    expect(algGoal("bldc")?.(solvedState())).toBe(true);
  });

  it("the learn progress of every set together is kept", async () => {
    const m: Record<string, number[]> = {};
    for (const set of A_ALG_SETS) for (const c of await set.load()) m[`${set.sId}:${c.sName}`] = [5, 20_800, 20_790, 20_700];
    expect(Object.keys(learnStateSchema.parse(m))).toHaveLength(Object.keys(m).length);
  });
});

describe("buffers and letters", () => {
  it("completes a stored order and drops broken settings", () => {
    expect(bufferOrder(["UBL", "nope", "UBL"], A_CORNER_BUFFERS)).toEqual(["UBL", "UFR", "UFL", "UBR", "RDF", "FDL"]);
    expect(bldTrainerSchema.parse(undefined)).toEqual(BLD_DEFAULTS);
    expect(bldTrainerSchema.parse({ aEdges: 3, mLetters: { UF: "Z" } })).toEqual({ ...BLD_DEFAULTS, mLetters: { UF: "Z" } });
    expect(Object.keys(M_SPEFFZ)).toHaveLength(48);
    expect([M_SPEFFZ.UFR, M_SPEFFZ.UF, M_SPEFFZ.DBL, M_SPEFFZ.LB]).toEqual(["C", "C", "X", "H"]);
  });

  it("the solved cube has no name for a case", () => {
    expect(encodeState(bldState({ sLabel: "", sLetters: "", sPieces: "", aFound: [] }))).toBe(S_SOLVED);
    expect(nxnAfter(3, "")).toEqual(nxnCase(3, ""));
  });
});
