import { bldMoves } from "./bld";
import { ftoCase, ftoPre, parseFto } from "./fto";
import { expandAlg } from "./notation";
import { nxnCase, nxnPre, nxnSolvesExactly, parseNxn, type NxnGoal } from "./nxn";
import { applyPyraminxAlg, decodePyraminx, encodePyraminx } from "./pyraminx";
import { parseSq1, sq1Solves, type Sq1Goal } from "./sq1";
import { parseSkewb, skewbCase, skewbPre } from "./skewb";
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

function pyraminxPre(sState: string, sAlg: string): string | null {
  const sSolved = encodePyraminx(solvedPyraminx());
  for (const sPre of ["", "U", "U'"])
    for (const sPost of ["", "U", "U'"]) {
      const state = applyPyraminxAlg(decodePyraminx(sState), `${sPre} ${sAlg} ${sPost}`);
      if (state && encodePyraminx(state) === sSolved) return sPre;
    }
  return null;
}

/**
 * The turns ("U", "U D'", Skewb "y") a listed or own algorithm needs in front to solve the case as its picture
 * is held; null when it does not solve the case. Not for Square-1, whose pictures follow the algorithm.
 */
function casePre(set: AlgSet, c: AlgCase, sAlg: string): string | null {
  if (set.puzzle === "pyram") return pyraminxPre(c.sState, sAlg);
  if (set.puzzle === "skewb") return skewbPre(cached(set, c, () => skewbCase(c.sBase)), sAlg);
  if (set.puzzle === "fto") return ftoPre(cached(set, c, () => ftoCase(c.sBase)), sAlg);
  const nSize = nSizeOf(set);
  return nxnPre(nSize, cached(set, c, () => nxnCase(nSize, c.sBase)), sAlg, M_GOAL[set.sId] ?? "all", set.puzzle === "222");
}

const M_PRE = new Map<string, string>();
/**
 * The turns between the case's picture and the start of the algorithm shown: none for the listed ones (they
 * fit the picture), what an own algorithm needs. Its picture, scramble and set-up are turned by them.
 */
export function preTurns(set: AlgSet, c: AlgCase, sAlg: string): string {
  if (set.puzzle === "sq1" || set.puzzle === "bld" || c.aAlgs.includes(sAlg)) return "";
  const sKey = `${set.sId}:${c.sName}:${sAlg}`;
  const sPre = M_PRE.get(sKey) ?? casePre(set, c, sAlg) ?? "";
  M_PRE.set(sKey, sPre);
  return sPre;
}

/** An algorithm without the turns of the top and y rotations in front of it. */
const coreOf = (sAlg: string) => sAlg.replace(/^([Uy](2'?|')? )+/, "");

/**
 * The user's algorithm as it is shown: a listed one picked before the listed ones got their y in front (2026-12-29)
 * is that listed one.
 */
export function shownAlg(set: AlgSet, c: AlgCase, sEdit: string | undefined): string {
  if (sEdit === undefined) return c.sAlg;
  if (set.puzzle === "sq1" || set.puzzle === "fto" || set.puzzle === "bld" || c.aAlgs.includes(sEdit)) return sEdit;
  return c.aAlgs.find((s) => coreOf(s) === coreOf(sEdit)) ?? sEdit;
}

export function checkAlg(set: AlgSet, c: AlgCase, sAlg: string): AlgCheck {
  if (!sAlg.trim()) return { bOk: false, sWhy: "Type an algorithm" };
  const bad = (sBad: string): AlgCheck => ({ bOk: false, sWhy: `Unknown move "${sBad}"` });
  let bSolves: boolean;
  if (set.puzzle === "pyram") {
    if (!applyPyraminxAlg(solvedPyraminx(), sAlg)) return { bOk: false, sWhy: "Unknown move (use U L R B, u l r b)" };
    bSolves = casePre(set, c, sAlg) !== null;
  } else if (set.puzzle === "skewb") {
    const parsed = parseSkewb(sAlg);
    if ("sBad" in parsed) return bad(parsed.sBad);
    bSolves = casePre(set, c, sAlg) !== null;
  } else if (set.puzzle === "sq1") {
    const parsed = parseSq1(sAlg);
    if ("sBad" in parsed) return bad(parsed.sBad);
    const result = sq1Solves(c.sBase, sAlg, M_SQ1_GOAL[set.sId]);
    if (result === "blocked") return { bOk: false, sWhy: "A slice is blocked" };
    bSolves = result;
  } else if (set.puzzle === "fto") {
    const parsed = parseFto(sAlg);
    if ("sBad" in parsed) return bad(parsed.sBad);
    bSolves = casePre(set, c, sAlg) !== null;
  } else if (set.puzzle === "bld") {
    // Blind there is no "up to a turn of the top": exactly this case, commutator notation allowed.
    const read = expandAlg(sAlg);
    if ("sBad" in read) return bad(read.sBad);
    bSolves = nxnSolvesExactly(3, cached(set, c, () => nxnCase(3, bldMoves(c, c.sBase))), bldMoves(c, sAlg));
  } else {
    const parsed = parseNxn(nSizeOf(set), sAlg);
    if ("sBad" in parsed) return bad(parsed.sBad);
    bSolves = casePre(set, c, sAlg) !== null;
  }
  return bSolves ? { bOk: true } : { bOk: false, sWhy: "Doesn't solve this case" };
}
