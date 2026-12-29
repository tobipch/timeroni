import { readFileSync, writeFileSync } from "node:fs";
import { applyFaceAlg, compose, decodeState, encodeState, invertFaceAlg, uState, withCornerHome } from "@/lib/algs/cube";
import { applyPyraminxAlg, composePyraminx, decodePyraminx, encodePyraminx } from "@/lib/algs/pyraminx";
import { solvedPyraminx, turnVertex } from "@/lib/scramble/pyraminx";
import { lastTurn } from "./pictures";

/*
 * Fits pictures and algorithms to each other (user request 2026-12-29): turns every stored case so that its
 * first algorithm solves it exactly as shown, without a turn or rotation in front, and puts the rotation (y;
 * CMLL and L4E: the turn U) that the other algorithms need in front of them. Rewrites lib/algs/data in
 * place; run after write.ts, a second run changes nothing. PLL and the sets from sheets were fitted by hand.
 *   npx tsx scripts/gen-algs/angles.ts
 */

const S_DATA = "lib/algs/data";
const A_U = ["", "U", "U2", "U'"];
const A_D = ["", "D", "D2", "D'"];
const A_Y = ["", "y", "y2", "y'"];
const join = (...a: string[]) => a.filter(Boolean).join(" ");
/** The algorithm without turns of the top and rotations in front. */
const coreOf = (sAlg: string) => sAlg.replace(/^([Uy](2'?|')? )+/, "");

interface Fit {
  sState: string;
  /** Turns the case was turned by. */
  sTurn: string;
}

function fitCube(sSet: string, sState: string, sAlg: string): Fit {
  const b2x2 = ["cll", "eg1", "eg2"].includes(sSet);
  for (const sD of sSet === "eg1" ? A_D : [""])
    for (const sU of A_U)
      for (let nPost = 0; nPost < 4; nPost++) {
        const turned = compose(uState(nPost), applyFaceAlg(decodeState(sState), join(sU, sD)) ?? decodeState(sState));
        const sNew = encodeState(b2x2 ? withCornerHome(turned) : turned);
        if (lastTurn(sSet, sNew, sAlg) === "") return { sState: sNew, sTurn: join(sU, sD) };
      }
  throw new Error(`${sSet}: no angle for ${sAlg}`);
}

const pyraSolved = (sState: string, sAlg: string, aLast: readonly string[]) =>
  aLast.some((sLast) => encodePyraminx(applyPyraminxAlg(decodePyraminx(sState), join(sAlg, sLast)) ?? decodePyraminx(sState)) === encodePyraminx(solvedPyraminx()));

function fitPyraminx(sState: string, sAlg: string): Fit {
  for (const sTurn of ["", "U", "U'"])
    for (let nPost = 0; nPost < 3; nPost++) {
      const sNew = encodePyraminx(composePyraminx(turnVertex(solvedPyraminx(), 0, nPost), applyPyraminxAlg(decodePyraminx(sState), sTurn) ?? decodePyraminx(sState)));
      if (pyraSolved(sNew, sAlg, [""])) return { sState: sNew, sTurn };
    }
  throw new Error(`l4e: no angle for ${sAlg}`);
}

/** An algorithm with the shortest start that makes it fit the picture. */
function fitted(sSet: string, sState: string, sAlg: string): string {
  const sCore = coreOf(sAlg);
  const aStarts = sSet === "l4e" ? ["", "U", "U'"] : sSet === "cmll" ? A_U : sSet === "eg1" ? [...A_Y, ...A_U.slice(1), ...A_Y.slice(1).flatMap((y) => A_U.slice(1).map((u) => join(y, u)))] : A_Y;
  const sStart = aStarts.find((s) => (sSet === "l4e" ? pyraSolved(sState, join(s, sCore), ["", "U", "U'"]) : lastTurn(sSet, sState, join(s, sCore)) !== null));
  if (sStart === undefined) throw new Error(`${sSet}: ${sAlg} does not fit`);
  return join(sStart, sCore);
}

for (const sSet of ["oll", "coll", "zbll", "cmll", "cll", "eg1", "eg2", "l4e"]) {
  const mAlgs = new Map<string, string[]>();
  const sAlgFile = `${S_DATA}/${sSet}Algs.ts`;
  const aAlgLines = readFileSync(sAlgFile, "utf8").split("\n");
  for (const s of aAlgLines) {
    const m = /^ {2}("[^"]+"): (\[.*\]),$/.exec(s);
    if (m) mAlgs.set(JSON.parse(m[1] as string) as string, JSON.parse(m[2] as string) as string[]);
  }
  const aRows = readFileSync(`${S_DATA}/${sSet}.ts`, "utf8").split("\n").map((s) => {
    if (!s.startsWith("  [")) return s;
    const row = JSON.parse(s.slice(2).replace(/,$/, "")) as string[];
    const [sName, , sBase, sState] = row as [string, string, string, string];
    const aAlgs = mAlgs.get(sName);
    const sFirst = coreOf(aAlgs?.[0] ?? sBase);
    const fit = sSet === "l4e" ? fitPyraminx(sState, sFirst) : fitCube(sSet, sState, sFirst);
    row[2] = join(invertFaceAlg(fit.sTurn), sBase);
    row[3] = fit.sState;
    if (aAlgs) mAlgs.set(sName, [...new Set([sFirst, ...aAlgs.slice(1).map((sAlg) => fitted(sSet, fit.sState, sAlg))])]);
    return `  ${JSON.stringify(row)},`;
  });
  writeFileSync(`${S_DATA}/${sSet}.ts`, aRows.join("\n"));
  writeFileSync(sAlgFile, aAlgLines.map((s) => {
    const sName = /^ {2}"([^"]+)": /.exec(s)?.[1];
    return sName ? `  ${JSON.stringify(sName)}: [${(mAlgs.get(sName) as string[]).map((a) => JSON.stringify(a)).join(", ")}],` : s;
  }).join("\n"));
  console.log(`${sSet}: ${mAlgs.size} cases fitted`);
}
