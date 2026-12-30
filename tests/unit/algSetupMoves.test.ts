import { describe, expect, it } from "vitest";
import { bldMoves } from "@/lib/algs/bld";
import { applyFtoScramble, ftoSolves, type FtoState } from "@/lib/algs/fto";
import { nxnAfter, nxnCase, nxnSolves } from "@/lib/algs/nxn";
import { applyPyraminxAlg, encodePyraminx } from "@/lib/algs/pyraminx";
import { A_ALG_SETS, getAlgSet, type AlgCase, type AlgSet } from "@/lib/algs/sets";
import { setupMoves } from "@/lib/algs/setupMoves";
import { skewbCase, solvedSkewb } from "@/lib/algs/skewb";
import { sq1Setup } from "@/lib/algs/sq1";
import { applySquare1, solvedSquare1 } from "@/lib/scramble/square1";
import { solvedPyraminx } from "@/lib/scramble/pyraminx";

/** The set-up on a solved puzzle gives a case that the algorithm solves. */
function setsUp(set: AlgSet, c: AlgCase, sAlg: string): boolean {
  const sSetup = setupMoves(set, c, sAlg);
  if (set.puzzle === "fto") return ftoSolves(applyFtoScramble(sSetup) as FtoState, sAlg);
  if (set.puzzle === "555") return nxnSolves(5, nxnAfter(5, sSetup), sAlg);
  if (set.puzzle === "pyram") {
    const state = applyPyraminxAlg(solvedPyraminx(), `${sSetup} ${sAlg}`);
    return state !== null && encodePyraminx(state) === encodePyraminx(solvedPyraminx());
  }
  if (set.puzzle === "sq1") {
    // The set-up is written "1,0/3,3/"; read back and undone it has to be the algorithm.
    return JSON.stringify(applySquare1(applySquare1(solvedSquare1(), sq1Setup(sAlg)), sq1Setup(sSetup))) === JSON.stringify(solvedSquare1());
  }
  if (set.puzzle === "skewb") return skewbCase(`${sSetup} ${sAlg}`).join() === solvedSkewb().join();
  if (set.puzzle === "bld") return JSON.stringify(nxnAfter(3, sSetup)) === JSON.stringify(nxnCase(3, bldMoves(c, sAlg)));
  const nSize = set.puzzle === "222" ? 2 : 3;
  return JSON.stringify(nxnAfter(nSize, sSetup)) === JSON.stringify(nxnCase(nSize, sAlg));
}

describe("set-up moves of a case", () => {
  it("sets up the case for every listed algorithm of every set", async () => {
    for (const set of A_ALG_SETS) for (const c of await set.load()) for (const sAlg of c.aAlgs) expect(setsUp(set, c, sAlg), `${set.sId} ${c.sName}: ${sAlg}`).toBe(true);
  }, 120_000);

  it("reads the notations of typed algorithms", async () => {
    const pll = getAlgSet("pll");
    const t = (await pll.load())[0] as AlgCase;
    expect(setupMoves(pll, t, "y2 (R U2 R\u2019) M2' Rw")).toBe("Rw' M2 R U2 R' y2");
    const skns = getAlgSet("skns");
    const ns = (await skns.load())[0] as AlgCase;
    expect(setupMoves(skns, ns, "z2 r2 R2' (cancel) S H' R/B")).toBe("R' H S' R' r z2");
    expect(setupMoves(skns, ns, "R3 S2 ?")).toBe("? S2'");
  });
});
