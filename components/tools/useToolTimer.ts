"use client";
import { useEffect, useRef, type RefObject } from "react";
import { playInspectionAlert, unlockAudio } from "@/lib/platform/audio";
import { triggerHaptic } from "@/lib/platform/haptics";
import { getSettings } from "@/lib/settings/settings";
import { crossedWarning, formatInspection, inspectionStage } from "@/lib/timer/inspection";
import { initialTimerState, inspectionStartOf, transition, type SolveResult, type TimerConfig, type TimerEvent, type TimerState } from "@/lib/timer/machine";
import { formatMs, formatResult, formatRunning } from "@/lib/timer/time";

const timerConfig = (bNoInspection = false): TimerConfig => {
  const settings = getSettings();
  return { nHoldMs: settings.nHoldMs, bInspection: settings.bInspection && !bNoInspection, nPhases: 1 };
};

interface Options {
  /** May this timer start an attempt now (round open, own result missing, scramble there)? Default: always. */
  canStart?: () => boolean;
  onResult?: (result: SolveResult) => void;
  /** The phase changed (a game hides its chrome while either half is active). */
  onPhase?: (phase: TimerState["phase"]) => void;
  /** What the display shows at rest: the last result (after a reload or a penalty change). */
  sRestText: string;
  /** Never inspect, whatever the setting (Alg Trainer: the case is set up, timing starts at once). */
  bNoInspection?: boolean;
  /**
   * Keyboard as on the timer tab: Space starts, any key stops a running solve, Escape cancels. Off for the
   * versus halves (two timers on one screen).
   */
  bKeyboard?: boolean;
}

const canStartAlways = () => true;

/**
 * The main timer's state machine on its own touch surface, for the tools (Timer Only, the versus halves,
 * Alg Trainer, the rooms tools). The phase goes to data-phase / data-warn on the root, so the timer CSS
 * (hold colours, sizes, hidden chrome) applies per timer. Pointers are tracked by id, so each versus half
 * only reacts to its own fingers. Returns dispatch (Cancel button).
 */
export function useToolTimer(elRoot: RefObject<HTMLDivElement | null>, elSurface: RefObject<HTMLDivElement | null>, elTime: RefObject<HTMLDivElement | null>, options: Options) {
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });
  const dispatchRef = useRef<(event: TimerEvent) => void>(() => undefined);
  const stateRef = useRef<TimerState>(initialTimerState);
  const showRestRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    const elRootNode = elRoot.current;
    const elSurfaceNode = elSurface.current;
    const elTimeNode = elTime.current;
    if (!elRootNode || !elSurfaceNode || !elTimeNode) return;
    let nHoldTimeout: number | null = null;
    let nRaf: number | null = null;
    let nPrevInspection = 0;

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
      const state = stateRef.current;
      const nNow = performance.now();
      if (state.phase === "running") setText(formatRunning(nNow - state.nStart, getSettings().nTimerUpdate));
      else {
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
        const after = stateRef.current;
        if (inspectionStartOf(after) === null && after.phase !== "running") return;
      }
      nRaf = requestAnimationFrame(frame);
    };
    const ensureFrames = () => {
      if (nRaf === null) nRaf = requestAnimationFrame(frame);
    };
    const onPhaseChange = (prev: TimerState, next: TimerState) => {
      elRootNode.dataset.phase = next.phase;
      if (prev.phase === "holding") clearHold();
      const nDp = getSettings().nTimesDp;
      switch (next.phase) {
        case "holding":
          if (inspectionStartOf(next) === null) setText(formatMs(0, nDp));
          nHoldTimeout = window.setTimeout(() => {
            nHoldTimeout = null;
            dispatch({ type: "tick", t: performance.now() });
          }, timerConfig(optionsRef.current.bNoInspection).nHoldMs);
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
          setText(optionsRef.current.sRestText);
          break;
        case "stopped":
        case "result":
          if (prev.phase !== "stopped" && prev.phase !== "result") {
            setWarn(null);
            setText(formatResult(next.result.nTimeMs, next.result.penalty, nDp));
            triggerHaptic("stop");
            optionsRef.current.onResult?.(next.result);
          }
          break;
      }
      optionsRef.current.onPhase?.(next.phase);
    };
    function dispatch(event: TimerEvent) {
      const prev = stateRef.current;
      const next = transition(prev, event, timerConfig(optionsRef.current.bNoInspection));
      if (next === prev) return;
      stateRef.current = next;
      if (next.phase !== prev.phase) onPhaseChange(prev, next);
    }
    dispatchRef.current = dispatch;
    showRestRef.current = () => {
      const phase = stateRef.current.phase;
      if (phase === "idle" || phase === "result") setText(optionsRef.current.sRestText);
    };
    showRestRef.current();

    // At rest a press only counts when this timer may start; during an attempt it always counts (stop).
    const bBlocked = () => {
      const phase = stateRef.current.phase;
      return (phase === "idle" || phase === "result") && !(optionsRef.current.canStart ?? canStartAlways)();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      if (bBlocked()) return;
      unlockAudio();
      dispatch({ type: "press", t: e.timeStamp, id: `p:${e.pointerId}` });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!optionsRef.current.bKeyboard) return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, button, summary") !== null) return;
      if (e.code === "Escape") {
        dispatch({ type: "reset" });
        return;
      }
      if (e.code !== "Space" && stateRef.current.phase !== "running") return;
      if (bBlocked()) return;
      e.preventDefault();
      if (e.repeat) return;
      unlockAudio();
      dispatch({ type: "press", t: e.timeStamp, id: `k:${e.code}` });
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (!stateRef.current.pointers.includes(`k:${e.code}`)) return;
      e.preventDefault();
      dispatch({ type: "release", t: e.timeStamp, id: `k:${e.code}` });
    };
    const onPointerUp = (e: PointerEvent) => dispatch({ type: "release", t: e.timeStamp, id: `p:${e.pointerId}` });
    const onPointerCancel = (e: PointerEvent) => dispatch({ type: "cancel", id: `p:${e.pointerId}` });
    const onBlur = () => dispatch({ type: "blur" });
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        // As on the timer tab: leaving the app drops an inspection instead of a background DNF.
        dispatch(inspectionStartOf(stateRef.current) !== null ? { type: "reset" } : { type: "blur" });
        return;
      }
      dispatch({ type: "tick", t: performance.now() });
      if (stateRef.current.phase === "running" || inspectionStartOf(stateRef.current) !== null) ensureFrames();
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
    return () => {
      clearHold();
      if (nRaf !== null) cancelAnimationFrame(nRaf);
      elSurfaceNode.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
      elRootNode.removeEventListener("contextmenu", onContextMenu);
    };
  }, [elRoot, elSurface, elTime]);

  // At rest the display follows the last result (a penalty change, a reload); applied by the main effect.
  const sRestText = options.sRestText;
  useEffect(() => {
    showRestRef.current();
  }, [sRestText]);

  return { dispatch: (event: TimerEvent) => dispatchRef.current(event) };
}
