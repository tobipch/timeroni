"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Modal } from "@/components/Modal";
import { getDataStore } from "@/lib/data/client";
import type { Solve } from "@/lib/db/schema";
import { playClockAlert, unlockAudio } from "@/lib/platform/audio";
import { triggerHaptic } from "@/lib/platform/haptics";
import { generateScramble } from "@/lib/scramble/cubing";
import { countFmcMoves, N_FMC_MAX_MOVES, solvesScramble } from "@/lib/scramble/fmc";
import { loadMultiAttempt, saveMultiAttempt } from "@/lib/scramble/multiStash";
import { clockText, clockView, loadClock, N_FMC_LIMIT_MS, saveClock, type EventClockState } from "@/lib/timer/eventClock";
import { formatMulti, formatMultiTime, isMultiDnf, multiPoints, multiTimeLimitMs, N_MULTI_MAX_CUBES, N_MULTI_MIN_CUBES, parseMultiTime } from "@/lib/stats/multi";
import { N_MS_PER_MOVE } from "@/lib/timer/time";

/*
 * FMC and MultiBLD on the timer tab (user request, approved prototype "FMC and MultiBLD"): no stopwatch,
 * the result is entered (move count / solved and attempted cubes and the time). Each has an optional clock:
 * FMC counts 60 minutes down, MultiBLD counts up to its limit (10 minutes per cube, at most 60).
 */

const S_BIG = "h-[68px] rounded-[14px] border border-black/10 bg-surface text-center font-mono font-bold dark:border-white/15";
const S_STEP = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-2xl font-semibold";
const S_LABEL = "text-xs font-semibold text-muted";

function Stepper({ sLabel, sValue, onStep, children }: { sLabel: string; sValue: string; onStep: (n: number) => void; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      <button type="button" className={S_STEP} aria-label={`${sLabel} minus one`} onClick={() => onStep(-1)} disabled={sValue === ""}>
        &minus;
      </button>
      {children}
      <button type="button" className={S_STEP} aria-label={`${sLabel} plus one`} onClick={() => onStep(1)}>
        +
      </button>
    </div>
  );
}

function ClockButton({ sText, onClick }: { sText: string; onClick: () => void }) {
  return (
    <button type="button" className="flex items-center gap-2 rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold" onClick={onClick} data-testid="clock-start">
      <span className="h-2.5 w-2.5 rounded-full bg-linear-to-b from-gradient-from to-gradient-to" aria-hidden="true" />
      {sText}
    </button>
  );
}

/**
 * The running clock, full screen (the tab bar hides as for a tool). Wall clock based: it also ends while
 * the app was closed. FMC ends early with two taps; MultiBLD stops with a tap anywhere.
 */
