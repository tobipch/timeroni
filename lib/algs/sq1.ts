/**
 * Square-1 for the Alg Trainer: reads the sheet's Karnaukh notation ("10 u2 D U3 -10") and plain turns
 * ("1,0/5,-1/..." or "(1, 0) / (5, -1) /"), and knows a case by its two layers. The puzzle itself is
 * lib/scramble/square1.ts (24 units; top corners on 0, 3, 6, 9 and bottom edges on 12, 15, 18, 21 when solved).
 */
import { applySquare1, solvedSquare1, type Square1State } from "@/lib/scramble/square1";

/** A turn of both layers in twelfths, or a slice. */
export type Sq1Move = readonly [number, number] | "/";

/** Moves with a prime (the other direction); "/" between the parts. */
const M_PRIMED: Record<string, string> = {
  U: "3,0",
  D: "0,3",
  E: "3,-3",
  e: "3,3",
  u: "2,-1",
  d: "-1,2",
  F: "4,1",
  f: "1,4",
  K: "5,2",
  k: "2,5",
  T: "2,-4",
  t: "4,-2",
  M: "1,1",
  m: "2,2",
  u2: "5,-1",
  d2: "-1,5",
  U2: "6,0",
  D2: "0,6",
  W: "3,0/-3,0",
  B: "0,3/0,-3",
  w: "2,-1/-2,1",
  b: "-1,2/1,-2",
  "\u0246": "3,0/0,-3",
  "\u0247": "3,0/0,3",
  UU: "3,0/3,0",
  DD: "0,3/0,3",
  F2: "4,1/-4,-1",
  f2: "1,4/-1,-4",
  T2: "2,-4/-2,4",
  t2: "4,-2/-4,2",
  E2: "3,-3/-3,3",
  U3: "3,0/-3,0/3,0",
  D3: "0,3/0,-3/0,3",
  u3: "2,-1/-2,1/2,-1",
  d3: "-1,2/1,-2/-1,2",
  F3: "4,1/-4,-1/4,1",
  f3: "1,4/-1,-4/1,4",
  U4: "3,0/-3,0/3,0/-3,0",
  D4: "0,3/0,-3/0,3/0,-3",
  u4: "2,-1/-2,1/2,-1/-2,1",
  d4: "-1,2/1,-2/-1,2/1,-2",
};

/** Triggers: the turn that leads in, the moves, the turn that leads out (both only at the ends of an algorithm). */
const M_TRIGGERS: Record<string, readonly [string, string, string]> = {
  "30Adj": ["1,0", "3,0/-1,-1/-2,1", "-1,0"],
  "03Adj": ["1,0", "0,3/-1,-1/1,-2", "-1,0"],
  "-30Adj": ["0,-1", "-3,0/1,1/2,-1", "0,1"],
  "0-3Adj": ["0,-1", "0,-3/1,1/-1,2", "0,1"],
  AA: ["1,0", "0,-3/2,2/0,-3/-2,4", "-1,0"],
  aa: ["0,-1", "1,-2/2,2/1,-2/-4,2", "0,1"],
  RR: ["1,0", "2,-1/-2,4/5,-1/-2,1", "-1,0"],
  rr: ["0,-1", "-2,1/5,-1/-2,4/2,-1", "0,1"],
  TT: ["1,0", "5,-1/-3,0/-2,-2/0,3", "-1,0"],
  pJ: ["0,-1", "-2,1/2,2/0,-3", "0,1"],
  fpJ: ["1,0", "2,-1/-2,-2/0,3", "-1,0"],
};

