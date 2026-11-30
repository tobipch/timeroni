"use client";
import { useState } from "react";
import { parseManualTime } from "@/lib/timer/manualEntry";
import { formatMs } from "@/lib/timer/time";

interface Props {
  nTargetMs: number | undefined;
  onSave: (nMs: number | undefined) => void;
  sClassName: string;
  sPlaceholder: string;
  onInvalidChange?: (bInvalid: boolean) => void;
}

/** Target ao5 field (manual-entry syntax); saves on Enter or blur, empty clears the target. */
export function TargetInput({ nTargetMs, onSave, sClassName, sPlaceholder, onInvalidChange }: Props) {
  const [sDraft, setDraft] = useState(nTargetMs === undefined ? "" : formatMs(nTargetMs));
  const [bInvalid, setInvalidState] = useState(false);
  const setInvalid = (b: boolean) => {
    setInvalidState(b);
    onInvalidChange?.(b);
  };
  const commit = () => {
    if (sDraft.trim() === "") {
      setInvalid(false);
      if (nTargetMs !== undefined) onSave(undefined);
      return;
    }
    const parsed = parseManualTime(sDraft);
    if (!parsed || parsed.penalty !== "none") {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (parsed.nTimeMs !== nTargetMs) onSave(parsed.nTimeMs);
  };
  return (
    <input
      aria-label="Target ao5"
      inputMode="decimal"
      autoComplete="off"
      placeholder={sPlaceholder}
      className={`${sClassName} aria-invalid:outline aria-invalid:outline-holding`}
      aria-invalid={bInvalid}
      value={sDraft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}
