"use client";
import { useState } from "react";
import type { ScrambleSlot } from "@/lib/scramble/scrambleQueue";

interface Props {
  slot: ScrambleSlot;
  nFontSize: number;
  onRetry: () => void;
}

export function ScrambleBar({ slot, nFontSize, onRetry }: Props) {
  const [bFullscreen, setFullscreen] = useState(false);

  if (slot.status === "error") {
    return (
      <div role="alert" className="flex items-center justify-center gap-3 px-4 text-center text-sm text-warn-12">
        <span>Could not generate a scramble ({slot.message}).</span>
        <button type="button" className="rounded-md bg-surface-2 px-3 py-1 text-fg" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  const sText = slot.status === "ready" ? slot.scramble : "Generating scramble...";
  return (
    <>
      <button
        type="button"
        data-testid="scramble"
        aria-label="Show scramble fullscreen"
        className="mx-auto block max-h-[30vh] w-full max-w-3xl overflow-hidden px-4 text-center font-mono leading-snug break-words"
        style={{ fontSize: `${nFontSize}px` }}
        onClick={() => setFullscreen(true)}
      >
        <span className={slot.status === "loading" ? "text-muted" : undefined}>{sText}</span>
      </button>
      {bFullscreen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Scramble"
          className="fixed inset-0 z-50 flex items-center justify-center bg-bg p-6"
          onClick={() => setFullscreen(false)}
        >
          <p className="text-center font-mono leading-relaxed break-words" style={{ fontSize: `${nFontSize * 1.8}px` }}>
            {sText}
          </p>
          <button
            type="button"
            className="absolute top-[calc(env(safe-area-inset-top)+12px)] right-4 rounded-md bg-surface-2 px-3 py-1"
            onClick={() => setFullscreen(false)}
          >
            Close
          </button>
        </div>
      )}
    </>
  );
}
