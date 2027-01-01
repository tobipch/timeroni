"use client";
import { ScrambleText } from "@/components/ScrambleText";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { CloseIcon } from "@/components/Icons";
import { ScramblePreview } from "@/components/timer/ScramblePreview";
import { useToolTimer } from "@/components/tools/useToolTimer";
import { N_MP_DNF } from "@/lib/prestige/rules";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import { parseManualTime } from "@/lib/timer/manualEntry";
import type { Penalty } from "@/lib/timer/time";

/** The texts the timer shows (Manchester Prestige has two languages, Cube Battle English only). */
export interface RoomTimerTexts {
  scrambleLoading: string;
  running: string;
  tapStart: string;
  waitingFor: (sNames: string) => string;
  sent: string;
  redo: string;
  send: string;
  typed: string;
  typedPh: string;
  /** Back from typing to the timer. */
  typedOff: string;
}

/** The time and its penalty, which can still be changed. */
export interface RoomResult {
  nTimeMs: number;
  penalty: Penalty;
}

interface Props {
  t: RoomTimerTexts;
  /** A result as shown (Prestige: hundredths, Cube Battle: the "Times Displayed To" setting). */
  formatTime: (nMs: number) => string;
  /** A line under a result (Prestige: the rounded seconds and the name of the time). */
  hint?: (nMs: number) => string;
  /** Prefix of the test ids ("mp", "cb"). */
  sTestPrefix: string;
  sScramble: string | null;
  /** The scramble's puzzle: its image shows when the timer shows one ("Show Scramble Image", its size too). */
  sPuzzle?: string;
  /** The player still owes a result for the open round. */
  bCanStart: boolean;
  /** Own result of the open round (sent). */
  nMyMs: number | null;
  /** Names of the players who are still solving. */
  aWaitingFor: string[];
  nRound: number;
  /** The effective result (ms, N_MP_DNF), and the time with its penalty (Cube Battle saves it to a session). */
  onSubmit: (nMs: number, result: RoomResult) => Promise<boolean>;
  /** An attempt runs (true) or stopped (false). */
  onActive: (bActive: boolean) => void;
  /** An own result is known (after a stop or a typed time): the room shows its popup or legend. */
  onOwnResult: (nMs: number) => void;
  /** A sheet covers the room: no new attempt from the keyboard. */
  bBlocked?: boolean;
  /** Right side of the row under the timer (the room's switch). */
  footer?: ReactNode;
  /** A line under the time that is not about this result (Cube Battle: where the last time was saved). */
  note?: ReactNode;
  /** Phones: fills the box while the others still solve (Cube Battle: the last rounds and the standings). */
  waitingInfo?: ReactNode;
  /** Weekly Competition: every attempt counts, so a result cannot be thrown away ("Redo"). */
  bFinal?: boolean;
  /** Weekly Competition: a result that is not sent yet (kept over a reload). */
  initialPending?: RoomResult | null;
  /** The result waiting for "Send" changed (a stop, a penalty). */
  onPending?: (result: RoomResult) => void;
  /** The timer started. */
  onRunning?: () => void;
  bNoInspection?: boolean;
  /**
   * Races and Battle royale: a result goes at once, without "Send"; its penalty can be changed afterwards (footer). The time at
   * rest is then `sRestText`.
   */
  bAuto?: boolean;
  sRestText?: string;
}

/** Type size of the scramble by its length: a 7x7 has to fit above the time as well. */
const scrambleSize = (sScramble: string): string => (sScramble.length <= 75 ? "text-[19px]" : sScramble.length <= 150 ? "text-base" : sScramble.length <= 230 ? "text-[15px]" : "text-[13px]");
/** The first names, then "+N": twelve players would fill the timer. */
const N_NAMES_MAX = 3;
const shortNames = (aNames: readonly string[]): string => aNames.slice(0, N_NAMES_MAX).join(", ") + (aNames.length > N_NAMES_MAX ? ` +${aNames.length - N_NAMES_MAX}` : "");

const effectiveMs = (nTimeMs: number, penalty: Penalty): number => (penalty === "dnf" ? N_MP_DNF : nTimeMs + (penalty === "plus2" ? 2000 : 0));
/** A finger opens the screen keyboard with the focus: only when the player asks for it, it would cover the scramble. */
const isTouch = (): boolean => matchMedia("(pointer: coarse)").matches;
/** The player's choice between timer and typing, kept while the app is open (a tournament match has a timer per solve). */
let bTypingChosen: boolean | null = null;
const M_IMAGE = { small: "max-h-[120px] max-w-[180px]", medium: "max-h-[150px] max-w-[260px]", large: "max-h-[210px]" } as const;
const A_ACTIVE = new Set(["inspecting", "holding", "ready", "running", "stopped"]);

/**
 * The player's own timer in a rooms tool (Manchester Prestige, Cube Battle, races, Battle royale): the main timer's machine (hold time, inspection from the settings) on a
 * touch area, Space on a keyboard, or a typed time. A result is sent only on "Send" (penalty, redo). It
 * fills the height its parent gives it (scramble, time, one row of controls).
 */
