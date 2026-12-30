/*
 * Writes the 3BLD data of the Alg Trainer (lib/algs/data/{cornerComms,edgeComms,parities,bldTargets}.ts) from a
 * checkout of BLDDB (github.com/nbwzx/blddb, branch v2, GPL-3.0):
 *   npx tsx scripts/gen-algs/bld.ts <path to blddb/public/data>
 * Per case the algorithms most people use come first (BLDDB's order), at most four. Kept is the commutator
 * notation where it gives the same cube as the moves, else the moves. tests/unit/algBld.test.ts checks every case.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expandAlg, simplifyMoves } from "../../lib/algs/notation";
import { nxnAfter } from "../../lib/algs/nxn";

/** [spellings of the algorithm, people who use it, commutator notations] */
type Entry = [string[], string[], (string | null)[]?];
type Data = Record<string, Entry[]>;

const N_ALGS = 4;
const sDir = process.argv[2];
if (!sDir) throw new Error("Usage: npx tsx scripts/gen-algs/bld.ts <path to blddb/public/data>");
const read = (sName: string) => JSON.parse(readFileSync(path.join(sDir, `${sName}Manmade.json`), "utf8")) as Data;

function movesOf(sAlg: string): string {
  const moves = expandAlg(sAlg);
  if ("sBad" in moves) throw new Error(`Not readable: ${sAlg}`);
  return moves.sMoves;
}
const cube = (sMoves: string) => nxnAfter(3, sMoves).map((s) => `${s.p.join()}${s.n.join()}${s.c}`).sort().join(";");

/** The shortest text for an algorithm: "U':[R' D R,U']". */
function textOf([aSpellings, , aNotations]: Entry): string {
  const sMoves = movesOf(aSpellings[0] as string);
  const sNotation = aNotations?.[0];
  // BLDDB writes "Not found." where it has no notation.
  if (sNotation && !sNotation.startsWith("Not") && cube(movesOf(sNotation)) === cube(sMoves)) return sNotation;
  return sMoves;
}
const rows = (data: Data) => Object.entries(data).map(([sKey, a]) => `${sKey}=${[...new Set(a.map(textOf))].slice(0, N_ALGS).join("|")}`).join("\n");

const corners = read("corner");
const edges = read("edge");
const twists = read("twists");

/** M2 target algorithms (speedsolving.com wiki "M2/R2"); the one for UB is just M2 and needs no training. */
const M_M2: Record<string, string[]> = {
  UR: ["R' U R U' M2 U R' U' R"],
  UL: ["L U' L' U M2 U' L U L'"],
  RU: ["x' U' R U M2 U' R' U x"],
  LU: ["x' U L' U' M2 U L U' x"],
  FR: ["U R U' M2 U R' U'"],
  FL: ["U' L' U M2 U' L U"],
  RF: ["x' U' R2 U M2 U' R2 U x"],
  LF: ["x' U L2 U' M2 U L2 U' x"],
  BR: ["U R' U' M2 U R U'"],
  BL: ["U' L U M2 U' L' U"],
  RB: ["x' R' U' R U M2 U' R' U R x"],
  LB: ["x' L U L' U' M2 U L U' L' x"],
  DR: ["U R2 U' M2 U R2 U'"],
  DL: ["U' L2 U M2 U' L2 U"],
  RD: ["x' U' R' U M2 U' R U x"],
  LD: ["x' U L U' M2 U L' U' x"],
  UF: ["U2 M' U2 M'"],
  DB: ["M U2 M U2"],
  FU: ["D M' U R2 U' M U R2 U' D' M2"],
  BU: ["U B' R U' B M2 B' U R' B U'", "B' U R' B U' M2 U B' R U' B", "F' D R' F D' M2 D F' R D' F"],
  BD: ["M2 D U R2 U' M' U R2 U' M D'", "M2 B' U' R' U M' U' R U M B", "D2 F2 U M' U' F2 D2 U' M' U", "M2 D R' U R' U' M' U R U' M R D'"],
};
/** With one more M2 they are commutators: BLDDB's that end with M2 are further choices. */
const mEdgeCases = new Map(Object.values(edges).map((a) => [cube(movesOf((a[0] as Entry)[0][0] as string)), a]));
const sM2 = Object.entries(M_M2)
  .map(([sTarget, aOwn]) => {
    const sCase = cube(movesOf(`${aOwn[0]} M2`));
    for (const s of aOwn) if (cube(movesOf(`${s} M2`)) !== sCase) throw new Error(`M2 ${sTarget}: ${s}`);
    const aMore = (mEdgeCases.get(sCase) ?? []).map((e) => simplifyMoves(movesOf(e[0][0] as string).split(" "))).filter((a) => a.at(-1) === "M2").map((a) => a.slice(0, -1).join(" "));
    return `${sTarget}=${[...new Set([...aOwn, ...aMore])].slice(0, N_ALGS).join("|")}`;
  })
  .join("\n");
/** Orozco, the helper's other stickers: UFR and UBR twisted (BLDDB keys HL and IK). */
const aTwists = [
  ["RUB", "IK"],
  ["BUR", "HL"],
].map(([sTarget, sKey]) => [sTarget, (twists[sKey as string] as Entry[]).slice(0, N_ALGS).map(textOf).join("|")]);

const write = (sFile: string, sWhat: string, sCode: string) =>
  writeFileSync(path.join(import.meta.dirname, "../../lib/algs/data", sFile), `/* ${sWhat}\n * Written by scripts/gen-algs/bld.ts; do not edit by hand. */\n${sCode}`);
const S_BLDDB = "from BLDDB (Copyright (C) 2022-2026 Zixing Wang, GPL-3.0)";
write("cornerComms.ts", `Corner commutators ${S_BLDDB}: key=algorithm|algorithm..., most used first.`, `export const S_CORNER_COMMS = \`${rows(corners)}\`;\n`);
write("edgeComms.ts", `Edge commutators ${S_BLDDB}: key=algorithm|algorithm..., most used first.`, `export const S_EDGE_COMMS = \`${rows(edges)}\`;\n`);
write("parities.ts", `Parities ${S_BLDDB}: key=algorithm|algorithm..., most used first.`, `export const S_PARITIES = \`${rows(read("parity"))}\`;\n`);
write(
  "bldTargets.ts",
  `M2 targets (speedsolving.com wiki, further ones ${S_BLDDB}), without the M2 that ends a pair;\n * the two twists of Orozco ${S_BLDDB}.`,
  `export const S_M2 = \`${sM2}\`;\nexport const A_OROZCO_TWISTS: readonly (readonly [string, string])[] = ${JSON.stringify(aTwists, null, 2)};\n`,
);
