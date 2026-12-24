import { ftoCase, ftoSolves, parseFto } from "./fto";
import { nxnCase, nxnSolves, parseNxn, type NxnGoal } from "./nxn";
import { applyPyraminxAlg, encodePyraminx, invertPyraminxAlg } from "./pyraminx";
import { parseSq1, sq1Solves, type Sq1Goal } from "./sq1";
import { parseSkewb, skewbCase, skewbSolves } from "./skewb";
import type { AlgCase, AlgSet } from "./sets";
import { solvedPyraminx } from "@/lib/scramble/pyraminx";

/*
 * Checks a typed algorithm against a case (Alg Trainer, Algs tab): it has to solve the case on a virtual
 * puzzle, with turns of the top (and on 2x2 the bottom) before and after. OLL, COLL, CMLL and
 * Square-1 EO and CP only need their part solved; Square-1 leaves the middle layer out.
 */

export type AlgCheck = { bOk: true } | { bOk: false; sWhy: string };

const M_SQ1_GOAL: Partial<Record<AlgSet["sId"], Sq1Goal>> = { sq1eo: "edgeLayers", sq1cp: "corners" };
const M_GOAL: Partial<Record<AlgSet["sId"], NxnGoal>> = { oll: "oll", coll: "coll", cmll: "cmll" };

const M_CACHE = new Map<string, unknown>();

/** The case's state on the virtual puzzle, built once per case. */
function cached<T>(set: AlgSet, c: AlgCase, make: () => T): T {
  const sKey = `${set.sId}:${c.sName}`;
  if (!M_CACHE.has(sKey)) M_CACHE.set(sKey, make());
  return M_CACHE.get(sKey) as T;
}

const nSizeOf = (set: AlgSet) => (set.puzzle === "222" ? 2 : set.puzzle === "555" ? 5 : 3);

function pyraminxSolves(sState: string, sAlg: string): boolean {
  const sInverse = invertPyraminxAlg(sAlg);
  for (const sPre of ["", "U", "U'"])
    for (const sPost of ["", "U", "U'"]) {
      const state = applyPyraminxAlg(solvedPyraminx(), `${sPre} ${sInverse} ${sPost}`);
      if (state && encodePyraminx(state) === sState) return true;
    }
  return false;
}

export function checkAlg(set: AlgSet, c: AlgCase, sAlg: string): AlgCheck {
  if (!sAlg.trim()) return { bOk: false, sWhy: "Type an algorithm" };
  const bad = (sBad: string): AlgCheck => ({ bOk: false, sWhy: `Unknown move "${sBad}"` });
  let bSolves: boolean;
  if (set.puzzle === "pyram") {
    if (!applyPyraminxAlg(solvedPyraminx(), sAlg)) return { bOk: false, sWhy: "Unknown move (use U L R B, u l r b)" };
    bSolves = pyraminxSolves(c.sState, sAlg);
  } else if (set.puzzle === "skewb") {
    const parsed = parseSkewb(sAlg);
    if ("sBad" in parsed) return bad(parsed.sBad);
    bSolves = skewbSolves(cached(set, c, () => skewbCase(c.sBase)), sAlg);
  } else if (set.puzzle === "sq1") {
    const parsed = parseSq1(sAlg);
    if ("sBad" in parsed) return bad(parsed.sBad);
    const result = sq1Solves(c.sBase, sAlg, M_SQ1_GOAL[set.sId]);
    if (result === "blocked") return { bOk: false, sWhy: "A slice is blocked" };
    bSolves = result;
  } else if (set.puzzle === "fto") {
    const parsed = parseFto(sAlg);
    if ("sBad" in parsed) return bad(parsed.sBad);
    bSolves = ftoSolves(cached(set, c, () => ftoCase(c.sBase)), sAlg);
  } else {
    const nSize = nSizeOf(set);
    const parsed = parseNxn(nSize, sAlg);
    if ("sBad" in parsed) return bad(parsed.sBad);
    bSolves = nxnSolves(nSize, cached(set, c, () => nxnCase(nSize, c.sBase)), sAlg, M_GOAL[set.sId] ?? "all", set.puzzle === "222");
  }
  return bSolves ? { bOk: true } : { bOk: false, sWhy: "Doesn't solve this case" };
}
