"use client";
import { useEffect, useRef, type RefObject } from "react";
import { useWakeLock } from "@/components/useWakeLock";
import { playInspectionAlert, unlockAudio } from "@/lib/platform/audio";
import { preventGhostClicks } from "@/lib/platform/ghostClicks";
import { triggerHaptic } from "@/lib/platform/haptics";
import { getSettings } from "@/lib/settings/settings";
import { classifySwipe, isSwipeStarted, type SwipeDirection } from "@/lib/timer/gesture";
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
  /**
   * Swipes at rest as on the timer tab (Alg Trainer: left deletes the last attempt). A press that moves
   * further than half the "Gesture Activation Distance" is a swipe and never starts the timer.
   */
  onSwipe?: (direction: SwipeDirection) => void;
  /** Backspace / Delete at rest (the timer tab's keyboard delete). Needs bKeyboard. */
  onDeleteKey?: () => void;
}

const canStartAlways = () => true;

/**
 * The main timer's state machine on its own touch surface, for the tools (Timer Only, the versus halves,
 * Alg Trainer, the rooms tools). The phase goes to data-phase / data-warn on the root, so the timer CSS
 * (hold colours, sizes, hidden chrome) applies per timer. Pointers are tracked by id, so each versus half
 * only reacts to its own fingers. Returns dispatch (Cancel button).
 */
export function useToolTimer(elRoot: RefObject<HTMLDivElement | null>, elSurface: RefObject<HTMLDivElement | null>, elTime: RefObject<HTMLDivElement | null>, options: Options) {
  // The screen must not lock in the middle of a solve (or while waiting for the others in a room).
  useWakeLock();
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
      if (elTimeNode.textContent === sText) return;
      // As on the timer tab: a long time shrinks to its room (CSS --time-chars).
      if (elTimeNode.textContent?.length !== sText.length) elTimeNode.style.setProperty("--time-chars", String(sText.length));
      elTimeNode.textContent = sText;
    };
    // The first text is already there and may never change its length ("0.000" while running, too).
    elTimeNode.style.setProperty("--time-chars", String(elTimeNode.textContent?.length ?? 1));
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
    // One finger pressed at rest may turn into a swipe (only when the tool listens for swipes).
    let swipe: { sId: string; nX0: number; nY0: number; bActive: boolean } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      const sId = `p:${e.pointerId}`;
      const phase = stateRef.current.phase;
      const bAtRest = phase === "idle" || phase === "result";
      swipe = optionsRef.current.onSwipe && bAtRest && stateRef.current.pointers.length === 0 ? { sId, nX0: e.clientX, nY0: e.clientY, bActive: false } : null;
      if (bBlocked()) return;
      unlockAudio();
      dispatch({ type: "press", t: e.timeStamp, id: sId });
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!swipe || swipe.bActive || swipe.sId !== `p:${e.pointerId}`) return;
      if (!isSwipeStarted(e.clientX - swipe.nX0, e.clientY - swipe.nY0, getSettings().nGestureDistance)) return;
      // The finger moves: a gesture, not a hold.
      swipe.bActive = true;
      dispatch({ type: "cancel", id: swipe.sId });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!optionsRef.current.bKeyboard) return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, button, summary") !== null) return;
      if (e.code === "Escape") {
        dispatch({ type: "reset" });
        return;
      }
      const phase = stateRef.current.phase;
      if ((e.code === "Backspace" || e.code === "Delete") && (phase === "idle" || phase === "result") && optionsRef.current.onDeleteKey) {
        e.preventDefault();
        optionsRef.current.onDeleteKey();
        return;
      }
      if (e.code !== "Space" && phase !== "running") return;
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
    const onPointerUp = (e: PointerEvent) => {
      const sId = `p:${e.pointerId}`;
      if (swipe?.sId === sId) {
        const finished = swipe;
        swipe = null;
        if (finished.bActive) {
          const direction = classifySwipe(e.clientX - finished.nX0, e.clientY - finished.nY0, getSettings().nGestureDistance);
          if (direction) optionsRef.current.onSwipe?.(direction);
          return;
        }
      }
      dispatch({ type: "release", t: e.timeStamp, id: sId });
      // iOS allows sound from the end of a touch, not from its start.
      if (inspectionStartOf(stateRef.current) !== null) unlockAudio();
    };
    const onPointerCancel = (e: PointerEvent) => {
      if (swipe?.sId === `p:${e.pointerId}`) swipe = null;
      dispatch({ type: "cancel", id: `p:${e.pointerId}` });
    };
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
    const offGhostClicks = preventGhostClicks(elSurfaceNode);
    window.addEventListener("pointermove", onPointerMove);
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
      offGhostClicks();
      window.removeEventListener("pointermove", onPointerMove);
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
