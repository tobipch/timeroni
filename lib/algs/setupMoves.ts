import { bldMoves } from "./bld";
import { preTurns } from "./check";
import type { AlgCase, AlgSet } from "./sets";
import { sq1Setup } from "./sq1";

/** The opposite turn of one move; nOrder = turns until the layer is back (0: only the direction flips). */
function invertMove(sMove: string, nOrder: number): string {
  const m = /^(\d*[A-Za-z]+)(\d*)('?)$/.exec(sMove);
  if (!m) return sMove;
  const [, sName, sCount, sPrime] = m as unknown as [string, string, string, string];
  if (nOrder === 0) return `${sName}${sCount}${sPrime ? "" : "'"}`;
  const n = (sCount ? Number(sCount) : 1) * (sPrime ? 1 : -1);
  const nTurns = ((n % nOrder) + nOrder) % nOrder;
  return nTurns === 0 ? "" : `${sName}${nTurns === 1 ? "" : nTurns === nOrder - 1 ? "'" : nTurns}`;
}

/**
 * The moves that set up a case on a solved puzzle, for the algorithm shown (also an own one): the algorithm
 * backwards. 5x5 and FTO have a stored set-up without rotations.
 */
export function setupMoves(set: AlgSet, c: AlgCase, sAlg: string): string {
  if (c.sSetup) return `${c.sSetup} ${preTurns(set, c, sAlg)}`.trim();
  if (set.puzzle === "sq1") return sq1Setup(sAlg, true);
  const bThirds = set.puzzle === "skewb" || set.puzzle === "pyram";
  return (set.puzzle === "bld" ? bldMoves(c, sAlg) : sAlg)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\(cancel\)/gi, " ")
    .replace(/[()[\].]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .reverse()
    .map((sToken) => {
      // Skewb: "A/B" is a choice (the first counts), S and H are short for four moves.
      const sMove = sToken.split("/")[0] as string;
      return invertMove(sMove, !bThirds || /^[xyz]/.test(sMove) ? 4 : /^[SH]/.test(sMove) ? 0 : 3);
    })
    .filter(Boolean)
    .join(" ");
}
