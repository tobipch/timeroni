"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { TimerIcon } from "@/components/Icons";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { useToolTimer } from "@/components/tools/useToolTimer";
import { releaseWakeLock, requestWakeLock } from "@/lib/platform/wakeLock";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import { formatMs } from "@/lib/timer/time";

const A_ACTIVE: readonly string[] = ["inspecting", "holding", "ready", "running"];

/**
 * CubeTime's "Timer Only" tool: the timer with the global hold / inspection settings, no
 * scrambles, nothing recorded. Same engine as the timer tab; the header hides during an attempt.
 */
export function TimerOnlyTool({ onClose }: { onClose: () => void }) {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const elRoot = useRef<HTMLDivElement>(null);
  const elSurface = useRef<HTMLDivElement>(null);
  const elTime = useRef<HTMLDivElement>(null);
  const timer = useToolTimer(elRoot, elSurface, elTime, {
    bKeyboard: true,
    onPhase: (phase) => {
      if (A_ACTIVE.includes(phase)) document.documentElement.dataset.solving = "";
      else delete document.documentElement.dataset.solving;
    },
    sRestText: formatMs(0, settings.nTimesDp),
  });

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") void requestWakeLock();
    };
    document.addEventListener("visibilitychange", onVisibility);
    void requestWakeLock();
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      delete document.documentElement.dataset.solving;
      void releaseWakeLock();
    };
  }, []);

  return (
    <div ref={elRoot} className="timer-root fixed inset-0 z-40 overflow-hidden bg-bg" data-phase="idle" data-testid="timer-only">
      <div ref={elSurface} className="absolute inset-0" data-testid="timer-only-surface" />
      <ToolHeader sName="Timer Only" icon={<TimerIcon width="20" height="20" />} onClose={onClose} sClassName="hide-when-active pointer-events-none *:pointer-events-auto" />
      <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 flex-col items-center gap-3">
        <div ref={elTime} data-testid="time" className="time-display leading-none">
          0.000
        </div>
        {settings.bShowCancelInspection && (
          <button
            type="button"
            className="show-when-inspecting pointer-events-auto rounded-lg px-4 py-1 font-semibold text-muted"
            onClick={() => timer.dispatch({ type: "reset" })}
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
