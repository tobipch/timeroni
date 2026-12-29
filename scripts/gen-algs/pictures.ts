import { decodeState } from "@/lib/algs/cube";
import { parseNxn } from "@/lib/algs/nxn";

/*
 * Does an algorithm solve the case exactly as its picture is held (angles.ts and the unit tests)? The stored
 * state (sState, what the picture shows) as stickers, turned by the algorithm; only a last turn of one face
 * may be missing. Independent of the checks in lib/algs/check.ts, which allow turns before the algorithm.
 */

type Vec = [number, number, number];
interface Spot {
  p: Vec;
  n: Vec;
  c: string;
}
const M_NORMAL: Record<string, Vec> = { U: [0, 1, 0], D: [0, -1, 0], R: [1, 0, 0], L: [-1, 0, 0], F: [0, 0, 1], B: [0, 0, -1] };
/** Slots of lib/algs/cube.ts, clockwise from the U / D sticker. */
const A_CORNERS = ["UFR", "URB", "UBL", "ULF", "DRF", "DFL", "DLB", "DBR"];
const A_EDGES = ["UF", "UR", "UB", "UL", "DF", "DR", "DB", "DL", "FR", "FL", "BR", "BL"];
const A_LAST = ["", ..."URFDLB"].flatMap((s) => (s ? [s, `${s}2`, `${s}'`] : [""]));

function stickersOf(sState: string, nSize: 2 | 3): Spot[] {
  const state = decodeState(sState);
  const nH = (nSize - 1) / 2;
  const normal = (s: string) => M_NORMAL[s] as Vec;
  const orbit = (aSlots: string[], o: { pieces: readonly number[]; orientation: readonly number[] }) =>
    aSlots.flatMap((sSlot, i) => {
      const p = [0, 1, 2].map((d) => [...sSlot].reduce((n, s) => n + (normal(s)[d] as number) * nH, 0)) as Vec;
      const sPiece = aSlots[o.pieces[i] as number] as string;
      return [...sSlot].map((s, j) => ({ p, n: normal(s), c: sPiece[(j + (o.orientation[i] as number)) % sPiece.length] as string }));
    });
  const aCorners = orbit(A_CORNERS, state.CORNERS);
  return nSize === 2 ? aCorners : [...aCorners, ...orbit(A_EDGES, state.EDGES), ...Object.entries(M_NORMAL).map(([c, n]) => ({ p: n, n, c }))];
}

function rotated([x, y, z]: Vec, nAxis: number): Vec {
  if (nAxis === 0) return [x, -z, y];
  return nAxis === 1 ? [z, y, -x] : [-y, x, z];
}

function run(aSpots: readonly Spot[], nSize: number, sAlg: string): Spot[] {
  const parsed = parseNxn(nSize, sAlg);
  if ("sBad" in parsed) throw new Error(`${sAlg}: ${parsed.sBad}`);
  return parsed.aTurns.reduce<Spot[]>((aNow, t) => {
    let a = aNow;
    for (let i = 0; i < t.k; i++) a = a.map((s) => (t.aLayers.includes(s.p[t.nAxis]) ? { p: rotated(s.p, t.nAxis), n: rotated(s.n, t.nAxis), c: s.c } : s));
    return a;
  }, [...aSpots]);
}

/** What has to be solved: OLL the top colour, COLL not the sides of the top edges, CMLL corners and both blocks. */
function counts(sSet: string, nH: number, { p, n }: Spot): boolean {
  const nParts = p.filter((v) => v !== 0).length;
  if (sSet === "oll") return p[1] < nH || n[1] === 1;
  if (sSet === "coll") return !(p[1] === nH && nParts === 2 && n[1] !== 1);
  if (sSet === "cmll") return p[1] === nH ? nParts === 3 : p[0] !== 0;
  return true;
}

/** The last turn still missing after the algorithm ("" = none), null when it does not solve the case as shown. */
export function lastTurn(sSet: string, sState: string, sAlg: string): string | null {
  const nSize = ["cll", "eg1", "eg2"].includes(sSet) ? 2 : 3;
  const nH = (nSize - 1) / 2;
  const after = run(stickersOf(sState, nSize), nSize, sAlg);
  for (const sLast of A_LAST) {
    const mFace = new Map<string, string>();
    const bSolved = run(after, nSize, sLast).every((s) => {
      if (!counts(sSet, nH, s)) return true;
      const sFace = s.n.join();
      if (!mFace.has(sFace)) mFace.set(sFace, s.c);
      return mFace.get(sFace) === s.c;
    });
    if (bSolved) return sLast;
  }
  return null;
}
