"use client";
import { useEffect, useState } from "react";
import { CloseIcon } from "@/components/Icons";

/** A sample 3x3 scramble for the preview (any scramble would do). */
const S_SAMPLE = "R2 U' B2 L2 D F2 U2 R2 B2 D' L' B U2 R' F D' B' L U R'";

/**
 * CubeTime's font preview: the sample scramble in the current font settings; a tap opens the timer
 * screen preview ("0.000" and the scramble at their real sizes) with -/+ for the scramble size.
 */
export function FontPreview({ nScrambleSize, onScrambleSize }: { nScrambleSize: number; onScrambleSize: (n: number) => void }) {
  const [bFull, setFull] = useState(false);

  useEffect(() => {
    if (!bFull) return;
    const elRoot = document.documentElement;
    elRoot.dataset.tool = "";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFull(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      delete elRoot.dataset.tool;
      window.removeEventListener("keydown", onKey);
    };
  }, [bFull]);

  return (
    <div className="py-2">
      <p className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">Preview</p>
      <button type="button" className="w-full rounded-xl bg-bg p-4 text-left" onClick={() => setFull(true)} data-testid="font-preview">
        <span className="block text-center font-mono leading-snug" style={{ fontSize: nScrambleSize }}>
          {S_SAMPLE}
        </span>
        <span className="mt-2 block text-right text-xs text-muted">Tap for Fullscreen Preview</span>
      </button>
      {bFull && (
        <div role="dialog" aria-modal="true" aria-label="Fullscreen Preview" className="timer-root fixed inset-0 z-50 flex flex-col bg-bg" data-phase="idle">
          <div className="flex items-center justify-end gap-2 px-4 pt-[calc(env(safe-area-inset-top)+12px)]">
            <button type="button" aria-label="Smaller scramble" disabled={nScrambleSize <= 15} className="h-[35px] w-[35px] rounded-full bg-surface-2 text-lg font-semibold disabled:opacity-40" onClick={() => onScrambleSize(nScrambleSize - 1)}>
              -
            </button>
            <button type="button" aria-label="Larger scramble" disabled={nScrambleSize >= 36} className="h-[35px] w-[35px] rounded-full bg-surface-2 text-lg font-semibold disabled:opacity-40" onClick={() => onScrambleSize(nScrambleSize + 1)}>
              +
            </button>
            <button type="button" aria-label="Close" className="flex h-[35px] w-[35px] items-center justify-center rounded-full bg-surface-2 text-muted" onClick={() => setFull(false)}>
              <CloseIcon />
            </button>
          </div>
          <p className="mt-6 px-4 text-center font-mono leading-snug" style={{ fontSize: nScrambleSize }}>
            {S_SAMPLE}
          </p>
          <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
            <span className="time-display leading-none text-muted">0.000</span>
          </div>
        </div>
      )}
    </div>
  );
}