function EventClock({ clock, onEnd, onCancel }: { clock: EventClockState; onEnd: (nElapsedMs: number, bLimit: boolean) => void; onCancel: () => void }) {
  const bDown = clock.kind === "fmc";
  const [nNow, setNow] = useState(() => Date.now());
  const [bConfirm, setConfirm] = useState(false);
  // Reopened after the warning time: no late warning beep.
  const [bWarnedAtStart] = useState(() => clockView(clock, Date.now()).bWarn);
  const bWarnedRef = useRef(bWarnedAtStart);
  const bEndedRef = useRef(false);
  const onEndRef = useRef(onEnd);
  useEffect(() => {
    onEndRef.current = onEnd;
  });
  const view = clockView(clock, nNow);

  useEffect(() => {
    const elHtml = document.documentElement;
    elHtml.dataset.tool = "";
    const nTimer = window.setInterval(() => setNow(Date.now()), 250);
    return () => {
      window.clearInterval(nTimer);
      delete elHtml.dataset.tool;
    };
  }, []);

  useEffect(() => {
    if (view.bWarn && !bWarnedRef.current) {
      bWarnedRef.current = true;
      playClockAlert(false);
      triggerHaptic("warning");
    }
    if (view.bOver && !bEndedRef.current) {
      bEndedRef.current = true;
      playClockAlert(true);
      triggerHaptic("stop");
      // "Time's up" stays on screen a moment, then the entry takes over.
      const nTimer = window.setTimeout(() => onEndRef.current(clock.nLimitMs, true), 1500);
      return () => window.clearTimeout(nTimer);
    }
  }, [view.bWarn, view.bOver, clock.nLimitMs]);

  const sColour = view.bOver ? "text-holding" : view.bWarn ? "text-warn-12" : "";
  const nFraction = bDown ? view.nLeftMs / clock.nLimitMs : view.nElapsedMs / clock.nLimitMs;
  // On the body: inside the timer's middle area the bottom cards were painted over its lower part.
  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-4 bg-bg px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      role="timer"
      aria-label={bDown ? "FMC clock" : "MultiBLD clock"}
      data-testid="event-clock"
      onClick={() => {
        if (!bDown && !view.bOver && !bEndedRef.current) {
          bEndedRef.current = true;
          onEnd(view.nElapsedMs, false);
        }
      }}
    >
      {(view.bWarn || view.bOver) && (
        <p className="absolute top-[calc(env(safe-area-inset-top)+24px)] rounded-2xl bg-surface-2 px-4 py-2 text-sm font-semibold" role="status">
          {view.bOver ? (bDown ? "Time's up: enter your moves" : "Time limit reached") : "5 minutes left"}
        </p>
      )}
      <div className={`font-mono text-[clamp(64px,20vw,140px)] leading-none font-bold tabular-nums ${sColour}`} data-testid="event-clock-time">
        {clockText(bDown ? view.nLeftMs : view.nElapsedMs, bDown)}
      </div>
      <div className="h-2 w-[min(320px,80vw)] overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        <div className={`h-full rounded-full ${view.bWarn ? "bg-warn-12" : "bg-linear-to-r from-gradient-from to-gradient-to"}`} style={{ width: `${Math.max(0, Math.min(1, nFraction)) * 100}%` }} />
      </div>
      <p className="max-w-[300px] text-center text-sm text-muted">
        {bDown
          ? "Keeps counting with the screen off or the app closed."
          : `${clock.nCubes ?? ""} cubes \u00b7 limit ${clockText(clock.nLimitMs, false)}. Tap anywhere to stop; at the limit the attempt stops by itself.`}
      </p>
      <div className="flex gap-2">
        {bDown && (
          <button
            type="button"
            className="rounded-full bg-surface-2 px-4 py-2 text-sm font-semibold"
            onClick={(e) => {
              e.stopPropagation();
              if (!bConfirm) setConfirm(true);
              else if (!bEndedRef.current) {
                bEndedRef.current = true;
                onEnd(view.nElapsedMs, false);
              }
            }}
          >
            {bConfirm ? "Tap again to finish" : "Finish early"}
          </button>
        )}
        <button
          type="button"
          className="rounded-full px-4 py-2 text-sm font-semibold text-muted"
          onClick={(e) => {
            e.stopPropagation();
            onCancel();
          }}
        >
          Cancel
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** The clock of this session, restored after a reload; persisted on every change. */
function useEventClock(sSessionId: string) {
  const [clock, setClockState] = useState<EventClockState | null>(() => loadClock(sSessionId));
  const setClock = (next: EventClockState | null) => {
    saveClock(next);
    setClockState(next);
  };
  return [clock, setClock] as const;
}

export interface FmcResult {
  /** null = DNF. */
  nMoves: number | null;
  sSolution: string;
}

/** FMC: move count (1-80) or DNF, optional solution (counted and checked against the scramble). */
export function FmcEntry({ sSessionId, sScramble, lastSolve, onSave }: { sSessionId: string; sScramble: string | null; lastSolve: Solve | null; onSave: (result: FmcResult) => Promise<void> }) {
  const [sMoves, setMoves] = useState("");
  const [bDnf, setDnf] = useState(false);
  const [sSolution, setSolution] = useState("");
  const [bSaving, setSaving] = useState(false);
  const [clock, setClock] = useEventClock(sSessionId);
  const elMoves = useRef<HTMLInputElement>(null);

  const nMoves = Number(sMoves);
  const bMovesOk = /^\d+$/.test(sMoves) && nMoves >= 1 && nMoves <= N_FMC_MAX_MOVES;
  const count = sSolution.trim() ? countFmcMoves(sSolution) : null;
  const bSolves = count && count.aInvalid.length === 0 && sScramble ? solvesScramble(sScramble, sSolution) : null;
  const bCanSave = !bSaving && (bDnf || bMovesOk);

  const save = async () => {
    if (!bCanSave) return;
    setSaving(true);
    await onSave({ nMoves: bDnf ? null : nMoves, sSolution: sSolution.trim() });
    setSaving(false);
    setMoves("");
    setSolution("");
    setDnf(false);
  };
  const step = (n: number) => setMoves(String(Math.min(N_FMC_MAX_MOVES, Math.max(1, (bMovesOk ? nMoves : 30) + (bMovesOk ? n : 0)))));

  let sSolutionNote: ReactNode = null;
  if (count && count.aInvalid.length > 0) sSolutionNote = <span className="text-holding">Not allowed here: {count.aInvalid.slice(0, 3).join(" ")} (face turns, wide moves like Rw, rotations)</span>;
  else if (count)
    sSolutionNote = (
      <>
        Solution: <b className="text-fg">{count.nMoves} moves</b>
        {bSolves === true && <span className="text-ready"> &middot; solves the scramble</span>}
        {bSolves === false && <span className="text-holding"> &middot; does not solve the scramble</span>}
      </>
    );

  return (
    <div className="flex w-full max-w-[340px] flex-col items-center gap-2.5" data-testid="fmc-entry">
      <label htmlFor="fmc-moves" className={S_LABEL}>
        MOVES
      </label>
      <Stepper sLabel="Moves" sValue={sMoves} onStep={step}>
        <input
          ref={elMoves}
          id="fmc-moves"
          className={`${S_BIG} w-[110px] text-[44px] disabled:opacity-40`}
          inputMode="numeric"
          autoComplete="off"
          placeholder="--"
          disabled={bDnf}
          value={sMoves}
          onChange={(e) => setMoves(e.target.value.replace(/\D/g, "").slice(0, 2))}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
          }}
        />
      </Stepper>
      <button
        type="button"
        aria-pressed={bDnf}
        className={`rounded-full px-4 py-1 text-sm font-semibold ${bDnf ? "bg-holding text-white" : "bg-surface-2 text-muted"}`}
        onClick={() => setDnf(!bDnf)}
      >
        DNF
      </button>
      <textarea
        aria-label="Solution"
        rows={2}
        spellCheck={false}
        autoComplete="off"
        placeholder="Solution (optional): counts the moves"
        className="w-full resize-none rounded-xl border border-black/10 bg-surface px-3 py-2 font-mono dark:border-white/15"
        value={sSolution}
        onChange={(e) => {
          setSolution(e.target.value);
          const next = countFmcMoves(e.target.value);
          if (next.aInvalid.length === 0 && next.nMoves > 0) setMoves(String(Math.min(next.nMoves, 99)));
        }}
      />
      <p className="min-h-5 text-center text-sm text-muted" data-testid="fmc-solution-note">
        {sSolutionNote}
      </p>
      <button type="button" className="w-[200px] rounded-xl bg-accent py-2.5 font-semibold text-white disabled:opacity-40" disabled={!bCanSave} onClick={() => void save()}>
        Save
      </button>
      {lastSolve && (
        <p className="text-sm text-muted" data-testid="fmc-last">
          Last: {lastSolve.penalty === "dnf" ? "DNF" : `${lastSolve.timeMs / N_MS_PER_MOVE} moves`}
        </p>
      )}
      <ClockButton
        sText="Start 1 hour timer"
        onClick={() => {
          unlockAudio();
          setClock({ sSessionId, kind: "fmc", nStart: Date.now(), nLimitMs: N_FMC_LIMIT_MS });
        }}
      />
      {clock && (
        <EventClock
          clock={clock}
          onCancel={() => setClock(null)}
          onEnd={() => {
            setClock(null);
            elMoves.current?.focus();
          }}
        />
      )}
    </div>
  );
}

