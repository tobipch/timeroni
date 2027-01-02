"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { DeleteKeyIcon } from "@/components/Icons";
import { isEditableTarget, isModalOpen } from "@/components/timer/keyTarget";
import { addTyped, parseManualTime, togglePenalty, typedView, type ManualTime } from "@/lib/timer/manualEntry";
import type { Penalty } from "@/lib/timer/time";

interface Props {
  /** The shown time (last solve) with its crown or PB line; a typed time takes its place. */
  time: ReactNode;
  /** Everything about the shown time (penalty bar, target...); gives way while a time is typed. */
  below: ReactNode;
  /** Text and penalty of the shown solve, null without one. */
  last: { sText: string; penalty: Penalty; bHasTime: boolean } | null;
  /** No time is due (a race waits for the others). */
  bDisabled: boolean;
  /** Touch device: the app's own keys (in `elPad`) instead of a keyboard. */
  bPad: boolean;
  elPad: HTMLElement | null;
  onLastPenalty: (penalty: Penalty) => void;
  onSubmit: (time: ManualTime) => void;
}

const S_KEY = "typing-key flex items-center justify-center rounded-xl bg-surface font-semibold active:bg-surface-2 disabled:text-muted/50";

/**
 * Typed times (user's choice 2027-01-02, variant A): the big time is the field. "1234" = 12.34, "1:23.45", "12.34+",
 * "d" = DNF. Enter saves. Touch devices get the app's own keys instead of the system keyboard, which covered the
 * statistics; +2 and DNF change the time that is shown: the typed one, else the last solve.
 */
