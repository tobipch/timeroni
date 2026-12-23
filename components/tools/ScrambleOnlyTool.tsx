"use client";
import { ScrambleText } from "@/components/ScrambleText";
import { useCallback, useEffect, useRef, useState } from "react";
import { CubeIcon, SpinnerIcon } from "@/components/Icons";
import { PuzzleSelect, ToolHeader } from "@/components/tools/ToolHeader";
import { useWakeLock } from "@/components/useWakeLock";
import { generateScramble } from "@/lib/scramble/cubing";

type Slot = { status: "loading" } | { status: "ready"; sScramble: string } | { status: "error"; sMessage: string };

/** CubeTime's "Scramble Only" tool: one scramble at a time, no timer; a tap gives the next one. */
export function ScrambleOnlyTool({ onClose }: { onClose: () => void }) {
  useWakeLock();
  const [sEvent, setEvent] = useState("333");
  const [slot, setSlot] = useState<Slot>({ status: "loading" });
  const nTokenRef = useRef(0);

  // State is only set from the promise callbacks (never synchronously inside the effect).
  const rescramble = useCallback((sEventId: string) => {
    const nToken = ++nTokenRef.current;
    generateScramble(sEventId).then(
      (sScramble) => {
        if (nToken === nTokenRef.current) setSlot({ status: "ready", sScramble });
      },
      (error: unknown) => {
        if (nToken === nTokenRef.current) setSlot({ status: "error", sMessage: error instanceof Error ? error.message : String(error) });
      },
    );
  }, []);

  useEffect(() => {
    rescramble(sEvent);
    const tokenRef = nTokenRef;
    return () => {
      // Results that arrive after closing (or after a puzzle change) are dropped.
      tokenRef.current++;
    };
  }, [rescramble, sEvent]);

  const next = () => {
    setSlot({ status: "loading" });
    rescramble(sEvent);
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bg" data-testid="scramble-only">
      <ToolHeader sName="Scramble Only" icon={<CubeIcon />} onClose={onClose}>
        <PuzzleSelect
          sValue={sEvent}
          onChange={(s) => {
            setSlot({ status: "loading" });
            setEvent(s);
          }}
        />
      </ToolHeader>
      <button type="button" aria-label="Next scramble" className="flex min-h-0 flex-1 items-center-safe justify-center overflow-y-auto px-4 pb-[env(safe-area-inset-bottom)]" onClick={next}>
        {slot.status === "ready" && (
          <p className="text-center font-mono text-[24px] font-medium break-words" data-testid="scramble-only-text">
            <ScrambleText sScramble={slot.sScramble} />
          </p>
        )}
        {slot.status === "loading" && (
          <span role="status" aria-label="Generating scramble" className="text-accent-text">
            <SpinnerIcon />
          </span>
        )}
        {slot.status === "error" && (
          <span role="alert" className="text-holding">
            Scramble failed: {slot.sMessage}. Tap to try again.
          </span>
        )}
      </button>
    </div>
  );
}
