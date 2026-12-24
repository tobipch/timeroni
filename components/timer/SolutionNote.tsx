import { countFmcMoves, solvesScramble } from "@/lib/scramble/fmc";

/** What a typed FMC solution is worth: its moves and whether it solves the scramble. */
export function SolutionNote({ sScramble, sSolution }: { sScramble: string | null; sSolution: string }) {
  if (!sSolution.trim()) return null;
  const { nMoves, aInvalid } = countFmcMoves(sSolution);
  if (aInvalid.length > 0) return <span className="text-holding">Not allowed here: {aInvalid.slice(0, 3).join(" ")} (face turns, wide moves like Rw, rotations)</span>;
  const bSolves = sScramble ? solvesScramble(sScramble, sSolution) : null;
  return (
    <>
      Solution: <b className="text-fg">{nMoves} moves</b>
      {bSolves === true && <span className="text-ready"> &middot; solves the scramble</span>}
      {bSolves === false && <span className="text-holding"> &middot; does not solve the scramble</span>}
    </>
  );
}
