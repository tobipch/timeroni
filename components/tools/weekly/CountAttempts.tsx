"use client";
import { useEffect, useState } from "react";
import { S_PRIMARY } from "@/components/tools/RoomParts";
import type { RoomResult } from "@/components/tools/RoomTimer";
import { EventClock } from "@/components/timer/CountEntry";
import { ScramblePreview } from "@/components/timer/ScramblePreview";
import { SolutionNote } from "@/components/timer/SolutionNote";
import { ScrambleText } from "@/components/ScrambleText";
import { unlockAudio } from "@/lib/platform/audio";
import { countFmcMoves, solvesScramble } from "@/lib/scramble/fmc";
import { formatMultiTime, multiTimeLimitMs, N_MULTI_MIN_CUBES, parseMultiTime } from "@/lib/stats/multi";
import { clockText, clockView, N_FMC_LIMIT_MS, type EventClockState } from "@/lib/timer/eventClock";
import { N_WEEKLY_MULTI_MAX } from "@/lib/weekly/rules";

/* The Weekly Competition's attempts without a stopwatch: FMC (solution within the hour) and MultiBLD. */

const S_DNF = "h-11 self-center px-6 text-[15px] font-semibold text-muted";
const S_STEP = "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface-2 text-2xl font-semibold disabled:opacity-40";
const S_INPUT = "h-[58px] rounded-[14px] bg-surface-2 text-center font-mono text-[28px] font-bold";

function Stepper({ sLabel, n, nMin, nMax, onChange }: { sLabel: string; n: number; nMin: number; nMax: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center gap-3" role="group" aria-label={sLabel}>
      <button type="button" className={S_STEP} aria-label={`${sLabel} minus one`} disabled={n <= nMin} onClick={() => onChange(n - 1)}>
        &minus;
      </button>
      <output className="min-w-16 text-center font-mono text-[34px] leading-none font-bold">{n}</output>
      <button type="button" className={S_STEP} aria-label={`${sLabel} plus one`} disabled={n >= nMax} onClick={() => onChange(n + 1)}>
        +
      </button>
    </div>
  );
}

export function CubesPicker({ nCubes, onChange }: { nCubes: number; onChange: (n: number) => void }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <Stepper sLabel="Cubes" n={nCubes} nMin={N_MULTI_MIN_CUBES} nMax={N_WEEKLY_MULTI_MAX} onChange={onChange} />
      <p className="text-sm text-muted">cubes, limit {clockText(multiTimeLimitMs(nCubes), false)}</p>
    </div>
  );
}

function DnfButton({ bBusy, onDnf }: { bBusy: boolean; onDnf: () => void }) {
  return (
    <button
      type="button"
      className={S_DNF}
      disabled={bBusy}
      onClick={() => {
        if (window.confirm("Give up this attempt? It counts as DNF.")) onDnf();
      }}
    >
      Give up (DNF)
    </button>
  );
}

interface FmcProps {
  sScramble: string;
  /** Start of the hour on this device's clock. */
  nStart: number;
  sKept: string;
  bBusy: boolean;
  onKeep: (sSolution: string) => void;
  /** null = DNF. */
  onSend: (sSolution: string | null) => void;
}

/** FMC: the hour runs from the moment the scramble was shown, also with the app closed. The server counts the moves. */
export function FmcAttempt({ sScramble, nStart, sKept, bBusy, onKeep, onSend }: FmcProps) {
  const [sSolution, setSolution] = useState(sKept);
  const [nNow, setNow] = useState(() => Date.now());
  useEffect(() => {
    const nTimer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(nTimer);
  }, []);
  const view = clockView({ sSessionId: "weekly", kind: "fmc", nStart, nLimitMs: N_FMC_LIMIT_MS }, nNow);
  const { nMoves, aInvalid } = countFmcMoves(sSolution);
  const bValid = nMoves > 0 && aInvalid.length === 0 && solvesScramble(sScramble, sSolution);
  return (
    <div className="flex flex-1 flex-col items-stretch gap-3">
      <p className="text-center font-mono text-[19px] leading-snug font-semibold text-balance" data-testid="wc-scramble">
        <ScrambleText sScramble={sScramble} sWidth="(min(100vw, 36rem) - 4.25rem)" />
      </p>
      <div className="flex items-center justify-center gap-6">
        <div className="flex h-[112px] w-[150px] items-center justify-center">
          <ScramblePreview puzzle="3x3x3" scramble={sScramble} />
        </div>
        <div className="text-center">
          <p className={`font-mono text-[34px] leading-none font-bold tabular-nums ${view.bOver ? "text-holding" : view.bWarn ? "text-warn-12" : ""}`} role="timer" data-testid="wc-clock">
            {clockText(view.nLeftMs, true)}
          </p>
          <p className="mt-1 text-sm text-muted">{view.bOver ? "time's up, send now" : "left"}</p>
        </div>
      </div>
      <textarea
        aria-label="Solution"
        rows={3}
        spellCheck={false}
        autoComplete="off"
        placeholder="Type your solution, for example R U' F2"
        className="w-full resize-none rounded-xl bg-surface-2 px-3 py-2 font-mono"
        value={sSolution}
        onChange={(e) => {
          setSolution(e.target.value);
          onKeep(e.target.value);
        }}
      />
      <p className="min-h-5 text-center text-sm text-muted" data-testid="wc-solution-note">
        <SolutionNote sScramble={sScramble} sSolution={sSolution} />
      </p>
      <span className="flex-1" />
      <button type="button" className={S_PRIMARY} disabled={bBusy || !bValid} onClick={() => onSend(sSolution)}>
        Send
      </button>
      <DnfButton bBusy={bBusy} onDnf={() => onSend(null)} />
    </div>
  );
}