export function RoomTimer({ t, formatTime, hint, sTestPrefix, sScramble, sPuzzle, bCanStart, nMyMs, aWaitingFor, nRound, onSubmit, onActive, onOwnResult, bBlocked = false, footer, note, waitingInfo, bFinal = false, initialPending = null, onPending, onRunning, bNoInspection = false, bAuto = false, sRestText }: Props) {
  const elRoot = useRef<HTMLDivElement>(null);
  const elSurface = useRef<HTMLDivElement>(null);
  const elTime = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState<RoomResult | null>(initialPending);
  const [bSending, setSending] = useState(false);
  const [sTyped, setTyped] = useState("");
  const { bShowScrambleImage, scrambleImageSize, timerMode } = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  // The setting "Timer Mode: Typing" counts here too; the player's own choice stays from round to round.
  const [bTyping, setTypingState] = useState(bTypingChosen ?? timerMode === "typing");
  const setTyping = (b: boolean) => {
    bTypingChosen = b;
    setTypingState(b);
  };
  const bStartable = !bBlocked && bCanStart && pending === null && sScramble !== null && !bSending;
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
  const sRest = nPendingMs !== null ? formatTime(nPendingMs) : nMyMs !== null ? formatTime(nMyMs) : (sRestText ?? formatTime(0));
  useToolTimer(elRoot, elSurface, elTime, {
    bKeyboard: true,
    bNoInspection,
    canStart: () => bStartableRef.current,
    onResult: ({ nTimeMs, penalty }) => {
      const result = { nTimeMs, penalty };
      if (bAuto) return void onSubmit(effectiveMs(nTimeMs, penalty), result);
      setPending(result);
      onPending?.(result);
      if (result.penalty !== "dnf") onOwnResultRef.current(effectiveMs(result.nTimeMs, result.penalty));
    },
    onPhase: (phase) => {
      const bWas = A_ACTIVE.has(phaseRef.current);
      phaseRef.current = phase;
      const bNow = A_ACTIVE.has(phase);
      if (bWas !== bNow) onActiveRef.current(bNow);
      if (phase === "running") onRunning?.();
    },
    sRestText: sRest,
  });

  // On a computer the field has the focus as soon as a time can be typed (user request).
  const elField = useRef<HTMLInputElement>(null);
  const bAskedRef = useRef(false);
  const bField = bCanStart && pending === null && bTyping;
  useLayoutEffect(() => {
    if (bField && !bBlocked && (bAskedRef.current || !isTouch())) elField.current?.focus({ preventScroll: true });
    bAskedRef.current = false;
  }, [bField, bBlocked, nRound]);
  const bTypeable = !bBlocked && bCanStart && pending === null && !bSending;
  // A digit typed anywhere starts the typing: the field opens with it and takes the focus.
  useEffect(() => {
    if (!bTypeable) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!/^\d$/.test(e.key) || e.repeat || e.ctrlKey || e.metaKey || e.altKey || A_ACTIVE.has(phaseRef.current)) return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select") !== null) return;
      // Entered here, not by the browser: a phone with a keyboard lost the first digit to the focus change.
      e.preventDefault();
      flushSync(() => {
        setTyping(true);
        setTyped((sText) => sText + e.key);
      });
      const el = elField.current;
      el?.focus({ preventScroll: true });
      el?.setSelectionRange(el.value.length, el.value.length);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [bTypeable]);

  const send = async (result: RoomResult) => {
    setSending(true);
    const bOk = await onSubmit(effectiveMs(result.nTimeMs, result.penalty), result);
    setSending(false);
    if (bOk) {
      setPending(null);
      setTyped("");
      // The next scramble must not wait behind the screen keyboard.
      if (isTouch()) elField.current?.blur();
    }
  };
  const onTyped = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseManualTime(sTyped);
    if (!parsed) return;
    if (parsed.penalty !== "dnf") onOwnResult(effectiveMs(parsed.nTimeMs, parsed.penalty));
    void send({ nTimeMs: parsed.nTimeMs, penalty: parsed.penalty });
  };

  const shownMs = nPendingMs ?? nMyMs;
  // Sent: the scramble is done, nobody should scramble it again (user request).
  const bWaiting = nMyMs !== null && pending === null;

  const S_BUTTON = "h-11 flex-1 rounded-xl font-semibold";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      {/* While an attempt runs the box covers the whole screen (CSS on data-phase), so a stop can land anywhere. */}
      <div ref={elRoot} className="mp-timer timer-root relative flex flex-1 flex-col overflow-hidden" style={{ padding: 0 }} data-phase="idle" data-testid={`${sTestPrefix}-timer`}>
        <div ref={elSurface} className="absolute inset-0" aria-hidden="true" data-testid={`${sTestPrefix}-surface`} />
        <div className="pointer-events-none relative flex flex-1 flex-col gap-2.5">
          {bWaiting ? (
            <p className="hide-when-active py-1 text-center text-[22px] leading-snug font-bold text-balance" role="status" data-testid={`${sTestPrefix}-sent`}>
              {aWaitingFor.length ? t.waitingFor(shortNames(aWaitingFor)) : t.sent}
            </p>
          ) : (
            <p
              className={`hide-when-active text-center font-mono leading-snug font-semibold text-balance whitespace-pre-line ${scrambleSize(sScramble ?? "")}`}
              data-testid={`${sTestPrefix}-scramble`}
            >
              {sScramble ? <ScrambleText sScramble={sScramble} sWidth="(min(100vw, 36rem) - 4.25rem)" /> : t.scrambleLoading}
            </p>
          )}
          <div className={`mp-timer-body flex flex-1 flex-col items-center justify-center gap-2 rounded-[20px] px-2 py-3 text-center ${bAuto ? "" : "bg-surface-2"}`} data-info={(bWaiting && waitingInfo !== undefined) || undefined}>
            <div ref={elTime} className="time-display leading-none" data-testid={`${sTestPrefix}-time`}>
              {formatTime(0)}
            </div>
            <p className="mp-run-hint text-[15px] text-muted">{t.running}</p>
            {shownMs !== null && hint && (
              <p className="hide-when-active text-[15px] text-muted" data-testid={`${sTestPrefix}-time-hint`}>
                {hint(shownMs)}
              </p>
            )}
            {shownMs === null && bCanStart && <p className="hide-when-active text-[15px] text-muted">{t.tapStart}</p>}
            {note && <div className="hide-when-active text-[13px] text-muted">{note}</div>}
            {bWaiting && waitingInfo !== undefined && (
              <div className="pointer-events-auto min-h-0 w-full flex-1 basis-0 overflow-y-auto px-2 min-[1100px]:hidden" tabIndex={0} role="group" aria-label="Results so far">
                {waitingInfo}
              </div>
            )}
            {sPuzzle && bShowScrambleImage && sScramble !== null && !bWaiting && (
              // Takes the height that is left. Below 56 px it would be a speck: it wraps into a second, clipped column.
              <div className={`hide-when-active flex w-full flex-1 flex-col flex-wrap content-start overflow-hidden ${M_IMAGE[scrambleImageSize]}`} data-testid={`${sTestPrefix}-image`}>
                <span className="h-px w-full" />
                <div className="min-h-0 w-full flex-[1_1_56px]">
                  <ErrorBoundary name="Scramble image" bCompact>
                    <ScramblePreview puzzle={sPuzzle} scramble={sScramble} />
                  </ErrorBoundary>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      {pending !== null ? (
        <div className="flex flex-col gap-2" data-testid={`${sTestPrefix}-pending`}>
          <div className="flex gap-2" role="group" aria-label="Penalty">
            {(["none", "plus2", "dnf"] as const).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={pending.penalty === p}
                // An inspection DNF has no time to fall back to.
                disabled={pending.nTimeMs === 0 && p !== "dnf"}
                className={`${S_BUTTON} font-mono disabled:opacity-40 ${pending.penalty === p ? "bg-fg text-bg" : "bg-surface-2"}`}
                onClick={() => {
                  setPending({ ...pending, penalty: p });
                  onPending?.({ ...pending, penalty: p });
                }}
              >
                {p === "none" ? "OK" : p === "plus2" ? "+2" : "DNF"}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            {!bFinal && (
              <button type="button" className={`${S_BUTTON} bg-surface-2`} onClick={() => setPending(null)}>
                {t.redo}
              </button>
            )}
            <button type="button" disabled={bSending} className={`${S_BUTTON} bg-accent text-white disabled:opacity-60`} onClick={() => void send({ nTimeMs: pending.nTimeMs, penalty: pending.penalty })}>
              {t.send}
            </button>
          </div>
        </div>
      ) : bCanStart && bTyping ? (
        <form className="flex gap-2" onSubmit={onTyped}>
          <button type="button" aria-label={t.typedOff} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-surface-2 text-muted" onClick={() => setTyping(false)}>
            <CloseIcon />
          </button>
          <input
            ref={elField}
            className="h-11 min-w-0 flex-1 rounded-xl bg-surface-2 px-3"
            inputMode="decimal"
            autoComplete="off"
            placeholder={t.typedPh}
            aria-label={t.typed}
            value={sTyped}
            onChange={(e) => setTyped(e.target.value)}
          />
          <button type="submit" disabled={bSending || parseManualTime(sTyped) === null} className="h-11 rounded-xl bg-accent px-4 font-semibold text-white disabled:opacity-50">
            {t.send}
          </button>
        </form>
      ) : (
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2">
          {bCanStart ? (
            <button type="button" className="h-11 px-1 text-[15px] font-bold text-accent-text" onClick={() => {
                bAskedRef.current = true;
                setTyping(true);
              }}>
              {t.typed}
            </button>
          ) : (
            // The footer fills the row by itself in races.
            !bAuto && <span />
          )}
          {footer}
        </div>
      )}
    </div>
  );
}