export function ManualEntry({ time, below, last, bDisabled, bPad, elPad, onLastPenalty, onSubmit }: Props) {
  const [sValue, setValue] = useState("");
  const [bInvalid, setInvalid] = useState(false);
  const sValueRef = useRef("");
  const elField = useRef<HTMLInputElement>(null);

  const change = (sNew: string) => {
    sValueRef.current = sNew;
    setValue(sNew);
    setInvalid(false);
  };
  const save = () => {
    const sTyped = sValueRef.current;
    if (bDisabled || sTyped.trim() === "") return;
    const parsed = parseManualTime(sTyped);
    if (!parsed) {
      setInvalid(true);
      return;
    }
    onSubmit(parsed);
    change("");
  };
  const penaltyKey = (penalty: "plus2" | "dnf") => {
    if (sValueRef.current !== "") change(togglePenalty(sValueRef.current, penalty));
    else if (last) onLastPenalty(last.penalty === penalty ? "none" : penalty);
    else if (penalty === "dnf") change("d");
  };

  useEffect(() => {
    if (bDisabled || matchMedia("(pointer: coarse)").matches || isModalOpen() || isEditableTarget(document.activeElement)) return;
    elField.current?.focus({ preventScroll: true });
  }, [bDisabled]);

  // Keys typed while the field has no focus (a tablet with a keyboard never gives it the focus).
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keyRef.current = (e) => {
      if (bDisabled || e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target) || isModalOpen()) return;
      const sTyped = sValueRef.current;
      if (e.key === "Enter" || e.key === "Backspace") {
        // Enter on a focused key presses that key; on the tab that was tapped before, it saves.
        if (sTyped === "" || (e.key === "Enter" && e.target instanceof Element && e.target.closest("form, .typing-pad"))) return;
        e.preventDefault();
        if (e.key === "Enter") save();
        else change(sTyped.slice(0, -1));
        return;
      }
      if (e.repeat || !/^[\d.,:d+]$/i.test(e.key) || (e.key === "+" && sTyped === "")) return;
      // Entered here, not by the browser: a phone with a keyboard loses the first digit to the focus change.
      e.preventDefault();
      flushSync(() => change(sTyped + e.key));
      if (bPad) return;
      const el = elField.current;
      el?.focus({ preventScroll: true });
      el?.setSelectionRange(el.value.length, el.value.length);
    };
  });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const bTyped = sValue.trim() !== "";
  const view = typedView(sValue);
  const shownPenalty = bTyped ? view.penalty : (last?.penalty ?? "none");
  const digit = (sKey: string) => (
    <button key={sKey} type="button" className={`${S_KEY} text-2xl`} disabled={bDisabled} onClick={() => change(addTyped(sValueRef.current, sKey))}>
      {sKey}
    </button>
  );

  return (
    <form
      className="flex w-full shrink-0 flex-col items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
        if (!bPad) elField.current?.focus({ preventScroll: true });
      }}
    >
      <div className={`relative flex w-full flex-col items-center ${bPad ? "" : "max-w-[420px] border-b-[3px] border-surface pb-4 focus-within:border-accent"}`}>
        <div className={`flex flex-col items-center gap-2 ${bTyped ? "invisible" : ""}`}>{time}</div>
        {bTyped && (
          <div className={`absolute inset-x-0 flex items-center justify-center ${bPad ? "bottom-0" : "bottom-4"}`} aria-hidden="true">
            <span className="time-display leading-none whitespace-nowrap" style={{ "--time-chars": String(view.sText.length + 0.5) } as CSSProperties} data-testid="typed-time">
              {view.sText}
            </span>
            <i className="ml-1.5 h-12 w-[3px] bg-accent-text" />
          </div>
        )}
        {/* The real field lies invisibly over the time. Touch devices type with the keys below, so touches pass through (swipes). */}
        <input
          ref={elField}
          aria-label="Enter time"
          aria-invalid={bInvalid}
          inputMode={bPad ? "none" : "decimal"}
          enterKeyHint="done"
          autoComplete="off"
          spellCheck={false}
          disabled={bDisabled}
          className={`absolute inset-0 w-full cursor-text opacity-0 ${bPad ? "pointer-events-none" : ""}`}
          value={sValue}
          onChange={(e) => change(e.target.value)}
        />
      </div>
      <div className={`relative flex w-full flex-col items-center ${bPad ? "min-h-6" : "min-h-9"}`}>
        <div className={`flex flex-col items-center gap-2 ${bTyped ? "invisible" : ""}`}>
          {last === null && !bDisabled && <p className="text-[15px] text-muted">1234 = 12.34</p>}
          {below}
        </div>
        {bTyped && (
          <div className="absolute inset-x-0 top-0 flex items-center justify-center gap-4 text-[15px] text-muted">
            {bInvalid ? (
              <p role="alert" className="text-center text-sm text-holding">
                Not a valid time. Use 1234, 12.34, 1:23.45, 12.34+ or DNF.
              </p>
            ) : view.sDnfTime ? (
              <p className="font-mono">({view.sDnfTime})</p>
            ) : (
              last && (
                <p>
                  Last <span className="font-mono font-bold text-fg">{last.sText}</span>
                </p>
              )
            )}
            {!bPad && (
              <button type="submit" className="h-9 shrink-0 rounded-lg bg-accent px-3 font-semibold text-white">
                Save time
              </button>
            )}
          </div>
        )}
      </div>
      {bPad &&
        elPad &&
        createPortal(
          <div className="typing-pad hide-when-active" data-testid="typing-pad">
            {["1", "2", "3"].map(digit)}
            <button type="button" aria-label="Delete digit" className={S_KEY} disabled={!bTyped} onClick={() => change(sValueRef.current.slice(0, -1))}>
              <DeleteKeyIcon />
            </button>
            {["4", "5", "6"].map(digit)}
            <button
              type="button"
              aria-label="+2"
              aria-pressed={shownPenalty === "plus2"}
              className={`${S_KEY} font-mono text-xl text-warn-12 aria-pressed:ring-2 aria-pressed:ring-current aria-pressed:ring-inset`}
              disabled={!bTyped && !last}
              onClick={() => penaltyKey("plus2")}
            >
              +2
            </button>
            {["7", "8", "9"].map(digit)}
            <button
              type="button"
              aria-pressed={shownPenalty === "dnf"}
              className={`${S_KEY} text-lg text-holding aria-pressed:ring-2 aria-pressed:ring-current aria-pressed:ring-inset`}
              // A DNF without a time has nothing to go back to.
              disabled={!bTyped && (last ? !last.bHasTime : bDisabled)}
              onClick={() => penaltyKey("dnf")}
            >
              DNF
            </button>
            {[".", "0"].map(digit)}
            <button type="button" aria-label="Save time" className={`${S_KEY} col-span-2 text-lg ${bTyped ? "bg-accent! text-white" : ""}`} disabled={!bTyped} onClick={save}>
              Save
            </button>
          </div>,
          elPad,
        )}
    </form>
  );
}
