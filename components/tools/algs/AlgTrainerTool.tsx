"use client";
import { useEffect, useRef, useState } from "react";
import { GridIcon } from "@/components/Icons";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { useHalfTimer } from "@/components/tools/versus/useHalfTimer";
import { getDataStore } from "@/lib/data/client";
import { A_PLL_CASES, getPllCase, M_PLL_GROUPS, pllCaseState, pllStickers, type PllCase } from "@/lib/algs/pll";
import { addTime, loadTrainer, pickCase, recentMean, saveTrainer, type TrainerState } from "@/lib/algs/trainer";
import { scrambleForState } from "@/lib/scramble/cubing";
import { usePrecision } from "@/lib/settings/settings";
import { formatAverageMs, formatMs } from "@/lib/timer/time";

/** Side colours of the solved cube in the diagram (yellow top, green front): F R B L. */
const A_SIDE = ["#00a650", "#ff7a1a", "#2b62e0", "#e0262f"];
const S_TOP = "#ffd500";

/** Top view of a PLL case: the yellow face with the side stickers around it. */
export function PllDiagram({ pll, nSize = 64 }: { pll: PllCase; nSize?: number }) {
  const s = pllStickers(pll);
  const nCell = 14;
  const nGap = 1.5;
  const nStrip = 5;
  const nOff = nStrip + 2;
  const pos = (i: number) => nOff + i * (nCell + nGap);
  const nFar = pos(3) - nGap + 2;
  const fill = (n: number) => A_SIDE[n] ?? "#888";
  return (
    <svg viewBox={`0 0 ${nFar + nStrip} ${nFar + nStrip}`} width={nSize} height={nSize} aria-hidden="true">
      {[0, 1, 2].flatMap((nRow) => [0, 1, 2].map((nCol) => <rect key={`t${nRow}${nCol}`} x={pos(nCol)} y={pos(nRow)} width={nCell} height={nCell} rx="2" fill={S_TOP} />))}
      {s.B.map((n, i) => (
        <rect key={`b${i}`} x={pos(i)} y="0" width={nCell} height={nStrip} rx="1.5" fill={fill(n)} />
      ))}
      {s.F.map((n, i) => (
        <rect key={`f${i}`} x={pos(i)} y={nFar} width={nCell} height={nStrip} rx="1.5" fill={fill(n)} />
      ))}
      {s.L.map((n, i) => (
        <rect key={`l${i}`} x="0" y={pos(i)} width={nStrip} height={nCell} rx="1.5" fill={fill(n)} />
      ))}
      {s.R.map((n, i) => (
        <rect key={`r${i}`} x={nFar} y={pos(i)} width={nStrip} height={nCell} rx="1.5" fill={fill(n)} />
      ))}
    </svg>
  );
}