/** J, N and R triggers: the case of the letters says how each layer is turned before and after. */
const M_LETTER_TRIGGERS: Record<string, string> = {
  JJ: "/0,-3/3,3/-3,0/",
  bJJ: "/-3,0/3,3/0,-3/",
  JN: "/0,-3/0,3/0,-3/0,3/",
  NJ: "/3,0/-3,0/3,0/-3,0/",
  NN: "/3,-3/-3,3/",
  "-NN": "/-3,3/3,-3/",
  "-JN": "/0,3/0,-3/0,3/0,-3/",
  "-NJ": "/-3,0/3,0/-3,0/3,0/",
};
/** The R triggers turn with their alignment ("jR" is 1,0/-3,-3/2,-1/-2,1/3,3/-1,0, "Jr" goes the other way). */
const turnsOfR = (sKind: string, bTop: boolean, bBottom: boolean): string => {
  const sIn = sKind === "RJ" ? "3,3" : "-3,-3";
  const sOut = sKind === "RJ" ? "-3,-3" : "3,3";
  const [x, y] = sKind === "JR" ? (bBottom ? ["1,-2", "-1,2"] : ["2,-1", "-2,1"]) : sKind === "RJ" ? (bTop ? ["2,-1", "-2,1"] : ["1,-2", "-1,2"]) : bTop ? ["-1,2", "1,-2"] : ["-2,1", "2,-1"];
  return `/${sIn}/${x}/${y}/${sOut}/`;
};

function trigger(sToken: string): readonly [string, string, string] | null {
  const own = M_TRIGGERS[sToken];
  if (own) return own;
  const m = /^(-|b)?([JjNnRr])([JjNnRr])$/.exec(sToken);
  if (!m) return null;
  const [sTop, sBottom] = [m[2] as string, m[3] as string];
  const sKind = `${m[1] ?? ""}${(sTop + sBottom).toUpperCase()}`;
  const bTop = sTop === sTop.toLowerCase();
  const bBottom = sBottom === sBottom.toLowerCase();
  const sMoves = ["JR", "RJ", "bRJ"].includes(sKind) ? turnsOfR(sKind, bTop, bBottom) : M_LETTER_TRIGGERS[sKind];
  if (!sMoves) return null;
  return [`${bTop ? 1 : 0},${bBottom ? -1 : 0}`, sMoves, `${bTop ? -1 : 0},${bBottom ? 1 : 0}`];
}

const invertTurns = (s: string) => s.replace(/-?\d+/g, (n) => String(-Number(n)));

