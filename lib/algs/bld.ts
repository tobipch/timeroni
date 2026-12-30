import { A_CORNER_BUFFERS, A_EDGE_BUFFERS, BLD_DEFAULTS, bufferOrder, type BldTrainer } from "./bldScheme";
import { expandAlg, simplifyMoves } from "./notation";
import type { AlgCase } from "./sets";
import { solvedState, type CubeState } from "@/lib/scramble/subsets";

/*
 * 3BLD sets of the Alg Trainer (user request 2026-12-30): corner and edge commutators from every buffer (full
 * floating 3-style), M2 and Orozco target by target, parities. The data (data/*Comms.ts, m2.ts, parities.ts) is
 * written by scripts/gen-algs/bld.ts from BLDDB; a case is stored under BLDDB's key, whose letters (its own
 * "Chichu" scheme) name the stickers. Buffer, target letters and groups are worked out here from the user's
 * buffer order and letters, so the keys (times, learn progress) stay the same when those change.
 */

/** What a 3BLD case shows and does. */
export interface BldCase {
  /** "UF AB", "UFR UF-UR D". */
  sLabel: string;
  /** The letters to train, drawn instead of a picture. */
  sLetters: string;
  /** The target stickers, "UB UR". */
  sPieces: string;
  /** [place, sticker found there] for every piece that is not solved. */
  aFound: readonly (readonly [string, string])[];
  /** Turns after every listed algorithm that finish the cube (M2). */
  sAfter?: string;
}

const A_STICKERS = "UBL UB UBR UL UR UFL UF UFR LUB LU LUF LB LF LDB LD LDF FUL FU FUR FL FR FDL FD FDR RUF RU RUB RF RB RDF RD RDB BUR BU BUL BR BL BDR BD BDL DFL DF DFR DL DR DBL DB DBR".split(" ");
const S_CHICHU = "DEGCGAAJEDCXTQLMBBLSQNJYKHIRZZPSHFFYWTNPWIXKOOMR";
const lettersOf = (nLength: number) => Object.fromEntries(A_STICKERS.flatMap((s, i) => (s.length === nLength ? [[S_CHICHU[i] as string, s]] : []))) as Record<string, string>;
const M_CORNER_KEY = lettersOf(3);
const M_EDGE_KEY = lettersOf(2);

const S_SPEFFZ_CORNERS = "UBL UBR UFR UFL LUB LUF LDF LDB FUL FUR FDR FDL RUF RUB RDB RDF BUR BUL BDL BDR DFL DFR DBR DBL";
const S_SPEFFZ_EDGES = "UB UR UF UL LU LF LD LB FU FR FD FL RU RB RD RF BU BL BD BR DF DR DB DL";
/** Default letter of every sticker. */
export const M_SPEFFZ: Readonly<Record<string, string>> = Object.fromEntries([S_SPEFFZ_CORNERS, S_SPEFFZ_EDGES].flatMap((s) => s.split(" ").map((sSticker, i) => [sSticker, String.fromCharCode(65 + i)])));

/** Pieces in cubing.js order, each with its stickers clockwise. */
const A_CORNERS = ["UFR FUR RUF", "UBR RUB BUR", "UBL BUL LUB", "UFL LUF FUL", "DFR RDF FDR", "DFL FDL LDF", "DBL LDB BDL", "DBR BDR RDB"].map((s) => s.split(" "));
const A_EDGES = ["UF FU", "UR RU", "UB BU", "UL LU", "DF FD", "DR RD", "DB BD", "DL LD", "FR RF", "FL LF", "BR RB", "BL LB"].map((s) => s.split(" "));
const M_PLACE: Record<string, { nPiece: number; nTurn: number }> = Object.fromEntries([A_CORNERS, A_EDGES].flatMap((aPieces) => aPieces.flatMap((aOwn, nPiece) => aOwn.map((s, nTurn) => [s, { nPiece, nTurn }]))));
const placeOf = (s: string) => M_PLACE[s] as { nPiece: number; nTurn: number };
/** The sticker nBy further on the same piece. */
function turnSticker(s: string, nBy: number): string {
  const { nPiece, nTurn } = placeOf(s);
  const aOwn = (s.length === 3 ? A_CORNERS : A_EDGES)[nPiece] as string[];
  return aOwn[(nTurn + nBy) % aOwn.length] as string;
}

