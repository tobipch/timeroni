import { describe, expect, it } from "vitest";
import { bldMoves } from "@/lib/algs/bld";
import { preTurns, shownAlg } from "@/lib/algs/check";
import { barSide, decodeState, encodeState } from "@/lib/algs/cube";
import { applyFtoScramble, ftoPre } from "@/lib/algs/fto";
import { nxnAfter, nxnCase, nxnPre, nxnSolvesExactly } from "@/lib/algs/nxn";
import { applyPyraminxAlg, decodePyraminx, encodePyraminx, pyraminxStickers } from "@/lib/algs/pyraminx";
import { A_ALG_SETS, caseSetup, cubeCaseState, getAlgSet, netCaseState, pyraminxCaseStickers, type AlgCase, type AlgSet } from "@/lib/algs/sets";
import { setupMoves } from "@/lib/algs/setupMoves";
import { skewbCase, skewbDiagram } from "@/lib/algs/skewb";
import { sq1Setup } from "@/lib/algs/sq1";
import { applySquare1, solvedSquare1 } from "@/lib/scramble/square1";
import { scramble2x2 } from "@/lib/scramble/solve2x2";
import { solvedPyraminx } from "@/lib/scramble/pyraminx";
import { lastTurn } from "../../scripts/gen-algs/pictures";

const S_PYRA_SOLVED = encodePyraminx(solvedPyraminx());

/** The stickers of a Skewb that show the bottom face, by position. */
const A_SKEWB_BOTTOM = skewbCase("").flatMap((n, i) => (n === 5 ? [i] : []));

/** Case held as in its picture, then the algorithm, nothing in front: the last turn missing, null = not solved. */
function fromPicture(set: AlgSet, c: AlgCase, sAlg: string): string | null {
  if (set.puzzle === "333" || set.puzzle === "222") return lastTurn(set.sId, c.sState, sAlg);
  if (set.puzzle === "bld") return nxnSolvesExactly(3, nxnCase(3, bldMoves(c, c.sBase)), bldMoves(c, sAlg)) ? "" : null;
  if (set.puzzle === "pyram") return ["", "U", "U'"].find((s) => encodePyraminx(applyPyraminxAlg(decodePyraminx(c.sState), `${sAlg} ${s}`) as ReturnType<typeof solvedPyraminx>) === S_PYRA_SOLVED) ?? null;
  if (set.puzzle === "fto") return ftoPre(applyFtoScramble(c.sSetup as string) ?? [], sAlg) === "" ? "" : null;
  if (set.puzzle === "555") return nxnPre(5, nxnAfter(5, c.sSetup as string), sAlg) === "" ? "" : null;
  if (set.puzzle === "skewb") {
    // The solved layer is at the bottom, as drawn, and the picture is the case the algorithm solves.
    const state = skewbCase(sAlg);
    return new Set(A_SKEWB_BOTTOM.map((i) => state[i])).size === 1 && preFitsSkewb(c, sAlg) ? "" : null;
  }
  const after = applySquare1(applySquare1(solvedSquare1(), sq1Setup(sAlg)), sq1Setup(sq1Setup(sAlg)));
  return JSON.stringify(after) === JSON.stringify(solvedSquare1()) ? "" : null;
}
/** Same colours in the same places up to the names of the colours. */
const pattern = (a: readonly (number | string)[]) => a.map((x) => a.indexOf(x)).join();
const preFitsSkewb = (c: AlgCase, sAlg: string) => pattern(skewbCase(sAlg)) === pattern(skewbCase(c.sAlg)) && skewbDiagram(skewbCase(c.sAlg)) === c.sState;