/** One word of the notation as turns and slices, or null. */
function word(sToken: string, bFirst: boolean, bLast: boolean): string | null {
  const pair = /^(-?\d)(-?\d)$/.exec(sToken);
  if (pair) return `${pair[1]},${pair[2]}`;
  const t = trigger(sToken);
  if (t) {
    const sLead = bFirst && t[0] !== "0,0" ? `${t[0]}/` : "";
    const sTail = bLast && t[2] !== "0,0" ? `/${t[2]}` : "";
    return `${sLead}${t[1]}${sTail}`;
  }
  const m = /^(.+?)(')?$/.exec(sToken) as RegExpExecArray;
  const sMoves = M_PRIMED[m[1] as string];
  if (sMoves) return m[2] ? invertTurns(sMoves) : sMoves;
  // Both layers in one word: "U2D'", "U'D2".
  const both = /^(U2?'?)(D2?'?)$/.exec(sToken);
  if (!both) return null;
  const nOf = (s: string) => (s.includes("2") ? 6 : 3) * (s.includes("'") ? -1 : 1);
  return `${nOf(both[1] as string)},${nOf(both[2] as string)}`;
}

/** Reads an algorithm in either notation. */
export function parseSq1(sAlg: string): { aMoves: Sq1Move[] } | { sBad: string } {
  const sText = sAlg.replace(/[\u2018\u2019]/g, "'").replace(/\u2212/g, "-").trim();
  let sPlain: string;
  if (/^[-\d,()/\s\\]*$/.test(sText) && (sText.includes(",") || !/\d/.test(sText))) {
    sPlain = sText.replace(/\)\s*\(/g, ";").replace(/[()\s]/g, "").replace(/\\/g, "/");
  } else {
    const aTokens = sText.split(/([\\/\s]+)/).filter((s) => s !== "");
    const aWords = aTokens.filter((s) => !/^[\\/\s]+$/.test(s));
    // "\" and "/" only say how the slice is turned; a slice stands between two words anyway.
    const aOut: string[] = [];
    for (const [i, sToken] of aWords.entries()) {
      const s = word(sToken, i === 0, i === aWords.length - 1);
      if (s === null) return { sBad: sToken };
      aOut.push(s);
    }
    // Without a turn to set off with ("JJ ...", "W W 0-1 ...") it starts with the slice; the same at the end.
    const isTurn = (sWord: string | undefined) => sWord === undefined || /^-?\d-?\d$/.test(sWord) || (trigger(sWord)?.[0] ?? "0,0") !== "0,0";
    const sStart = /^[\\/]/.test(sText) || !isTurn(aWords[0]) ? "/" : "";
    const sEnd = /[\\/]$/.test(sText) || !isTurn(aWords.at(-1)) ? "/" : "";
    sPlain = `${sStart}${aOut.join("/")}${sEnd}`.replace(/\/+/g, "/");
  }
  const aMoves: Sq1Move[] = [];
  for (const sPart of sPlain.split(/(\/|;)/)) {
    if (sPart === "" || sPart === ";") continue;
    if (sPart === "/") aMoves.push("/");
    else {
      const m = /^(-?\d+),(-?\d+)$/.exec(sPart);
      if (!m) return { sBad: sPart };
      aMoves.push([Number(m[1]), Number(m[2])]);
    }
  }
  return { aMoves };
}

const invertMoves = (aMoves: readonly Sq1Move[]): Sq1Move[] => [...aMoves].reverse().map((m) => (m === "/" ? m : ([-m[0], -m[1]] as const)));

/** "(1, 0) / (5, -1) /" as on the scrambles, or short "1,0/5,-1/". */
function sq1Text(aMoves: readonly Sq1Move[], bShort: boolean): string {
  const norm = (n: number) => ((((n + 5) % 12) + 12) % 12) - 5;
  const aMerged: Sq1Move[] = [];
  for (const m of aMoves) {
    const last = aMerged.at(-1);
    if (m !== "/" && last && last !== "/") aMerged[aMerged.length - 1] = [last[0] + m[0], last[1] + m[1]];
    else aMerged.push(m);
  }
  const aTurns = aMerged.map((m) => (m === "/" ? m : ([norm(m[0]), norm(m[1])] as const))).filter((m) => m === "/" || m[0] !== 0 || m[1] !== 0);
  return aTurns.map((m) => (m === "/" ? "/" : bShort ? `${m[0]},${m[1]}` : `(${m[0]}, ${m[1]})`)).join(bShort ? "" : " ");
}

/** Number of slices of an algorithm. */
export const sq1Slices = (aMoves: readonly Sq1Move[]): number => aMoves.filter((m) => m === "/").length;

/** The moves that set up the case an algorithm solves: the algorithm backwards, in plain turns. */
export function sq1Setup(sAlg: string, bShort = false): string {
  const parsed = parseSq1(sAlg);
  return "sBad" in parsed ? "" : sq1Text(invertMoves(parsed.aMoves), bShort);
}

/** The algorithm in plain turns ("1,0/5,-1/..."). */
export function sq1Turns(sAlg: string): string {
  const parsed = parseSq1(sAlg);
  return "sBad" in parsed ? sAlg : sq1Text(parsed.aMoves, true);
}

const SOLVED = solvedSquare1();
/** First units of the four corners and the four edges of a layer, counted within the layer (solved). */
const M_PLACES = { top: { aCorners: [0, 3, 6, 9], aEdges: [2, 5, 8, 11], nAt: 0 }, bottom: { aCorners: [1, 4, 7, 10], aEdges: [0, 3, 6, 9], nAt: 12 } } as const;

/** What has to be solved: everything (PBL, EP), the corners' places (CP) or only which layer the edges belong to (EO). */
export type Sq1Goal = "all" | "corners" | "edgeLayers";

/** One layer as a case: where its corners and edges sit, whichever way it is turned or coloured. Null: not solved up to that. */
function layerKey(aUnits: readonly number[], layer: keyof typeof M_PLACES, goal: Sq1Goal): string | null {
  const { aCorners, aEdges, nAt } = M_PLACES[layer];
  const pieceAt = (a: readonly number[], u: number) => a[nAt + (u % 12)] as number;
  const homeOf = (nPiece: number, aHome: readonly number[]) => aHome.findIndex((u) => pieceAt(SOLVED.aUnits, u) === nPiece);
  const aKeys: string[] = [];
  for (let r = 0; r < 12; r++) {
    // A corner has to start here, not end here.
    if (!aCorners.every((u) => pieceAt(aUnits, u + r) === pieceAt(aUnits, u + r + 1))) continue;
    const aCornersAt = aCorners.map((u) => homeOf(pieceAt(aUnits, u + r), aCorners));
    const aEdgesAt = aEdges.map((u) => homeOf(pieceAt(aUnits, u + r), aEdges));
    if (aCornersAt.includes(-1)) continue;
    if (goal === "edgeLayers") {
      aKeys.push(aEdgesAt.map((n) => (n === -1 ? "x" : "o")).join(""));
      continue;
    }
    if (aEdgesAt.includes(-1)) continue;
    const aAt = goal === "corners" ? aCornersAt : [...aCornersAt, ...aEdgesAt];
    for (let q = 0; q < 4; q++) aKeys.push(aAt.map((n) => (n + q) % 4).join(""));
  }
  return aKeys.sort()[0] ?? null;
}

type Sq1Case = { sTop: string | null; sBottom: string | null };

const caseOf = ({ aUnits }: Square1State, goal: Sq1Goal): Sq1Case => ({ sTop: layerKey(aUnits, "top", goal), sBottom: layerKey(aUnits, "bottom", goal) });

/** The case an algorithm solves; the middle layer is left out. */
export const sq1Case = (sAlg: string, goal: Sq1Goal = "all"): Sq1Case => caseOf(applySquare1(SOLVED, sq1Setup(sAlg)), goal);

/**
 * Whether sAlg solves the case that sCaseAlg solves, from any of the 16 ways to hold the layers; how they are
 * turned at the end and the middle layer do not count. "blocked": a slice cannot be made.
 */
export function sq1Solves(sCaseAlg: string, sAlg: string, goal: Sq1Goal = "all"): boolean | "blocked" {
  const start = applySquare1(SOLVED, sq1Setup(sCaseAlg));
  const done = caseOf(SOLVED, goal);
  const sTurns = sq1Turns(sAlg).replace(/-?\d+,-?\d+/g, "($&)");
  for (let n = 0; n < 16; n++) {
    let end: Square1State;
    try {
      end = applySquare1(start, `(${3 * (n % 4)}, ${3 * Math.floor(n / 4)}) ${sTurns}`);
    } catch {
      // A blocked slice: expected for a mistyped algorithm; quarter turns do not change it on the way in.
      if (n === 0) return "blocked";
      continue;
    }
    const is = caseOf(end, goal);
    if (is.sTop === done.sTop && is.sBottom === done.sBottom) return true;
  }
  return false;
}

/**
 * The scramble of a case: the algorithm with the fewest slices backwards, between two given turns of the layers.
 * In the cube shape nothing shorter exists for nearly every PBL case (docs/tools.md). Only algorithms with as
 * many slices as sShown, or an even number less, so that sShown leaves the middle layer solved.
 */
export function sq1Scramble(sShown: string, aAlgs: readonly string[], turns: readonly [Sq1Move, Sq1Move]): string {
  const aWays = [sShown, ...aAlgs].flatMap((s) => {
    const parsed = parseSq1(s);
    return "sBad" in parsed ? [] : [{ aMoves: parsed.aMoves, nSlices: sq1Slices(parsed.aMoves) }];
  });
  const nParity = (aWays[0]?.nSlices ?? 0) % 2;
  const best = aWays.filter((w) => w.nSlices % 2 === nParity).reduce((a, b) => (b.nSlices < a.nSlices ? b : a));
  return sq1Text([turns[0], ...invertMoves(best.aMoves), turns[1]], false);
}