/** The cube of a case, for its scramble. */
export function bldState(bld: BldCase): CubeState {
  const state = solvedState();
  for (const [sPlace, sSticker] of bld.aFound) {
    const at = placeOf(sPlace);
    const found = placeOf(sSticker);
    const nMod = sPlace.length;
    const orbit = nMod === 3 ? state.CORNERS : state.EDGES;
    orbit.pieces[at.nPiece] = found.nPiece;
    orbit.orientation[at.nPiece] = (found.nTurn - at.nTurn + nMod) % nMod;
  }
  return state;
}

/** Turns of a listed or own algorithm; as it is when it cannot be read. */
export function bldMoves(c: AlgCase, sAlg: string): string {
  const read = expandAlg(sAlg);
  if ("sBad" in read) return sAlg;
  return simplifyMoves(`${read.sMoves} ${c.bld?.sAfter ?? ""}`.trim().split(" ").filter(Boolean)).join(" ");
}

/** Pieces that swap places in a circle, seen from the first buffer of the order that is one of them. */
function fromBuffer(aCycle: readonly string[], aOrder: readonly string[]): string[] {
  for (const sBuffer of aOrder) {
    const nAt = aCycle.findIndex((s) => s.length === sBuffer.length && placeOf(s).nPiece === placeOf(sBuffer).nPiece);
    if (nAt < 0) continue;
    const nBy = placeOf(sBuffer).nTurn - placeOf(aCycle[nAt] as string).nTurn + sBuffer.length;
    return aCycle.map((_, i) => turnSticker(aCycle[(nAt + i) % aCycle.length] as string, nBy));
  }
  return [...aCycle];
}
const cycle = (a: readonly string[]) => a.map((s, i) => [s, a[(i + 1) % a.length] as string] as const);

const letterOf = (bld: BldTrainer, s: string) => bld.mLetters[s] ?? (M_SPEFFZ[s] as string);
/** Order of the lists: by the default letters, so it does not jump when a letter is changed. */
const rank = (s: string) => (M_SPEFFZ[s] as string).charCodeAt(0);

const rowsOf = (sText: string) => sText.split("\n").map((sRow) => {
  const nAt = sRow.indexOf("=");
  // Kept short in the file; shown with a space after : and ,
  return { sKey: sRow.slice(0, nAt), aAlgs: sRow.slice(nAt + 1).replace(/[:,]/g, "$& ").split("|") };
});
const toCase = (sName: string, aAlgs: readonly string[], sGroup: string, bld: BldCase, sSub?: string): AlgCase => ({
  sName,
  sGroup,
  ...(sSub ? { sSub } : {}),
  sAlg: aAlgs[0] as string,
  aAlgs,
  bSourced: true,
  sBase: aAlgs[0] as string,
  sState: "",
  bld,
});

/** Sorted by groups of numbers. */
function sorted(a: { aSort: readonly number[]; c: AlgCase }[]): AlgCase[] {
  return a
    .sort((x, y) => {
      const n = x.aSort.findIndex((v, i) => v !== y.aSort[i]);
      return n < 0 ? 0 : (x.aSort[n] as number) - (y.aSort[n] as number);
    })
    .map((x) => x.c);
}

export function commCases(sText: string, bCorners: boolean, bld: BldTrainer = BLD_DEFAULTS): AlgCase[] {
  const M_KEY = bCorners ? M_CORNER_KEY : M_EDGE_KEY;
  const aOrder = bCorners ? bufferOrder(bld.aCorners, A_CORNER_BUFFERS) : bufferOrder(bld.aEdges, A_EDGE_BUFFERS);
  return sorted(
    rowsOf(sText).map(({ sKey, aAlgs }) => {
      const aCycle = fromBuffer([...sKey].map((s) => M_KEY[s] as string), aOrder);
      const [sBuffer, s1, s2] = aCycle as [string, string, string];
      const sLetters = letterOf(bld, s1) + letterOf(bld, s2);
      return {
        aSort: [aOrder.indexOf(sBuffer), rank(s1), rank(s2)],
        c: toCase(sKey, aAlgs, sBuffer, { sLabel: `${sBuffer} ${sLetters}`, sLetters, sPieces: `${s1} ${s2}`, aFound: cycle(aCycle) }, `${sBuffer} ${letterOf(bld, s1)}`),
      };
    }),
  );
}