export interface MultiEntryResult {
  solved: number;
  attempted: number;
  nTimeMs: number;
  sScramble: string;
}

/** MultiBLD: cube count (= scrambles), solved, time; DNF and points as the WCA counts them. */
export function MultiEntry({ sSessionId, lastSolve, onSave }: { sSessionId: string; lastSolve: Solve | null; onSave: (result: MultiEntryResult) => Promise<void> }) {
  // The open attempt comes back after a tab switch or a reload, with the scrambles the cubes have already.
  const [kept] = useState(() => loadMultiAttempt(sSessionId));
  const [nCubes, setCubes] = useState(() => kept?.nCubes ?? lastSolve?.multi?.attempted ?? 5);
  const [sSolved, setSolved] = useState("");
  const [sTime, setTime] = useState("");
  const [nRound, setRound] = useState(0);
  const sBatch = `${nCubes}:${nRound}`;
  const [made, setMade] = useState<{ sBatch: string; a: string[] }>(() => ({ sBatch, a: kept?.aScrambles ?? [] }));
  // Scrambles of an earlier count or attempt are never shown with the new one.
  const aScrambles = made.sBatch === sBatch ? made.a : [];
  const [bList, setList] = useState(false);
  const [bSaving, setSaving] = useState(false);
  const [clock, setClock] = useEventClock(sSessionId);
  const elSolved = useRef<HTMLInputElement>(null);

  // One 3BLD scramble per cube, made one after the other; a new count or a saved attempt starts over.
  useEffect(() => {
    let bCurrent = true;
    const open = loadMultiAttempt(sSessionId);
    const aMade: string[] = open?.nCubes === nCubes ? [...open.aScrambles] : [];
    const next = () => {
      if (!bCurrent || aMade.length >= nCubes) return;
      generateScramble("333bf")
        .then((s) => {
          if (!bCurrent) return;
          aMade.push(s);
          setMade({ sBatch, a: [...aMade] });
          saveMultiAttempt({ sSessionId, nCubes, aScrambles: aMade });
          next();
        })
        .catch((error: unknown) => getDataStore().logError("MultiBLD scrambles", String(error)));
    };
    next();
    return () => {
      bCurrent = false;
    };
  }, [nCubes, sBatch, sSessionId]);

  const nLimitMs = multiTimeLimitMs(nCubes);
  const nSolved = Number(sSolved);
  const bSolvedOk = /^\d+$/.test(sSolved) && nSolved <= nCubes;
  const nTimeMs = parseMultiTime(sTime);
  const bTimeOk = nTimeMs !== null && nTimeMs <= nLimitMs;
  const bReady = aScrambles.length === nCubes;
  const bCanSave = !bSaving && bSolvedOk && bTimeOk;
  const result = { solved: nSolved, attempted: nCubes };

  let sPreview: ReactNode = null;
  if (sSolved !== "" && !bSolvedOk) sPreview = `Solved: 0 to ${nCubes}`;
  else if (nTimeMs !== null && nTimeMs > nLimitMs) sPreview = `Over the limit of ${clockText(nLimitMs, false)}`;
  else if (bSolvedOk)
    sPreview = isMultiDnf(result) ? (
      <>
        <b className="text-fg">DNF</b> &middot; {nSolved < 2 ? "fewer than 2 solved" : "more unsolved than solved"}
      </>
    ) : (
      <>
        <b className="text-fg">
          {multiPoints(result)} {multiPoints(result) === 1 ? "point" : "points"}
        </b>{" "}
        &middot; {nSolved}/{nCubes}
        {bTimeOk ? ` in ${formatMultiTime(nTimeMs)}` : ""}
      </>
    );

  const save = async () => {
    if (!bCanSave || nTimeMs === null) return;
    setSaving(true);
    await onSave({ solved: nSolved, attempted: nCubes, nTimeMs, sScramble: aScrambles.join("\n") });
    setSaving(false);
    setSolved("");
    setTime("");
    saveMultiAttempt({ sSessionId, nCubes, aScrambles: [] });
    setRound((n) => n + 1);
  };
  const setCount = (n: number) => setCubes(Math.min(N_MULTI_MAX_CUBES, Math.max(N_MULTI_MIN_CUBES, n)));

  return (
    <div className="flex w-full max-w-[360px] flex-col items-center gap-2.5" data-testid="multi-entry">
      <button type="button" className="rounded-xl bg-surface px-3 py-2 text-sm font-semibold" onClick={() => setList(true)} data-testid="multi-scrambles">
        {bReady ? `${nCubes} scrambles \u00b7 tap to show` : `Generating scrambles... ${aScrambles.length}/${nCubes}`}
      </button>
      <div className="flex items-end gap-2">
        <div className="flex flex-col items-center gap-1.5">
          <label htmlFor="multi-solved" className={S_LABEL}>
            SOLVED
          </label>
          <input
            ref={elSolved}
            id="multi-solved"
            className={`${S_BIG} h-[62px] w-[84px] text-[34px]`}
            inputMode="numeric"
            autoComplete="off"
            placeholder="-"
            value={sSolved}
            onChange={(e) => setSolved(e.target.value.replace(/\D/g, "").slice(0, 3))}
          />
        </div>
        <span className="pb-3 text-3xl text-muted" aria-hidden="true">
          /
        </span>
        <div className="flex flex-col items-center gap-1.5">
          <label htmlFor="multi-attempted" className={S_LABEL}>
            ATTEMPTED
          </label>
          <Stepper sLabel="Cubes" sValue={String(nCubes)} onStep={(n) => setCount(nCubes + n)}>
            <input
              id="multi-attempted"
              className={`${S_BIG} h-[62px] w-[84px] text-[34px]`}
              inputMode="numeric"
              autoComplete="off"
              value={nCubes}
              onChange={(e) => {
                const n = Number(e.target.value.replace(/\D/g, "").slice(0, 3));
                if (n >= N_MULTI_MIN_CUBES) setCount(n);
              }}
            />
          </Stepper>
        </div>
      </div>
      <label htmlFor="multi-time" className={S_LABEL}>
        TIME
      </label>
      <input
        id="multi-time"
        className={`${S_BIG} h-[62px] w-[150px] text-[34px]`}
        inputMode="decimal"
        autoComplete="off"
        placeholder="mm:ss"
        value={sTime}
        onChange={(e) => setTime(e.target.value.replace(/[^\d:]/g, "").slice(0, 5))}
        onKeyDown={(e) => {
          if (e.key === "Enter") void save();
        }}
      />
      <p className="min-h-5 text-center text-sm text-muted" data-testid="multi-preview">
        {sPreview}
      </p>
      <button type="button" className="w-[200px] rounded-xl bg-accent py-2.5 font-semibold text-white disabled:opacity-40" disabled={!bCanSave} onClick={() => void save()}>
        Save
      </button>
      {lastSolve?.multi && (
        <p className="text-sm text-muted" data-testid="multi-last">
          Last: {formatMulti(lastSolve, true)}
        </p>
      )}
      <ClockButton
        sText={`Start timer (limit ${clockText(nLimitMs, false)})`}
        onClick={() => {
          unlockAudio();
          setClock({ sSessionId, kind: "multi", nStart: Date.now(), nLimitMs, nCubes });
        }}
      />
      {clock && (
        <EventClock
          clock={clock}
          onCancel={() => setClock(null)}
          onEnd={(nElapsedMs) => {
            setClock(null);
            if (clock.nCubes) setCount(clock.nCubes);
            setTime(formatMultiTime(nElapsedMs));
            elSolved.current?.focus();
          }}
        />
      )}
      <Modal sTitle={`${nCubes} scrambles`} bOpen={bList} onClose={() => setList(false)}>
        <ol className="flex list-decimal flex-col gap-2 pl-6 font-mono text-[15px]" data-testid="multi-scramble-list">
          {aScrambles.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
        {!bReady && <p className="mt-2 text-sm text-muted">Generating... {aScrambles.length}/{nCubes}</p>}
        <button
          type="button"
          className="mt-4 w-full rounded-xl bg-accent py-2.5 font-semibold text-white"
          onClick={() => {
            navigator.clipboard
              ?.writeText(aScrambles.map((s, i) => `${i + 1}. ${s}`).join("\n"))
              .then(() => triggerHaptic("confirm"))
              .catch((error: unknown) => console.warn("Copy failed:", error));
          }}
        >
          Copy All
        </button>
      </Modal>
    </div>
  );
}
