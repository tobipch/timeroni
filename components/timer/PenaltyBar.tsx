"use client";
import { useState } from "react";
import { CircleCheckIcon, CirclePlayIcon, CirclePlusIcon, CircleXIcon } from "@/components/Icons";
import { parseManualTime, type ManualTime } from "@/lib/timer/manualEntry";
import type { Penalty } from "@/lib/timer/time";

interface Props {
  /** Penalty of the shown solve; null hides the penalty buttons (no solve yet). */
  penalty: Penalty | null;
  /** "+" (add a time by typing); hidden in multiphase and in typing mode, as in CubeTime. */
  bShowAdd: boolean;
  onPenalty: (penalty: Penalty) => void;
  onAddTime: (time: ManualTime) => void;
  /** Resume the shown solve (user request); undefined hides the button. */
  onResume?: () => void;
}

const S_BUTTON = "flex h-[35px] min-w-[35px] items-center justify-center px-1.5";

/**
 * CubeTime's penalty bar (swipe down to show): "+2", DNF, OK, resume (not in CubeTime), divider, "+" (add a time).
 * The current penalty is not highlighted (as in CubeTime); the time shows it.
 */
export function PenaltyBar({ penalty, bShowAdd, onPenalty, onAddTime, onResume }: Props) {
  const [bAdding, setAdding] = useState(false);
  const [sDraft, setDraft] = useState("");
  const [bInvalid, setInvalid] = useState(false);

  const submit = () => {
    const parsed = parseManualTime(sDraft);
    if (!parsed) {
      setInvalid(true);
      return;
    }
    setAdding(false);
    setDraft("");
    setInvalid(false);
    onAddTime(parsed);
  };

  return (
    <div className="timer-actions hide-when-active rise-in flex flex-col items-center gap-1">
      <div className="flex h-[35px] items-center rounded-md bg-surface-2 px-1" data-testid="post-solve">
        {penalty !== null && (
          <>
            <button
              type="button"
              aria-label="+2"
              aria-pressed={penalty === "plus2"}
              className={`${S_BUTTON} font-mono text-[17px] font-bold text-warn-12`}
              onClick={() => onPenalty("plus2")}
            >
              +2
            </button>
            <button type="button" aria-label="DNF" aria-pressed={penalty === "dnf"} className={`${S_BUTTON} text-holding`} onClick={() => onPenalty("dnf")}>
              <CircleXIcon />
            </button>
            <button type="button" aria-label="OK" aria-pressed={penalty === "none"} className={`${S_BUTTON} text-ready`} onClick={() => onPenalty("none")}>
              <CircleCheckIcon />
            </button>
            {onResume && (
              <button type="button" aria-label="Resume solve" className={`${S_BUTTON} text-accent-text`} onClick={onResume}>
                <CirclePlayIcon />
              </button>
            )}
          </>
        )}
        {penalty !== null && bShowAdd && <span aria-hidden="true" className="mx-1 h-5 w-px bg-muted/40" />}
        {bShowAdd &&
          (bAdding ? (
            <form
              className="flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <input
                aria-label="Add time"
                inputMode="decimal"
                autoComplete="off"
                // Opened by an explicit tap on "+": focusing the field is what the user asked for.
                autoFocus
                placeholder="0.00"
                className="w-24 bg-transparent px-1 text-center font-mono select-text aria-invalid:text-holding"
                aria-invalid={bInvalid}
                value={sDraft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setInvalid(false);
                }}
              />
              <button type="submit" disabled={sDraft.trim() === ""} className="px-2 font-semibold text-accent-text disabled:opacity-40">
                Done
              </button>
            </form>
          ) : (
            <button type="button" aria-label="Add time" className={`${S_BUTTON} text-accent-text`} onClick={() => setAdding(true)}>
              <CirclePlusIcon />
            </button>
          ))}
      </div>
      {bInvalid && (
        <p role="alert" className="text-sm text-holding">
          Not a valid time. Use 1234, 12.34, 1:23.45, 12.34+ or DNF.
        </p>
      )}
    </div>
  );
}
