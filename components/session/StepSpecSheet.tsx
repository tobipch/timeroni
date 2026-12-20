"use client";
import { useSyncExternalStore } from "react";
import { Modal } from "@/components/Modal";
import { describeStepSpec, M_STEP_OPTIONS, normalizeStepSpec, stepMaxMoves, type StepPuzzle, type StepPuzzleSpec } from "@/lib/scramble/stepSpec";
import { getServerSettings, getSettings, subscribeSettings, updateSettings } from "@/lib/settings/settings";

const chip = (bOn: boolean) => `min-w-[2.75rem] rounded-full px-3 py-1.5 text-sm ${bOn ? "bg-accent font-semibold text-white" : "bg-surface-2"}`;

const M_TITLES: Record<StepPuzzle, string> = {
  "333": "X moves to cross",
  "222": "X moves to layer",
  "444": "X moves to F2C",
  pyram: "X moves to V",
  skewb: "X moves to layer",
};

/**
 * Choices of the "X moves to a step" scramble type (user request 2026-12-20): step(s), colours and move
 * counts. Global setting per puzzle (synced); the queue key carries it, so the queue refills on a change.
 */
export function StepSpecSheet({ puzzle, bOpen, onClose }: { puzzle: StepPuzzle | null; bOpen: boolean; onClose: () => void }) {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  if (!puzzle) return null;
  const options = M_STEP_OPTIONS[puzzle];
  const spec = settings.stepScrambleSpec[puzzle];
  const nMax = stepMaxMoves(puzzle, spec.aSteps, spec.colours);
  const save = (next: StepPuzzleSpec) => updateSettings({ stepScrambleSpec: { ...settings.stepScrambleSpec, [puzzle]: normalizeStepSpec(puzzle, next) } });
  const toggle = <T,>(a: readonly T[], value: T): T[] => (a.includes(value) ? a.filter((v) => v !== value) : [...a, value]);

  return (
    <Modal sTitle={M_TITLES[puzzle]} bOpen={bOpen} onClose={onClose}>
      <div className="flex max-h-[75vh] flex-col gap-4 overflow-y-auto overscroll-contain *:shrink-0" data-testid="step-spec-sheet">
        <p className="text-sm text-muted" role="status" data-testid="step-summary">
          {describeStepSpec(puzzle, spec)}
        </p>
        <section>
          <h3 className="mb-1.5 text-xs font-semibold text-muted">{options.bMultiStep ? "STEPS (ANY OF THEM)" : "STEP"}</h3>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Steps">
            {options.aSteps.map((step) => {
              const bOn = spec.aSteps.includes(step.id);
              return (
                <button
                  key={step.id}
                  type="button"
                  aria-pressed={bOn}
                  className={chip(bOn)}
                  // A multi-step choice keeps at least one step.
                  onClick={() => save({ ...spec, aSteps: options.bMultiStep ? (bOn && spec.aSteps.length === 1 ? spec.aSteps : toggle(spec.aSteps, step.id)) : [step.id] })}
                >
                  {step.sName}
                  {step.sNote && <span className={`ml-1.5 text-xs ${bOn ? "text-white/80" : "text-muted"}`}>{step.sNote}</span>}
                </button>
              );
            })}
          </div>
        </section>
        <section>
          <h3 className="mb-1.5 text-xs font-semibold text-muted">COLOUR</h3>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Colour">
            {options.aColours.map((c) => (
              <button key={c.id} type="button" aria-pressed={spec.colours === c.id} className={chip(spec.colours === c.id)} onClick={() => save({ ...spec, colours: c.id })}>
                {c.sName}
              </button>
            ))}
          </div>
        </section>
        <section>
          <h3 className="mb-1.5 text-xs font-semibold text-muted">MOVES (ONE OR MORE)</h3>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Moves">
            {Array.from({ length: nMax }, (_, i) => i + 1).map((n) => {
              const bOn = spec.aMoves.includes(n);
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={bOn}
                  aria-label={`${n} move${n === 1 ? "" : "s"}`}
                  className={chip(bOn)}
                  onClick={() => save({ ...spec, aMoves: bOn && spec.aMoves.length === 1 ? spec.aMoves : toggle(spec.aMoves, n) })}
                >
                  {n}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-muted">
            Optimal {options.sMetric}.{options.bMultiStep && spec.aSteps.length > 1 ? " The shortest of the chosen steps counts." : ""}
            {spec.colours === "cn" || (spec.colours === "pair" && puzzle !== "444") ? " The shortest of the allowed colours counts." : ""}
            {puzzle === "444" ? " The scramble ends with the moves that set up the centers." : ""}
          </p>
        </section>
        <button type="button" className="rounded-lg bg-accent px-3 py-2 font-semibold text-white" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}
