"use client";
import { useEffect, useRef, useState } from "react";
import { WrenchIcon } from "@/components/Icons";
import { ScramblePreview } from "@/components/timer/ScramblePreview";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { getDataStore } from "@/lib/data/client";
import { generateScramble } from "@/lib/scramble/cubing";
import { getEvent } from "@/lib/scramble/events";
import { parseScrambleKey } from "@/lib/scramble/scrambleTypes";
import { getShownScramble } from "@/lib/scramble/shownScramble";
import { A_COLOURS, formatMoves, M_SOLVER_STEPS, parseMoves, solveStep, type ColourId, type SolverPuzzle, type StepId } from "@/lib/solver/firstSteps";
import { A_FTO_COLOURS, formatFtoMoves, parseFtoMoves, solveFtoStep, type FtoColour, type FtoStep } from "@/lib/solver/ftoSteps";

const M_STICKER: Record<ColourId | FtoColour, string> = { white: "#ffffff", yellow: "#ffd500", green: "#00a650", blue: "#2b62e0", red: "#e0262f", orange: "#ff7a1a", purple: "#8f3fe0", grey: "#a0a0a5" };
const M_COLOUR_NAME: Record<ColourId | FtoColour, string> = { white: "White", yellow: "Yellow", green: "Green", blue: "Blue", red: "Red", orange: "Orange", purple: "Purple", grey: "Grey" };
type ColourFilter = "all" | "wy" | "w";
const M_FILTER: Record<ColourFilter, readonly ColourId[]> = { all: A_COLOURS, wy: ["white", "yellow"], w: ["white"] };
type Puzzle = SolverPuzzle | "fto";
type Step = StepId | FtoStep;
const A_FTO_STEPS: readonly { id: FtoStep; sName: string; sPieces: string }[] = [
  { id: "center", sName: "First center", sPieces: "a center (three triangles and three edges of one colour, edges in the right order)" },
  { id: "triple", sName: "Center + triple", sPieces: "a center and one triple (a corner with the two triangles beside it), whichever is shortest" },
  { id: "block", sName: "First block", sPieces: "a center and two triples (corners with the two triangles beside them), whichever are shortest" },
];
const M_PUZZLE_NAME: Record<Puzzle, string> = { "333": "3x3", "222": "2x2", fto: "FTO" };
const M_STEPS: Record<Puzzle, readonly { id: Step; sName: string }[]> = { ...M_SOLVER_STEPS, fto: A_FTO_STEPS };

/** One line of the result list. */
interface Row {
  colour: ColourId | FtoColour;
  /** Whole-cube rotation to do first (empty when none). */
  sRotation: string;
  sMoves: string;
  nMoves: number;
  /** FTO: the face the finished center is on. */
  sFace?: string;
}

/** The moves in one spelling, "" for no moves, null when something cannot be read. */
function movesKey(puzzle: Puzzle, sScramble: string): string | null {
  if (puzzle === "fto") {
    const aMoves = parseFtoMoves(sScramble);
    return aMoves && formatFtoMoves(aMoves);
  }
  const aMoves = parseMoves(sScramble);
  return aMoves && formatMoves(aMoves);
}

const isFtoStep = (step: Step): step is FtoStep => A_FTO_STEPS.some((s) => s.id === step);

function solveRow(sMovesKey: string, step: Step, colour: ColourId | FtoColour): Row {
  if (isFtoStep(step)) {
    const { aMoves, face } = solveFtoStep(parseFtoMoves(sMovesKey) ?? [], step, colour);
    return { colour, sRotation: "", sMoves: formatFtoMoves(aMoves), nMoves: aMoves.length, sFace: face };
  }
  const { aMoves, sRotation } = solveStep(parseMoves(sMovesKey) ?? [], step, colour as ColourId);
  return { colour, sRotation, sMoves: formatMoves(aMoves), nMoves: aMoves.length };
}

/** The puzzle a queue key's scramble is for (3x3 events and their scramble types, 2x2, FTO), if any. */
function puzzleOfKey(sKey: string): Puzzle | null {
  const { sEvent } = parseScrambleKey(sKey);
  if (sEvent === "222" || sEvent === "fto") return sEvent;
  return sEvent === "333" || sEvent === "333oh" || sEvent === "333bf" || sEvent === "333fm" ? "333" : null;
}

const firstStep = (puzzle: Puzzle): Step => M_STEPS[puzzle][0]?.id ?? "cross";