/** M2: buffer DF, helper UB. The algorithm of a target ends with the M slice turned, one more M2 solves the cube. */
export function m2Cases(sText: string, bld: BldTrainer = BLD_DEFAULTS): AlgCase[] {
  return rowsOf(sText).map(({ sKey, aAlgs }) => {
    const sLetters = letterOf(bld, sKey);
    const aFound = sKey === "BU" ? ([["UB", "BU"], ["DF", "FD"]] as const) : cycle(["DF", sKey, "UB"]);
    const bSlice = /^[UDFB]{2}$/.test(sKey);
    const sGroup = bSlice ? "M slice" : sKey.includes("U") ? "U layer" : sKey.includes("D") ? "D layer" : "Middle layer";
    return toCase(sKey, aAlgs, sGroup, { sLabel: `Target ${sLetters}`, sLetters, sPieces: sKey, aFound, sAfter: "M2" });
  });
}

const S_OROZCO_BUFFER = "UFR";
const S_OROZCO_HELPER = "UBR";
/**
 * Orozco corners: buffer UFR, helper UBR, one target per algorithm. The first target of a pair goes buffer ->
 * target -> helper, the second buffer -> helper -> target; both are corner commutators. The other two stickers of
 * the helper are twists.
 */
export function orozcoCases(sCorners: string, aTwists: readonly (readonly [string, string])[], bld: BldTrainer = BLD_DEFAULTS): AlgCase[] {
  const fixed = { ...bld, aCorners: [S_OROZCO_BUFFER] };
  const a = commCases(sCorners, true, fixed).flatMap((c) => {
    const [s1, s2] = (c.bld as BldCase).sPieces.split(" ") as [string, string];
    if (c.sGroup !== S_OROZCO_BUFFER || (s1 !== S_OROZCO_HELPER && s2 !== S_OROZCO_HELPER)) return [];
    const bSecond = s1 === S_OROZCO_HELPER;
    const sTarget = bSecond ? s2 : s1;
    const sLetters = letterOf(bld, sTarget);
    const sGroup = bSecond ? "2nd target" : "1st target";
    return [{ aSort: [bSecond ? 1 : 0, rank(sTarget)], c: toCase(`${bSecond ? 2 : 1} ${sTarget}`, c.aAlgs, sGroup, { ...(c.bld as BldCase), sLabel: `${sGroup} ${sLetters}`, sLetters, sPieces: sTarget }) }];
  });
  const aTwisted = aTwists.map(([sTarget, sAlgs]) => {
    const nBy = placeOf(sTarget).nTurn - placeOf(S_OROZCO_HELPER).nTurn + 3;
    const sLetters = letterOf(bld, sTarget);
    const aFound = [
      [S_OROZCO_HELPER, turnSticker(S_OROZCO_HELPER, 3 - (nBy % 3))],
      [S_OROZCO_BUFFER, turnSticker(S_OROZCO_BUFFER, nBy)],
    ] as const;
    return toCase(`T ${sTarget}`, sAlgs.split("|"), "Twist", { sLabel: `Twist ${sLetters}`, sLetters, sPieces: sTarget, aFound });
  });
  return [...sorted(a), ...aTwisted];
}

/** Parities: the corner buffer changes places with a target while two edges change places. */
export function parityCases(sText: string, bld: BldTrainer = BLD_DEFAULTS): AlgCase[] {
  // The one pair without a buffer of the list (DBL and DBR) is seen from DBL.
  const aOrder = [...bufferOrder(bld.aCorners, A_CORNER_BUFFERS), "LDB"];
  return sorted(
    rowsOf(sText).map(({ sKey, aAlgs }) => {
      const [k1, k2, k3, k4] = sKey as unknown as [string, string, string, string];
      let aSwap = [M_EDGE_KEY[k1] as string, M_EDGE_KEY[k2] as string];
      // The usual edge first: "UF-UR", as people say it.
      if (/^(UF|FU)$/.test(aSwap[1] as string)) aSwap = aSwap.reverse();
      const [e1, e2] = aSwap as [string, string];
      const [sBuffer, sTarget] = fromBuffer([M_CORNER_KEY[k3] as string, M_CORNER_KEY[k4] as string], aOrder) as [string, string];
      const sLetters = letterOf(bld, sTarget);
      const sSub = `${sBuffer} ${e1}-${e2}`;
      const nSwap = e1 === "UF" && e2 === "UR" ? 0 : /^(UF|FU)$/.test(e1) ? 1 : 2;
      return {
        aSort: [aOrder.indexOf(sBuffer), nSwap, rank(e1), rank(e2), rank(sTarget)],
        c: toCase(sKey, aAlgs, sBuffer, { sLabel: `${sSub} ${sLetters}`, sLetters, sPieces: sTarget, aFound: [...cycle([sBuffer, sTarget]), ...cycle([e1, e2])] }, sSub),
      };
    }),
  );
}
