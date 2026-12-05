"use client";
import { useEffect, useRef, useState } from "react";
import { GridIcon } from "@/components/Icons";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { useHalfTimer } from "@/components/tools/versus/useHalfTimer";
import { getDataStore } from "@/lib/data/client";
import { A_ALG_SETS, caseSetup, getAlgSet, groupsOf, type AlgCase, type AlgSet } from "@/lib/algs/sets";
import { addTime, loadTrainer, pickCase, recentMean, saveTrainer, selectedOf, timesKey, withSelected, type TrainerState } from "@/lib/algs/trainer";
import { scrambleForCase } from "@/lib/scramble/cubing";
import { CaseDiagram } from "./CaseDiagram";
import { usePrecision } from "@/lib/settings/settings";
import { formatAverageMs, formatMs } from "@/lib/timer/time";

function Toggle({ sLabel, bOn, onChange }: { sLabel: string; bOn: boolean; onChange: (b: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 py-2">
      <span>{sLabel}</span>
      <input type="checkbox" role="switch" className="h-5 w-5 accent-[var(--color-accent)]" checked={bOn} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

interface Attempt {
  sCase: string;
  sScramble: string | null;
}

/** "T perm" for PLL, the case name elsewhere. */
const caseLabel = (set: AlgSet, sName: string) => (set.sId === "pll" ? `${sName} perm` : sName);

/** The cases of a set, loaded on demand (ZBLL and the others are separate chunks). */
function useCases(set: AlgSet): AlgCase[] | null {
  const [loaded, setLoaded] = useState<{
    sId: string;
    aCases: AlgCase[];
  } | null>(null);
  useEffect(() => {
    let bLive = true;
    set
      .load()
      .then((aCases) => {
        if (bLive) setLoaded({ sId: set.sId, aCases });
      })
      .catch((error: unknown) => getDataStore().logError("Alg Trainer cases", String(error)));
    return () => {
      bLive = false;
    };
  }, [set]);
  return loaded?.sId === set.sId ? loaded.aCases : null;
}

/**
 * Alg Trainer (user request, approved prototype "Timeroni Tools"; sets added on request): PLL, OLL, COLL,
 * ZBLL, CMLL, CLL, EG-1, EG-2 and L4E. Pick a set and cases, then each attempt shows a random-state
 * scramble that sets up one of them (random U turns before and after); the case and its algorithm are
 * revealed after the stop. Times stay on the device.
 */
export function AlgTrainerTool({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<TrainerState>(() => loadTrainer());
  const [bTraining, setTraining] = useState(false);
  const set = getAlgSet(state.sSet);
  const aCases = useCases(set);
  const update = (next: TrainerState) => {
    setState(next);
    saveTrainer(next);
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" data-testid="alg-trainer">
      <ToolHeader sName="Alg Trainer" icon={<GridIcon width="18" height="18" />} onClose={onClose}>
        <span className="mr-2 rounded bg-accent px-1.5 text-sm font-semibold text-white" data-testid="alg-set-badge">
          {set.sName}
        </span>
      </ToolHeader>
      {bTraining && aCases ? (
        <TrainView set={set} aCases={aCases} state={state} onState={update} onBack={() => setTraining(false)} />
      ) : (
        <PickView set={set} aCases={aCases} state={state} onState={update} onStart={() => setTraining(true)} />
      )}
    </div>
  );
}

const M_PUZZLE_NAME = {
  "333": "3x3",
  "222": "2x2",
  pyram: "Pyraminx",
} as const;

function SetPicker({ set, onPick }: { set: AlgSet; onPick: (sId: string) => void }) {
  return (
    <div className="grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-2" role="group" aria-label="Algorithm set">
      {(["333", "222", "pyram"] as const).map((puzzle) => (
        <div key={puzzle} className="contents">
          <span className="pt-1.5 text-xs font-medium text-muted">{M_PUZZLE_NAME[puzzle]}</span>
          <div className="flex flex-wrap gap-1.5">
            {A_ALG_SETS.filter((x) => x.puzzle === puzzle).map((x) => (
              <button
                key={x.sId}
                type="button"
                aria-pressed={x.sId === set.sId}
                className={`rounded-lg px-2.5 py-1 text-sm font-semibold ${x.sId === set.sId ? "bg-accent text-white" : "bg-surface"}`}
                onClick={() => onPick(x.sId)}
              >
                {x.sName}
                <span className={`ml-1 text-xs font-normal ${x.sId === set.sId ? "text-white/80" : "text-muted"}`}>{x.nCases}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function PickView({ set, aCases, state, onState, onStart }: { set: AlgSet; aCases: AlgCase[] | null; state: TrainerState; onState: (s: TrainerState) => void; onStart: () => void }) {
  const nDp = usePrecision();
  const aAll = aCases ?? [];
  const aSelected = new Set(selectedOf(state, set.sId, aAll));
  const setSelected = (a: Iterable<string>) => {
    const next = new Set(a);
    onState(
      withSelected(
        state,
        set.sId,
        aAll.map((c) => c.sName).filter((s) => next.has(s)),
      ),
    );
  };
  const toggle = (sName: string) => {
    const next = new Set(aSelected);
    if (next.has(sName)) next.delete(sName);
    else next.add(sName);
    setSelected(next);
  };
  const toggleGroup = (aGroup: readonly string[]) => {
    const bAll = aGroup.every((s) => aSelected.has(s));
    const next = new Set(aSelected);
    for (const s of aGroup) {
      if (bAll) next.delete(s);
      else next.add(s);
    }
    setSelected(next);
  };
  const namesOf = (f: (c: AlgCase) => boolean) => aAll.filter(f).map((c) => c.sName);
  // Sections: the subgroups (ZBLL: one per COLL case), else one grid.
  const aSections = [...new Set(aAll.map((c) => c.sSub ?? ""))];

  const caseButton = (c: AlgCase) => {
    const bOn = aSelected.has(c.sName);
    const aTimes = state.mTimes[timesKey(set.sId, c.sName)];
    const nMean = recentMean(aTimes);
    return (
      <button
        key={c.sName}
        type="button"
        aria-pressed={bOn}
        aria-label={caseLabel(set, c.sName)}
        className={`flex flex-col items-center gap-1 rounded-xl p-2 transition-opacity ${bOn ? "bg-surface outline-2 outline-accent" : "bg-surface opacity-45"}`}
        onClick={() => toggle(c.sName)}
        data-testid="alg-case"
      >
        <CaseDiagram set={set} c={c} nSize={56} />
        <span className="text-sm font-semibold">{c.sName}</span>
        <span className="font-mono text-xs text-muted">{nMean !== null ? `${formatAverageMs(nMean, nDp)} (${aTimes?.length ?? 0})` : "-"}</span>
      </button>
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-3 overflow-y-auto px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+24px)]">
      <SetPicker set={set} onPick={(sId) => onState({ ...state, sSet: sId })} />
      {aCases === null ? (
        <p className="py-8 text-center text-sm text-muted">Loading cases...</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select cases">
            <button type="button" className="rounded-full bg-surface px-3 py-1 text-sm font-medium" onClick={() => setSelected(aAll.map((c) => c.sName))}>
              All
            </button>
            <button type="button" className="rounded-full bg-surface px-3 py-1 text-sm font-medium" onClick={() => setSelected([])}>
              None
            </button>
            {groupsOf(aAll).map((sGroup) => {
              const aGroup = namesOf((c) => c.sGroup === sGroup);
              const bAll = aGroup.every((s) => aSelected.has(s));
              return (
                <button
                  key={sGroup}
                  type="button"
                  aria-pressed={bAll}
                  className={`rounded-full px-3 py-1 text-sm font-medium ${bAll ? "bg-accent text-white" : "bg-surface text-muted"}`}
                  onClick={() => toggleGroup(aGroup)}
                >
                  {sGroup}
                </button>
              );
            })}
          </div>
          <p className="text-[13px] font-medium text-muted" data-testid="alg-selected-count">
            {aSelected.size} OF {aAll.length} CASES
          </p>
          {aSections.map((sSection) => {
            const aIn = aAll.filter((c) => (c.sSub ?? "") === sSection);
            const aNames = aIn.map((c) => c.sName);
            return (
              <section key={sSection} className="flex flex-col gap-2">
                {sSection && (
                  <button type="button" className="flex items-baseline justify-between text-left" onClick={() => toggleGroup(aNames)} aria-label={`Select ${sSection}`}>
                    <b className="text-[15px]">{sSection}</b>
                    <span className="text-xs text-muted">
                      {aNames.filter((s) => aSelected.has(s)).length} / {aNames.length}
                    </span>
                  </button>
                )}
                <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2">{aIn.map(caseButton)}</div>
              </section>
            );
          })}
        </>
      )}
      <section className="rounded-xl bg-surface px-3 py-1">
        <Toggle sLabel={set.puzzle === "pyram" ? "Random top turn" : "Random AUF"} bOn={state.bAuf} onChange={(b) => onState({ ...state, bAuf: b })} />
        <Toggle sLabel="Slower cases come more often" bOn={state.bWeighted} onChange={(b) => onState({ ...state, bWeighted: b })} />
      </section>
      <button type="button" disabled={aSelected.size === 0} className="rounded-xl bg-accent py-3 text-lg font-semibold text-white disabled:opacity-40" onClick={onStart}>
        Start
      </button>
      <p className="px-1 text-xs text-muted">
        Each scramble sets up one of the chosen cases. Times are kept on this device only, apart from your sessions.
        {set.sId !== "pll" && set.sId !== "oll" ? " Algorithms were found by our own search (short, R and U first); yours may differ." : ""}
      </p>
    </div>
  );
}

function TrainView({ set, aCases, state, onState, onBack }: { set: AlgSet; aCases: AlgCase[]; state: TrainerState; onState: (s: TrainerState) => void; onBack: () => void }) {
  const nDp = usePrecision();
  const elRoot = useRef<HTMLDivElement>(null);
  const elSurface = useRef<HTMLDivElement>(null);
  const elTime = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const attemptRef = useRef<Attempt | null>(null);
  const [last, setLast] = useState<{ sCase: string; nMs: number } | null>(null);
  const nRequest = useRef(0);
  useEffect(() => {
    stateRef.current = state;
    attemptRef.current = attempt;
  });
  const caseOf = (sName: string) => aCases.find((c) => c.sName === sName);

  const next = (trainer: TrainerState, sPrevious: string | null) => {
    const sCase = pickCase(trainer, set.sId, selectedOf(trainer, set.sId, aCases), sPrevious);
    const c = sCase ? caseOf(sCase) : undefined;
    if (!sCase || !c) return;
    const nId = ++nRequest.current;
    setAttempt({ sCase, sScramble: null });
    scrambleForCase(caseSetup(set, c, trainer.bAuf))
      .then((sScramble) => {
        if (nId === nRequest.current) setAttempt({ sCase, sScramble });
      })
      .catch((error: unknown) => getDataStore().logError("Alg Trainer scramble", String(error)));
  };
  const nextRef = useRef(next);
  useEffect(() => {
    nextRef.current = next;
  });
  useEffect(() => {
    nextRef.current(stateRef.current, null);
  }, []);

  const timer = useHalfTimer(elRoot, elSurface, elTime, {
    canStart: () => attemptRef.current?.sScramble != null,
    bNoInspection: true,
    onResult: (result) => {
      const current = attemptRef.current;
      if (!current) return;
      // Without inspection there is no penalty; a DNF cannot happen here, +2 is counted all the same.
      if (result.penalty === "dnf") return;
      const nMs = result.nTimeMs + (result.penalty === "plus2" ? 2000 : 0);
      const updated = addTime(stateRef.current, timesKey(set.sId, current.sCase), nMs);
      onState(updated);
      setLast({ sCase: current.sCase, nMs });
      nextRef.current(updated, current.sCase);
    },
    sRestText: last ? formatMs(last.nMs, nDp) : formatMs(0, nDp),
  });

  // Space starts and stops as on the timer tab.
  useEffect(() => {
    const bIgnore = (e: KeyboardEvent) => e.code !== "Space" || e.repeat || (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, button") !== null);
    const onDown = (e: KeyboardEvent) => {
      if (bIgnore(e)) return;
      e.preventDefault();
      timer.dispatch({ type: "press", t: e.timeStamp, id: "k:Space" });
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === "Space") timer.dispatch({ type: "release", t: e.timeStamp, id: "k:Space" });
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [timer]);

  const lastCase = last ? caseOf(last.sCase) : undefined;
  const aLastTimes = last ? state.mTimes[timesKey(set.sId, last.sCase)] : undefined;
  const nLastMean = recentMean(aLastTimes);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-3 overflow-y-auto px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+24px)]">
      <button type="button" className="self-start text-accent-text" onClick={onBack}>
        &lsaquo; Cases
      </button>
      <div ref={elRoot} className="mp-timer timer-root relative overflow-hidden rounded-xl bg-surface-2" style={{ padding: 0 }} data-phase="idle" data-testid="alg-timer">
        <div ref={elSurface} className="absolute inset-0" aria-hidden="true" data-testid="alg-surface" />
        <div className="mp-timer-body pointer-events-none relative flex min-h-[240px] flex-col items-center justify-center gap-3 px-4 py-5">
          <p className="hide-when-active text-center font-mono text-[17px] leading-snug font-semibold" data-testid="alg-scramble">
            {attempt?.sScramble ?? "Generating scramble..."}
          </p>
          <p className="hide-when-active text-xs text-muted">{set.sHint}</p>
          <div ref={elTime} className="time-display leading-none">
            {formatMs(0, nDp)}
          </div>
          <p className="mp-run-hint text-[15px] text-muted">Tap anywhere to stop</p>
        </div>
      </div>
      {lastCase && last ? (
        <section className="flex items-center gap-3 rounded-xl bg-surface p-3" data-testid="alg-reveal">
          <CaseDiagram set={set} c={lastCase} nSize={72} />
          <div className="min-w-0 flex-1">
            <p className="flex items-baseline justify-between gap-2">
              <b className="text-lg" data-testid="alg-reveal-name">
                {caseLabel(set, lastCase.sName)}
              </b>
              <span className="font-mono font-semibold">{formatMs(last.nMs, nDp)}</span>
            </p>
            <p className="font-mono text-[15px] [word-spacing:2px]" data-testid="alg-reveal-alg">
              {lastCase.sAlg}
            </p>
            <p className="text-xs text-muted">
              Mean {nLastMean !== null ? formatAverageMs(nLastMean, nDp) : "-"} of the last {Math.min(12, aLastTimes?.length ?? 0)}
            </p>
          </div>
        </section>
      ) : (
        <p className="px-1 text-sm text-muted">Hold the timer, release to start, solve the case, tap to stop. The case is shown after the stop.</p>
      )}
    </div>
  );
}
