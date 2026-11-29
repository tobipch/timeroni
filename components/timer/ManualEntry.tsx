"use client";
import { useState } from "react";
import { parseManualTime, type ManualTime } from "@/lib/timer/manualEntry";

interface Props {
  onSubmit: (time: ManualTime) => void;
}

/** Typed times: "1234" = 12.34, "1:23.45", "12.34+", "DNF". */
export function ManualEntry({ onSubmit }: Props) {
  const [sValue, setValue] = useState("");
  const [bInvalid, setInvalid] = useState(false);
  return (
    <form
      className="flex flex-col items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = parseManualTime(sValue);
        if (!parsed) {
          setInvalid(true);
          return;
        }
        onSubmit(parsed);
        setValue("");
        setInvalid(false);
      }}
    >
      <input
        aria-label="Enter time"
        inputMode="decimal"
        autoComplete="off"
        placeholder="e.g. 1234 = 12.34"
        className="w-56 rounded-lg bg-surface-2 px-4 py-3 text-center font-mono text-xl select-text aria-invalid:outline aria-invalid:outline-holding"
        aria-invalid={bInvalid}
        value={sValue}
        onChange={(e) => {
          setValue(e.target.value);
          setInvalid(false);
        }}
      />
      {bInvalid && (
        <p role="alert" className="text-sm text-holding">
          Not a valid time. Use 1234, 12.34, 1:23.45, 12.34+ or DNF.
        </p>
      )}
      <button type="submit" className="rounded-lg bg-accent px-4 py-2 font-semibold text-bg">
        Save time
      </button>
    </form>
  );
}