function Chip({ bOn, onClick, children }: { bOn: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={bOn} className={`rounded-full px-3 py-1 text-sm font-medium ${bOn ? "bg-accent text-white" : "bg-surface text-muted"}`} onClick={onClick}>
      {children}
    </button>
  );
}

/**
 * Solver tool (user request, approved prototype "Timeroni Tools"): the optimal solution of a first step
 * (cross, XCross, XXCross, EOCross, Roux first block, 2x2x2, 2x2x3, EOLine; 2x2 face / layer; FTO center, center + triple, first block) per colour,
 * from the timer's scramble or a typed one. The search runs colour by colour so the page stays responsive.
 */
export function SolverTool({ onClose }: { onClose: () => void }) {
  const [shown] = useState(() => getShownScramble());
  const shownPuzzle = shown ? puzzleOfKey(shown.sKey) : null;
  const [puzzle, setPuzzle] = useState<Puzzle>(shownPuzzle ?? "333");
  const [sScramble, setScramble] = useState(shownPuzzle ? (shown?.sScramble ?? "") : "");
  const [step, setStep] = useState<Step>(firstStep(puzzle));
  const [filter, setFilter] = useState<ColourFilter>("all");
  /** FTO: one colour, or all eight. */
  const [ftoColour, setFtoColour] = useState<FtoColour | null>(null);
  const [results, setResults] = useState<{ sKey: string; a: Row[] }>({ sKey: "", a: [] });
  const [bGenerating, setGenerating] = useState(false);
  /** Counts requests: a scramble that arrives after a puzzle change is not for the shown puzzle. */
  const nRequest = useRef(0);

  const sMovesKey = movesKey(puzzle, sScramble);
  const sColours = (puzzle !== "fto" ? M_FILTER[filter] : ftoColour ? [ftoColour] : A_FTO_COLOURS).join();
  const nColours = sColours.split(",").length;
  const sRunKey = `${sMovesKey ?? ""}|${step}|${sColours}`;
  // Results of an earlier scramble / step / filter are not shown while the new ones come in.
  const aResults = results.sKey === sRunKey ? results.a : [];
  const nPending = sMovesKey ? nColours - aResults.length : 0;

  // Colour by colour, each in its own task (XXCross can take a few hundred ms per colour on a phone).
  useEffect(() => {
    if (!sMovesKey) return;
    const aColours = sColours.split(",") as (ColourId | FtoColour)[];
    let bCurrent = true;
    let nIndex = 0;
    const next = () => {
      const colour = aColours[nIndex++];
      if (!bCurrent || !colour) return;
      try {
        const solution = solveRow(sMovesKey, step, colour);
        setResults((prev) => ({ sKey: sRunKey, a: prev.sKey === sRunKey ? [...prev.a, solution] : [solution] }));
      } catch (error) {
        getDataStore().logError("Solver", String(error));
        return;
      }
      window.setTimeout(next, 0);
    };
    const nStart = window.setTimeout(next, 0);
    return () => {
      bCurrent = false;
      window.clearTimeout(nStart);
    };
  }, [sMovesKey, step, sColours, sRunKey]);

  const choosePuzzle = (next: Puzzle) => {
    if (next === puzzle) return;
    nRequest.current++;
    setGenerating(false);
    setPuzzle(next);
    setStep(firstStep(next));
    setScramble(shownPuzzle === next ? (shown?.sScramble ?? "") : "");
  };
  const newScramble = () => {
    const nId = ++nRequest.current;
    setGenerating(true);
    generateScramble(puzzle)
      .then((s) => {
        if (nId === nRequest.current) setScramble(s);
      })
      .catch((error: unknown) => getDataStore().logError("Solver scramble", String(error)))
      .finally(() => {
        if (nId === nRequest.current) setGenerating(false);
      });
  };
  const nBest = aResults.length > 0 ? Math.min(...aResults.map((r) => r.nMoves)) : null;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" data-testid="solver">
      <ToolHeader sName="Solver" icon={<WrenchIcon />} onClose={onClose} />
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-3 overflow-y-auto px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+24px)]">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Puzzle">
          {(["333", "222", "fto"] as const).map((p) => (
            <Chip key={p} bOn={p === puzzle} onClick={() => choosePuzzle(p)}>
              {M_PUZZLE_NAME[p]}
            </Chip>
          ))}
        </div>

        <section className="rounded-xl bg-surface p-3">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="solver-scramble" className="text-[13px] font-medium text-muted">
              SCRAMBLE
            </label>
            <span className="flex gap-3 text-sm font-medium text-accent-text">
              {shownPuzzle === puzzle && shown && shown.sScramble !== sScramble && (
                <button type="button" onClick={() => setScramble(shown.sScramble)}>
                  Timer&apos;s scramble
                </button>
              )}
              <button type="button" disabled={bGenerating} onClick={newScramble}>
                {bGenerating ? "Generating..." : "New scramble"}
              </button>
            </span>
          </div>
          <textarea
            id="solver-scramble"
            rows={puzzle === "fto" ? 3 : 2}
            spellCheck={false}
            autoComplete="off"
            placeholder="Paste or type a scramble"
            className="mt-1.5 w-full resize-none rounded-lg bg-surface-2 px-2.5 py-2 font-mono leading-relaxed"
            value={sScramble}
            onChange={(e) => setScramble(e.target.value)}
          />
          {sMovesKey === null && (
            <p className="mt-1 text-sm text-holding" role="alert">
              Only face turns ({puzzle === "fto" ? "U F R L B D BR BL, with '" : "R U F L D B, with ' or 2"}) can be solved here.
            </p>
          )}
          {sMovesKey && (
            <div className={`mt-2 ${puzzle === "fto" ? "h-44" : "h-32"}`} data-testid="solver-image">
              <ScramblePreview puzzle={getEvent(puzzle).puzzle} scramble={sMovesKey} />
            </div>
          )}
        </section>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Step">
          {M_STEPS[puzzle].map((s) => (
            <Chip key={s.id} bOn={s.id === step} onClick={() => setStep(s.id)}>
              {s.sName}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Colours">
          {puzzle === "fto" ? (
            <>
              <Chip bOn={ftoColour === null} onClick={() => setFtoColour(null)}>
                All colours
              </Chip>
              {A_FTO_COLOURS.map((c) => (
                <Chip key={c} bOn={c === ftoColour} onClick={() => setFtoColour(c)}>
                  <span className="flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-[3px] border border-black/20" style={{ background: M_STICKER[c] }} aria-hidden="true" />
                    {M_COLOUR_NAME[c]}
                  </span>
                </Chip>
              ))}
            </>
          ) : (
            (
              [
                ["all", "All colours"],
                ["wy", "White / yellow"],
                ["w", "White"],
              ] as const
            ).map(([f, sLabel]) => (
              <Chip key={f} bOn={f === filter} onClick={() => setFilter(f)}>
                {sLabel}
              </Chip>
            ))
          )}
        </div>

        <section className="rounded-xl bg-surface px-3 py-1" data-testid="solver-results" aria-busy={nPending > 0}>
          {sMovesKey === "" && <p className="py-3 text-sm text-muted">Enter a scramble to see the shortest solutions.</p>}
          {aResults.map((r) => (
            <div key={r.colour} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 border-t border-black/10 py-2.5 first:border-t-0 dark:border-white/10" data-testid="solver-row">
              <span className="h-[18px] w-[18px] rounded-[5px] border border-black/20" style={{ background: M_STICKER[r.colour] }} aria-hidden="true" />
              <span className="font-semibold">
                {M_COLOUR_NAME[r.colour]}
                {r.nMoves === nBest && aResults.length > 1 && <span className="ml-1.5 text-xs font-bold text-accent-text">BEST</span>}
              </span>
              <span className="text-right font-mono text-[22px] font-bold" aria-label={`${r.nMoves} moves`}>
                {r.nMoves}
              </span>
              <span className="col-span-2 col-start-2 font-mono text-[15px] [word-spacing:2px]" data-testid="solver-solution">
                {r.sRotation && <span className="font-semibold text-accent-text">{r.sRotation} </span>}
                {r.nMoves === 0 ? <span className="text-muted">already solved</span> : r.sMoves}
                {r.sFace && <span className="ml-2 whitespace-nowrap font-sans text-xs text-muted">center on {r.sFace}</span>}
              </span>
            </div>
          ))}
          {nPending > 0 && <p className="border-t border-black/10 py-2.5 text-sm text-muted dark:border-white/10">Searching...</p>}
        </section>
        <p className="px-1 text-xs text-muted">
          {puzzle === "fto" ? (
            `The fewest face turns for ${A_FTO_STEPS.find((s) => s.id === step)?.sPieces}. Hold the FTO as scrambled (white top, green front); every row names the face the center ends on.`
          ) : (
            <>
              Optimal in face turns (HTM). Hold the cube as scrambled (white top, green front), do the rotation, then the moves; the solved part ends on the bottom
              {puzzle === "222" ? " (2x2: on any side the moves lead to)" : ""}.
            </>
          )}
        </p>
      </div>
    </div>
  );
}
