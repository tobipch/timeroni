"use client";
import { ScrambleText } from "@/components/ScrambleText";
import { useEffect, useState, useSyncExternalStore } from "react";
import { CubeIcon, SpinnerIcon } from "@/components/Icons";
import { PuzzleSelect, ToolHeader } from "@/components/tools/ToolHeader";
import { useWakeLock } from "@/components/useWakeLock";
import { generateScramble } from "@/lib/scramble/cubing";
import { ScrambleQueue } from "@/lib/scramble/scrambleQueue";
import { toolStash } from "@/lib/scramble/scrambleStash";

/** CubeTime's "Scramble Only" tool: one scramble at a time, no timer; a tap gives the next one. */
export function ScrambleOnlyTool({ onClose }: { onClose: () => void }) {
  useWakeLock();
  const [sEvent, setEvent] = useState("333");
  // Prepared like on the timer: the next one is searched while this one is used.
  const [queue] = useState(() => new ScrambleQueue(generateScramble, "333", undefined, toolStash));
  const slot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);
  useEffect(() => queue.setEvent(sEvent), [queue, sEvent]);

  const next = () => {
    if (slot.status === "error") queue.retry();
    else if (slot.status === "ready") queue.advance();
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" data-testid="scramble-only">
      <ToolHeader sName="Scramble Only" icon={<CubeIcon />} onClose={onClose}>
        <PuzzleSelect sValue={sEvent} onChange={setEvent} />
      </ToolHeader>
      <button type="button" aria-label="Next scramble" className="flex min-h-0 flex-1 items-center-safe justify-center overflow-y-auto px-4 pb-[env(safe-area-inset-bottom)]" onClick={next}>
        {slot.status === "ready" && (
          <p className="text-center font-mono text-[24px] font-medium break-words" data-testid="scramble-only-text">
            <ScrambleText sScramble={slot.scramble} />
          </p>
        )}
        {slot.status === "loading" && (
          <span role="status" aria-label="Generating scramble" className="text-accent-text">
            <SpinnerIcon />
          </span>
        )}
        {slot.status === "error" && (
          <span role="alert" className="text-holding">
            Scramble failed: {slot.message}. Tap to try again.
          </span>
        )}
      </button>
    </div>
  );
}
