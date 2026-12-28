"use client";
import { useRef, useState } from "react";
import { parseManualTime, type ManualTime } from "@/lib/timer/manualEntry";

interface Props {
  onSubmit: (time: ManualTime) => void;
}

/** After the keyboard closes, wait this long: an app switch also closes it, and then the page is hidden. */
const N_BLUR_SAVE_MS = 150;

/**
 * Typed times: "1234" = 12.34, "1:23.45", "12.34+", "DNF". Enter saves (the field keeps the focus for the
 * next time). The iPhone's number pad has no Enter key, so on touch devices closing the keyboard ("Done")
 * saves a typed time too (user request 2026-12-20).
 */
export function ManualEntry({ onSubmit }: Props) {
  const [sValue, setValue] = useState("");
  const [bInvalid, setInvalid] = useState(false);
  const sValueRef = useRef("");

  function change(sNew: string) {
    sValueRef.current = sNew;
    setValue(sNew);
  }

  function save() {
    const sTyped = sValueRef.current;
    // Nothing typed: nothing to save (also the Save button right after "Done" saved it).
    if (sTyped.trim() === "") return;
    const parsed = parseManualTime(sTyped);
    if (!parsed) {
      setInvalid(true);
      return;
    }
    onSubmit(parsed);
    change("");
    setInvalid(false);
  }

  return (
    <form
      className="flex max-w-full flex-col items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {/* One row: below the field, the screen keyboard covered the button (user feedback 2026-12-28). */}
      <div className="flex max-w-full items-stretch gap-2">
        <input
          aria-label="Enter time"
          inputMode="decimal"
          enterKeyHint="done"
          autoComplete="off"
          placeholder="1234 = 12.34"
          className="w-56 min-w-0 rounded-lg bg-surface-2 px-4 py-3 text-center font-mono text-xl select-text aria-invalid:outline aria-invalid:outline-holding"
          aria-invalid={bInvalid}
          value={sValue}
          onChange={(e) => {
            change(e.target.value);
            setInvalid(false);
          }}
          onBlur={() => {
            // Desktop: clicking elsewhere keeps the typed text.
            if (!matchMedia("(pointer: coarse)").matches) return;
            const sTyped = sValueRef.current;
            window.setTimeout(() => {
              if (document.visibilityState === "visible" && sValueRef.current === sTyped) save();
            }, N_BLUR_SAVE_MS);
          }}
        />
        <button type="submit" className="shrink-0 rounded-lg bg-accent px-4 py-2 font-semibold text-white">
          Save time
        </button>
      </div>
      {bInvalid && (
        <p role="alert" className="text-sm text-holding">
          Not a valid time. Use 1234, 12.34, 1:23.45, 12.34+ or DNF.
        </p>
      )}
    </form>
  );
}