describe("pictures and algorithms", () => {
  it("every listed algorithm of every set solves its case exactly as the picture is held; the first one completely", async () => {
    for (const set of A_ALG_SETS)
      for (const c of await set.load())
        for (const [i, sAlg] of c.aAlgs.entries()) {
          const sLast = fromPicture(set, c, sAlg);
          expect(sLast, `${set.sId} ${c.sName}: ${sAlg}`).not.toBeNull();
          if (i === 0) expect(sLast, `${set.sId} ${c.sName}: ${sAlg}`).toBe("");
          expect(preTurns(set, c, sAlg)).toBe("");
        }
  }, 120_000);

  it("the scramble without random AUF sets up the picture", async () => {
    for (const sId of ["pll", "zbll", "cll", "eg1", "eg2", "l4e"]) {
      const set = getAlgSet(sId);
      for (const c of await set.load()) {
        const setup = caseSetup(set, c, false);
        const sCode = setup.puzzle === "pyram" ? encodePyraminx(setup.state) : setup.puzzle === "333" ? encodeState(setup.state) : setup.puzzle === "222" ? encodeState({ ...decodeState(c.sState), CORNERS: setup.corners }) : "";
        expect(sCode, `${sId} ${c.sName}`).toBe(c.sState);
        // 2x2 scrambles turn R, U and F: the corner at the back left has to be home, or the case would be turned.
        if (setup.puzzle === "222") expect([setup.corners.pieces[6], setup.corners.orientation[6]]).toEqual([6, 0]);
      }
    }
  });

  it("a 2x2 scramble leads to the picture: the first algorithm works at once", async () => {
    for (const sId of ["cll", "eg1", "eg2"]) {
      const set = getAlgSet(sId);
      for (const c of (await set.load()).slice(0, 8)) {
        const setup = caseSetup(set, c, false);
        if (setup.puzzle !== "222") throw new Error("2x2 expected");
        expect(nxnPre(2, nxnAfter(2, scramble2x2(setup.corners)), c.sAlg, "all", true), `${sId} ${c.sName}`).toBe("");
      }
    }
  });

  it("an own algorithm turns picture, scramble and set-up to where it starts", async () => {
    for (const [sId, aPre] of [["pll", ["U", "y'"]], ["oll", ["y"]], ["cmll", ["U2"]], ["cll", ["y"]], ["eg1", ["y", "U", "y2 U'"]], ["eg2", ["y"]]] as const) {
      const set = getAlgSet(sId);
      for (const c of (await set.load()).slice(0, 15))
        for (const sPre of aPre) {
          // Not listed because of the double rotation, starts from another angle.
          const sOwn = `z z' ${sPre} ${c.sAlg}`;
          const sState = encodeState(cubeCaseState(set, c, sOwn));
          expect(lastTurn(sId, sState, sOwn), `${sId} ${c.sName} ${sPre}`).not.toBeNull();
          const setup = caseSetup(set, c, false, () => 0.3, sOwn);
          if (setup.puzzle === "222") expect(setup.corners).toEqual(cubeCaseState(set, c, sOwn).CORNERS);
        }
    }
    const l4e = getAlgSet("l4e");
    for (const c of await l4e.load()) {
      const sOwn = `U R R' ${c.sAlg}`;
      const setup = caseSetup(l4e, c, false, () => 0, sOwn);
      if (setup.puzzle !== "pyram") throw new Error("pyraminx expected");
      const bSolves = ["", "U", "U'"].some((s) => encodePyraminx(applyPyraminxAlg(setup.state, `${sOwn} ${s}`) as ReturnType<typeof solvedPyraminx>) === S_PYRA_SOLVED);
      expect(bSolves, c.sName).toBe(true);
      expect(pyraminxCaseStickers(l4e, c, sOwn)).toHaveLength(36);
      expect(pyraminxCaseStickers(l4e, c, sOwn).join() === pyraminxStickers("")?.join()).toBe(false);
    }
  });

  it("an own algorithm turns the nets of Skewb, 5x5 and FTO", async () => {
    const at = async (sId: string, n: number) => [getAlgSet(sId), (await getAlgSet(sId).load())[n] as AlgCase] as const;
    const [tcp, t] = await at("tcp", 0);
    const sTcp = `U ${t.sAlg}`;
    expect(ftoPre(applyFtoScramble(setupMoves(tcp, t, sTcp)) ?? [], sTcp)).toBe("");
    expect(netCaseState(tcp, t, sTcp)).toBe(applyFtoScramble(setupMoves(tcp, t, sTcp))?.join());
    expect(netCaseState(tcp, t, sTcp)).not.toBe(t.sState);
    const [l2e, e] = await at("l2e", 0);
    const sL2e = `U ${e.sAlg}`;
    expect(nxnPre(5, nxnAfter(5, setupMoves(l2e, e, sL2e)), sL2e)).toBe("");
    expect(netCaseState(l2e, e, sL2e)).not.toBe(e.sState);
    const [ns, n] = await at("skns", 0);
    const sNs = `y R R' ${n.sAlg}`;
    expect(preTurns(ns, n, sNs)).toBe("y'");
    expect(netCaseState(ns, n, sNs)).toBe(skewbDiagram(skewbCase(sNs)));
    expect(netCaseState(ns, n)).toBe(n.sState);
    // An algorithm that does not solve the case (an old import) leaves the picture alone.
    expect(preTurns(ns, n, "R")).toBe("");
  });

  it("EG-1 pictures mark the solved bottom pair", async () => {
    const aSides = (await getAlgSet("eg1").load()).map((c) => barSide(decodeState(c.sState)));
    expect(aSides).not.toContain(null);
    // Swap at the front (the state's lower corners 5 4 6 7): the pair at the back is solved.
    expect(barSide(decodeState("0123456789ab0000000000000123546700000000"))).toBe("B");
    expect(barSide(decodeState("0123456789ab0000000000000123456700000000"))).toBeNull();
  });

  it("knows a listed algorithm picked before it got its rotation", async () => {
    const pll = getAlgSet("pll");
    const f = (await pll.load()).find((c) => c.sName === "Ua") as AlgCase;
    expect(shownAlg(pll, f, undefined)).toBe(f.sAlg);
    expect(shownAlg(pll, f, "y R2 U' S' U2 S U' R2")).toBe("y' R2 U' S' U2 S U' R2");
    expect(shownAlg(pll, f, f.aAlgs[1])).toBe(f.aAlgs[1]);
    expect(shownAlg(pll, f, "R U R'")).toBe("R U R'");
    expect(shownAlg(getAlgSet("tcp"), f, "U R")).toBe("U R");
  });
});
