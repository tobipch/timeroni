"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { TimerIcon } from "@/components/Icons";
import { ToolHeader } from "@/components/tools/ToolHeader";
import { playInspectionAlert, unlockAudio } from "@/lib/platform/audio";
import { triggerHaptic } from "@/lib/platform/haptics";
import { releaseWakeLock, requestWakeLock } from "@/lib/platform/wakeLock";
import { getServerSettings, getSettings, subscribeSettings } from "@/lib/settings/settings";
import { crossedWarning, formatInspection, inspectionStage } from "@/lib/timer/inspection";
import { initialTimerState, inspectionStartOf, transition, type TimerConfig, type TimerEvent, type TimerState } from "@/lib/timer/machine";
import { formatMs, formatResult, formatRunning } from "@/lib/timer/time";

function timerConfig(): TimerConfig {
  const settings = getSettings();
  return { nHoldMs: settings.nHoldMs, bInspection: settings.bInspection, nPhases: 1 };
}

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
  const dispatchRef = useRef<(event: TimerEvent) => void>(() => undefined);

  useEffect(() => {
    const elRootNode = elRoot.current;
    const elSurfaceNode = elSurface.current;
    const elTimeNode = elTime.current;
    if (!elRootNode || !elSurfaceNode || !elTimeNode) return;
    const elHtml = document.documentElement;
    let state: TimerState = initialTimerState;
    let nHoldTimeout: number | null = null;
    let nRaf: number | null = null;
    let nPrevInspection = 0;
    const current = () => state;

    const setText = (sText: string) => {
      if (elTimeNode.textContent !== sText) elTimeNode.textContent = sText;
    };
    const setWarn = (stage: string | null) => {
      if (stage) elRootNode.dataset.warn = stage;
      else delete elRootNode.dataset.warn;
    };
    const clearHold = () => {
      if (nHoldTimeout !== null) window.clearTimeout(nHoldTimeout);
      nHoldTimeout = null;
    };

    const frame = () => {
      nRaf = null;
      const nNow = performance.now();
      if (state.phase === "running") {
        setText(formatRunning(nNow - state.nStart, getSettings().nTimerUpdate));
      } else {
        const nStart = inspectionStartOf(state);
        if (nStart === null) return;
        const nElapsed = nNow - nStart;
        const nWarning = crossedWarning(nPrevInspection, nElapsed);
        nPrevInspection = nElapsed;
        if (nWarning !== null) {
          playInspectionAlert(nWarning, getSettings().inspectionAlert);
          triggerHaptic("warning");
        }
        setWarn(inspectionStage(nElapsed));
        setText(formatInspection(nElapsed, getSettings().bInspectionCountdown));
        dispatch({ type: "tick", t: nNow });
        // dispatch() may have replaced the state (TypeScript keeps the narrowed type of the old one).
        const after: TimerState = current();
        if (inspectionStartOf(after) === null && after.phase !== "running") return;
      }
      nRaf = requestAnimationFrame(frame);
    };
    const ensureFrames = () => {
      if (nRaf === null) nRaf = requestAnimationFrame(frame);
    };

    const onPhaseChange = (prev: TimerState, next: TimerState) => {
      elRootNode.dataset.phase = next.phase;
      if (A_ACTIVE.includes(next.phase)) elHtml.dataset.solving = "";
      else delete elHtml.dataset.solving;
      if (prev.phase === "holding") clearHold();
      const nDp = getSettings().nTimesDp;
      switch (next.phase) {
        case "holding":
          if (inspectionStartOf(next) === null) setText(formatMs(0, nDp));
          nHoldTimeout = window.setTimeout(() => {
            nHoldTimeout = null;
            dispatch({ type: "tick", t: performance.now() });
          }, timerConfig().nHoldMs);
          break;
        case "ready":
          if (inspectionStartOf(next) === null) setText(formatMs(0, nDp));
          triggerHaptic("ready");
          break;
        case "running":
          setWarn(null);
          setText(formatRunning(0, getSettings().nTimerUpdate));
          triggerHaptic("start");
          ensureFrames();
          break;
        case "inspecting":
          if (prev.phase === "idle" || prev.phase === "result") {
            nPrevInspection = 0;
            setWarn(null);
          }
          ensureFrames();
          break;
        case "idle":
          setWarn(null);
          setText(formatMs(0, nDp));
          break;
        case "stopped":
        case "result":
          if (prev.phase !== "stopped" && prev.phase !== "result") {
            setWarn(null);
            setText(formatResult(next.result.nTimeMs, next.result.penalty, nDp));
            triggerHaptic("stop");
          }
          break;
      }
    };

    function dispatch(event: TimerEvent) {
      const next = transition(state, event, timerConfig());
      if (next === state) return;
      const prev = state;
      state = next;
      if (next.phase !== prev.phase) onPhaseChange(prev, next);
    }
    dispatchRef.current = dispatch;

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      unlockAudio();
      dispatch({ type: "press", t: e.timeStamp, id: `p:${e.pointerId}` });
    };
    const onPointerUp = (e: PointerEvent) => dispatch({ type: "release", t: e.timeStamp, id: `p:${e.pointerId}` });
    const onPointerCancel = (e: PointerEvent) => dispatch({ type: "cancel", id: `p:${e.pointerId}` });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Escape") {
        dispatch({ type: "reset" });
        return;
      }
      if (e.code !== "Space" && state.phase !== "running") return;
      if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLSelectElement) return;
      e.preventDefault();
      if (e.repeat) return;
      unlockAudio();
      dispatch({ type: "press", t: e.timeStamp, id: `k:${e.code}` });
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (!state.pointers.includes(`k:${e.code}`)) return;
      e.preventDefault();
      dispatch({ type: "release", t: e.timeStamp, id: `k:${e.code}` });
    };
    const onBlur = () => dispatch({ type: "blur" });
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        dispatch({ type: "blur" });
        return;
      }
      void requestWakeLock();
      dispatch({ type: "tick", t: performance.now() });
      if (state.phase === "running" || inspectionStartOf(state) !== null) ensureFrames();
    };
    const onContextMenu = (e: Event) => e.preventDefault();

    elSurfaceNode.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    elRootNode.addEventListener("contextmenu", onContextMenu);
    setText(formatMs(0, getSettings().nTimesDp));
    void requestWakeLock();

    return () => {
      clearHold();
      if (nRaf !== null) cancelAnimationFrame(nRaf);
      delete elHtml.dataset.solving;
      elSurfaceNode.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
      elRootNode.removeEventListener("contextmenu", onContextMenu);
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
            onClick={() => dispatchRef.current({ type: "reset" })}
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