function Toggle({ sLabel, bOn, onChange }: { sLabel: string; bOn: boolean; onChange: (b: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 py-2">
      <span>{sLabel}</span>
      <input type="checkbox" role="switch" className="h-5 w-5 accent-[var(--color-accent)]" checked={bOn} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

const randomTurn = () => Math.floor(Math.random() * 4);

interface Attempt {
  sCase: string;
  sScramble: string | null;
}

/**
 * Alg Trainer (user request, approved prototype "Timeroni Tools"): PLL for now. Pick cases, then each
 * attempt shows a random-state scramble that sets up one of them (yellow top, green front, random AUF
 * before and after); the case and its algorithm are revealed after the stop. Times stay on the device.
 */
export function AlgTrainerTool({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<TrainerState>(() => loadTrainer());
  const [bTraining, setTraining] = useState(false);
  const update = (next: TrainerState) => {
    setState(next);
    saveTrainer(next);
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" data-testid="alg-trainer">
      <ToolHeader sName="Alg Trainer" icon={<GridIcon width="18" height="18" />} onClose={onClose}>
        <span className="mr-2 rounded bg-accent px-1.5 text-sm font-semibold text-white">PLL</span>
      </ToolHeader>
      {bTraining ? <TrainView state={state} onState={update} onBack={() => setTraining(false)} /> : <PickView state={state} onState={update} onStart={() => setTraining(true)} />}
    </div>
  );
}

function PickView({ state, onState, onStart }: { state: TrainerState; onState: (s: TrainerState) => void; onStart: () => void }) {
  const nDp = usePrecision();
  const aSelected = new Set(state.aSelected);
  const setSelected = (a: Iterable<string>) => onState({ ...state, aSelected: A_PLL_CASES.map((c) => c.sName).filter((s) => new Set(a).has(s)) });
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

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-3 overflow-y-auto px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+24px)]">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select cases">
        <button type="button" className="rounded-full bg-surface px-3 py-1 text-sm font-medium" onClick={() => setSelected(A_PLL_CASES.map((c) => c.sName))}>
          All
        </button>
        <button type="button" className="rounded-full bg-surface px-3 py-1 text-sm font-medium" onClick={() => setSelected([])}>
          None
        </button>
        {Object.entries(M_PLL_GROUPS).map(([sGroup, aGroup]) => (
          <button
            key={sGroup}
            type="button"
            aria-pressed={aGroup.every((s) => aSelected.has(s))}
            className={`rounded-full px-3 py-1 text-sm font-medium ${aGroup.every((s) => aSelected.has(s)) ? "bg-accent text-white" : "bg-surface text-muted"}`}
            onClick={() => toggleGroup(aGroup)}
          >
            {sGroup}
          </button>
        ))}
      </div>
      <p className="text-[13px] font-medium text-muted" data-testid="alg-selected-count">
        {aSelected.size} OF {A_PLL_CASES.length} CASES
      </p>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2">
        {A_PLL_CASES.map((pll) => {
          const bOn = aSelected.has(pll.sName);
          const aTimes = state.mTimes[pll.sName];
          const nMean = recentMean(aTimes);
          return (
            <button
              key={pll.sName}
              type="button"
              aria-pressed={bOn}
              aria-label={`${pll.sName} perm`}
              className={`flex flex-col items-center gap-1 rounded-xl p-2 transition-opacity ${bOn ? "bg-surface outline-2 outline-accent" : "bg-surface opacity-45"}`}
              onClick={() => toggle(pll.sName)}
              data-testid="alg-case"
            >
              <PllDiagram pll={pll} nSize={56} />
              <span className="font-semibold">{pll.sName}</span>
              <span className="font-mono text-xs text-muted">{nMean !== null ? `${formatAverageMs(nMean, nDp)} (${aTimes?.length ?? 0})` : "-"}</span>
            </button>
          );
        })}
      </div>
      <section className="rounded-xl bg-surface px-3 py-1">
        <Toggle sLabel="Random AUF" bOn={state.bAuf} onChange={(b) => onState({ ...state, bAuf: b })} />
        <Toggle sLabel="Slower cases come more often" bOn={state.bWeighted} onChange={(b) => onState({ ...state, bWeighted: b })} />
      </section>
      <button type="button" disabled={aSelected.size === 0} className="rounded-xl bg-accent py-3 text-lg font-semibold text-white disabled:opacity-40" onClick={onStart}>
        Start
      </button>
      <p className="px-1 text-xs text-muted">Each scramble sets up one of the chosen cases. Times are kept on this device only, apart from your sessions.</p>
    </div>
  );
}

function TrainView({ state, onState, onBack }: { state: TrainerState; onState: (s: TrainerState) => void; onBack: () => void }) {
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

  const next = (trainer: TrainerState, sPrevious: string | null) => {
    const sCase = pickCase(trainer, sPrevious);
    const pll = sCase ? getPllCase(sCase) : undefined;
    if (!sCase || !pll) return;
    const nId = ++nRequest.current;
    setAttempt({ sCase, sScramble: null });
    const caseState = pllCaseState(pll, trainer.bAuf ? randomTurn() : 0, trainer.bAuf ? randomTurn() : 0);
    scrambleForState(caseState)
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
      const updated = addTime(stateRef.current, current.sCase, nMs);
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

  const lastCase = last ? getPllCase(last.sCase) : undefined;
  const nLastMean = last ? recentMean(state.mTimes[last.sCase]) : null;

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
          <p className="hide-when-active text-xs text-muted">Scramble with yellow on top, green in front</p>
          <div ref={elTime} className="time-display leading-none">
            {formatMs(0, nDp)}
          </div>
          <p className="mp-run-hint text-[15px] text-muted">Tap anywhere to stop</p>
        </div>
      </div>
      {lastCase && last ? (
        <section className="flex items-center gap-3 rounded-xl bg-surface p-3" data-testid="alg-reveal">
          <PllDiagram pll={lastCase} nSize={72} />
          <div className="min-w-0 flex-1">
            <p className="flex items-baseline justify-between gap-2">
              <b className="text-lg" data-testid="alg-reveal-name">
                {lastCase.sName} perm
              </b>
              <span className="font-mono font-semibold">{formatMs(last.nMs, nDp)}</span>
            </p>
            <p className="font-mono text-[15px] [word-spacing:2px]">{lastCase.sAlg}</p>
            <p className="text-xs text-muted">
              Mean {nLastMean !== null ? formatAverageMs(nLastMean, nDp) : "-"} of the last {Math.min(12, state.mTimes[last.sCase]?.length ?? 0)}
            </p>
          </div>
        </section>
      ) : (
        <p className="px-1 text-sm text-muted">Hold the timer, release to start, solve the last layer, tap to stop. The case is shown after the stop.</p>
      )}
    </div>
  );
}
