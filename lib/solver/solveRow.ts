import { formatMoves, parseMoves, solveStep, type ColourId, type StepId } from "./firstSteps";
import { formatFtoMoves, parseFtoMoves, solveFtoStep, type FtoColour, type FtoStep } from "./ftoSteps";

export type SolverStep = StepId | FtoStep;

/** What the Solver tool asks its worker (lib/scramble/cubing.ts, solveInWorker) for one line of the result list. */
export interface SolverQuery {
  sMoves: string;
  step: SolverStep;
  colour: ColourId | FtoColour;
}

export interface SolverRow {
  colour: ColourId | FtoColour;
  /** Whole-cube rotation to do first (empty when none). */
  sRotation: string;
  sMoves: string;
  nMoves: number;
  /** FTO: the face the finished center is on. */
  sFace?: string;
}

const isFtoStep = (step: SolverStep): step is FtoStep => step === "center" || step === "triple" || step === "block";

export function solveRow({ sMoves, step, colour }: SolverQuery): SolverRow {
  if (isFtoStep(step)) {
    const { aMoves, face } = solveFtoStep(parseFtoMoves(sMoves) ?? [], step, colour as FtoColour);
    return { colour, sRotation: "", sMoves: formatFtoMoves(aMoves), nMoves: aMoves.length, sFace: face };
  }
  const { aMoves, sRotation } = solveStep(parseMoves(sMoves) ?? [], step, colour as ColourId);
  return { colour, sRotation, sMoves: formatMoves(aMoves), nMoves: aMoves.length };
}
