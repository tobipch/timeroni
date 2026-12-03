"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useHalfTimer } from "@/components/tools/versus/useHalfTimer";
import type { MpTexts } from "@/lib/prestige/i18n";
import { formatMpTime, kindOf, N_MP_DNF, roundedSeconds } from "@/lib/prestige/rules";
import type { SolveResult } from "@/lib/timer/machine";
import { parseManualTime } from "@/lib/timer/manualEntry";
import type { Penalty } from "@/lib/timer/time";

interface Props {
  t: MpTexts;
  sScramble: string | null;
  /** The player still owes a result for the open round. */
  bCanStart: boolean;
  /** Own result of the open round (sent). */
  nMyMs: number | null;
  /** Names of the players who are still solving. */
  aWaitingFor: string[];
  nRound: number;
  onSubmit: (nMs: number) => Promise<boolean>;
  /** An attempt runs (true) or stopped (false). */
  onActive: (bActive: boolean) => void;
  /** An own result is known (after a stop or a typed time): the room shows its popup or legend. */
  onOwnResult: (nMs: number) => void;
}

const effectiveMs = (nTimeMs: number, penalty: Penalty): number => (penalty === "dnf" ? N_MP_DNF : nTimeMs + (penalty === "plus2" ? 2000 : 0));
const A_ACTIVE = new Set(["inspecting", "holding", "ready", "running", "stopped"]);

/**
 * The player's own timer: the main timer's machine (hold time, inspection from the settings) on a
 * touch area, Space on a keyboard, or a typed time. A result is sent only on "Send" (penalty, redo).
 */