interface MultiProps {
  aScrambles: readonly string[];
  /** The clock runs since then. */
  nClockStart: number | null;
  /** The clock was stopped. */
  pending: RoomResult | null;
  bBusy: boolean;
  onClock: (nStart: number) => void;
  onTime: (nTimeMs: number) => void;
  onSend: (result: RoomResult & { nSolved: number }) => void;
}

/** MultiBLD: scramble the cubes, run the clock, then enter how many are solved. */
export function MultiAttempt({ aScrambles, nClockStart, pending, bBusy, onClock, onTime, onSend }: MultiProps) {
  const nCubes = aScrambles.length;
  const nLimitMs = multiTimeLimitMs(nCubes);
  const [nSolved, setSolved] = useState(nCubes);
  const [sTime, setTime] = useState(pending ? formatMultiTime(pending.nTimeMs) : "");
  const nTimeMs = parseMultiTime(sTime);
  const bTimeOk = nTimeMs !== null && nTimeMs > 0 && nTimeMs <= nLimitMs;
  const clock: EventClockState | null = nClockStart === null ? null : { sSessionId: "weekly", kind: "multi", nStart: nClockStart, nLimitMs, nCubes };
  const bStopped = pending !== null;
  return (
    <div className="flex flex-1 flex-col gap-3">
      {!bStopped && (
        <ol className="flex list-decimal flex-col gap-2 pl-8 font-mono text-[15px] font-semibold" data-testid="wc-scramble">
          {aScrambles.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      )}
      <span className="flex-1" />
      {bStopped ? (
        <div className="flex flex-col items-center gap-4">
          <p className="font-semibold">How many of {nCubes} are solved?</p>
          <Stepper sLabel="Solved" n={nSolved} nMin={0} nMax={nCubes} onChange={setSolved} />
          <label className="flex flex-col items-center gap-1 text-sm text-muted">
            Time (limit {clockText(nLimitMs, false)})
            <input className={`${S_INPUT} w-[150px] text-fg`} inputMode="decimal" autoComplete="off" placeholder="mm:ss" value={sTime} onChange={(e) => setTime(e.target.value.replace(/[^\d:]/g, "").slice(0, 5))} />
          </label>
        </div>
      ) : (
        <p className="text-center text-sm text-muted">Scramble your cubes first. The clock runs from your first look until you take the blindfold off.</p>
      )}
      <span className="flex-1" />
      {bStopped ? (
        <button type="button" className={S_PRIMARY} disabled={bBusy || !bTimeOk} onClick={() => bTimeOk && onSend({ nTimeMs, penalty: "none", nSolved })}>
          Send
        </button>
      ) : (
        <button
          type="button"
          className={S_PRIMARY}
          onClick={() => {
            unlockAudio();
            onClock(Date.now());
          }}
        >
          Start the clock
        </button>
      )}
      <DnfButton bBusy={bBusy} onDnf={() => onSend({ nTimeMs: 0, penalty: "dnf", nSolved: 0 })} />
      {clock && (
        <EventClock
          clock={clock}
          onEnd={(nElapsedMs) => {
            // Whole seconds, as they are ranked.
            const nWhole = Math.max(1000, Math.floor(nElapsedMs / 1000) * 1000);
            setTime(formatMultiTime(nWhole));
            onTime(nWhole);
          }}
        />
      )}
    </div>
  );
}