export function PrestigeTimer({ t, sScramble, bCanStart, nMyMs, aWaitingFor, nRound, onSubmit, onActive, onOwnResult }: Props) {
  const elRoot = useRef<HTMLDivElement>(null);
  const elSurface = useRef<HTMLDivElement>(null);
  const elTime = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState<SolveResult | null>(null);
  const [bSending, setSending] = useState(false);
  const [sTyped, setTyped] = useState("");
  const bStartable = bCanStart && pending === null && sScramble !== null && !bSending;
  const bStartableRef = useRef(bStartable);
  const phaseRef = useRef("idle");
  const onActiveRef = useRef(onActive);
  const onOwnResultRef = useRef(onOwnResult);
  useEffect(() => {
    bStartableRef.current = bStartable;
    onActiveRef.current = onActive;
    onOwnResultRef.current = onOwnResult;
  });

  // A new round: nothing pending from the last one.
  const [nShownRound, setShownRound] = useState(nRound);
  if (nShownRound !== nRound) {
    setShownRound(nRound);
    setPending(null);
  }

  const nPendingMs = pending ? effectiveMs(pending.nTimeMs, pending.penalty) : null;
  const sRest = nPendingMs !== null ? formatMpTime(nPendingMs) : nMyMs !== null ? formatMpTime(nMyMs) : "0.00";
  const timer = useHalfTimer(elRoot, elSurface, elTime, {
    canStart: () => bStartableRef.current,
    onResult: (result) => {
      setPending(result);
      if (result.penalty !== "dnf") onOwnResultRef.current(effectiveMs(result.nTimeMs, result.penalty));
    },
    onPhase: (phase) => {
      const bWas = A_ACTIVE.has(phaseRef.current);
      phaseRef.current = phase;
      const bNow = A_ACTIVE.has(phase);
      if (bWas !== bNow) onActiveRef.current(bNow);
    },
    sRestText: sRest,
  });

  // Space starts and stops like on the timer tab (not while typing).
  useEffect(() => {
    const bIgnore = (e: KeyboardEvent) => e.code !== "Space" || e.repeat || (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, button, summary") !== null);
    const onDown = (e: KeyboardEvent) => {
      if (bIgnore(e)) return;
      const bRest = phaseRef.current === "idle" || phaseRef.current === "result";
      if (bRest && !bStartableRef.current) return;
      e.preventDefault();
      timer.dispatch({ type: "press", t: e.timeStamp, id: "k:Space" });
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      timer.dispatch({ type: "release", t: e.timeStamp, id: "k:Space" });
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [timer]);

  const send = async (nMs: number) => {
    setSending(true);
    const bOk = await onSubmit(nMs);
    setSending(false);
    if (bOk) {
      setPending(null);
      setTyped("");
    }
  };
  const onTyped = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseManualTime(sTyped);
    if (!parsed) return;
    const nMs = effectiveMs(parsed.nTimeMs, parsed.penalty);
    if (parsed.penalty !== "dnf") onOwnResult(nMs);
    void send(nMs);
  };

  const shownMs = nPendingMs ?? nMyMs;
  const kind = shownMs !== null ? kindOf(shownMs) : null;
  const nRounded = shownMs !== null ? roundedSeconds(shownMs) : null;

  return (
    <div className="flex flex-col gap-2">
      {/* While an attempt runs the box covers the whole screen (CSS on data-phase), so a stop can land anywhere. */}
      <div ref={elRoot} className="mp-timer timer-root relative overflow-hidden rounded-xl bg-surface-2" style={{ padding: 0 }} data-phase="idle" data-testid="mp-timer">
        <div ref={elSurface} className="absolute inset-0" aria-hidden="true" data-testid="mp-surface" />
        <div className="mp-timer-body pointer-events-none relative flex min-h-[200px] flex-col items-center justify-center gap-2 px-4 py-4">
          <p className="hide-when-active text-center font-mono text-[15px] leading-snug font-semibold" data-testid="mp-scramble">
            {sScramble ?? t.scrambleLoading}
          </p>
          <div ref={elTime} className="time-display leading-none" data-testid="mp-time">
            0.00
          </div>
          <p className="mp-run-hint text-[15px] text-muted">{t.running}</p>
          {shownMs !== null && (
            <p className="hide-when-active text-sm text-muted" data-testid="mp-time-hint">
              {nRounded === null ? "West Sahara" : t.rounded(nRounded)}
              {kind && kind !== "ws" ? ` \u00b7 ${t.kinds[kind]}` : ""}
            </p>
          )}
          {shownMs === null && bCanStart && <p className="hide-when-active text-sm text-muted">{t.tapStart}</p>}
          {nMyMs !== null && pending === null && (
            <p className="hide-when-active text-sm text-muted" data-testid="mp-sent">
              {aWaitingFor.length ? t.waitingFor(aWaitingFor.join(", ")) : t.sent}
            </p>
          )}
        </div>
      </div>
      {pending !== null && (
        <div className="flex flex-col gap-2" data-testid="mp-pending">
          <div className="flex gap-2" role="group" aria-label="Penalty">
            {(["none", "plus2", "dnf"] as const).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={pending.penalty === p}
                // An inspection DNF has no time to fall back to.
                disabled={pending.nTimeMs === 0 && p !== "dnf"}
                className={`flex-1 rounded-lg py-2 font-mono font-bold disabled:opacity-40 ${pending.penalty === p ? "bg-accent text-white" : "bg-surface-2"}`} onClick={() => setPending({ ...pending, penalty: p })}>
                {p === "none" ? "OK" : p === "plus2" ? "+2" : "DNF"}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" className="flex-1 rounded-lg bg-surface-2 py-2.5 font-semibold" onClick={() => setPending(null)}>
              {t.redo}
            </button>
            <button type="button" disabled={bSending} className="flex-1 rounded-lg bg-accent py-2.5 font-semibold text-white disabled:opacity-60" onClick={() => void send(effectiveMs(pending.nTimeMs, pending.penalty))}>
              {t.send}
            </button>
          </div>
        </div>
      )}
      {bCanStart && pending === null && (
        <form className="flex gap-2" onSubmit={onTyped}>
          <input
            className="min-w-0 flex-1 rounded-lg bg-surface-2 px-3 py-2"
            inputMode="decimal"
            autoComplete="off"
            placeholder={t.typedPh}
            aria-label={t.typed}
            value={sTyped}
            onChange={(e) => setTyped(e.target.value)}
          />
          <button type="submit" disabled={bSending || parseManualTime(sTyped) === null} className="rounded-lg bg-accent px-4 font-semibold text-white disabled:opacity-50">
            {t.send}
          </button>
        </form>
      )}
    </div>
  );
}
