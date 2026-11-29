"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { CommentDialog } from "@/components/timer/CommentDialog";
import { PostSolveActions } from "@/components/timer/PostSolveActions";
import { ScrambleBar } from "@/components/timer/ScrambleBar";
import { ScramblePreview } from "@/components/timer/ScramblePreview";
import { SettingsDialog } from "@/components/timer/SettingsDialog";
import { UndoToast } from "@/components/timer/UndoToast";
import { playInspectionAlert, unlockAudio } from "@/lib/platform/audio";
import { triggerHaptic } from "@/lib/platform/haptics";
import { releaseWakeLock, requestWakeLock } from "@/lib/platform/wakeLock";
import { generateScramble } from "@/lib/scramble/cubing";
import { A_EVENTS, getEvent, type EventId } from "@/lib/scramble/events";
import { ScrambleQueue } from "@/lib/scramble/scrambleQueue";
import { getServerSettings, getSettings, subscribeSettings, updateSettings, type Settings } from "@/lib/settings/settings";
import { SolveStore, type Solve } from "@/lib/solves/solveStore";
import { crossedWarning, formatInspection } from "@/lib/timer/inspection";
import {
  initialTimerState,
  inspectionStartOf,
  transition,
  type SolveResult,
  type TimerEvent,
  type TimerState,
} from "@/lib/timer/machine";
import { formatMs, formatResult, type Penalty } from "@/lib/timer/time";

const S_SOLVING = "Solving...";

/**
 * Pointer/key events carry event.timeStamp on the performance.now() time base.
 * Very old engines used epoch time; fall back to "now" for those.
 */
function eventTime(e: Event): number {
  const nNow = performance.now();
  return e.timeStamp > 0 && e.timeStamp <= nNow + 1000 ? e.timeStamp : nNow;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

function isModalOpen(): boolean {
  return document.querySelector("dialog[open], [aria-modal='true']") !== null;
}

function isAttemptOver(state: TimerState): state is Extract<TimerState, { phase: "stopped" | "result" }> {
  return state.phase === "stopped" || state.phase === "result";
}

export function TimerScreen() {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const [store] = useState(() => new SolveStore());
  const [queue] = useState(() => new ScrambleQueue(generateScramble, getServerSettings().eventId));
  const solves = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const scrambleSlot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);

  const [sLastSolveId, setLastSolveId] = useState<string | null>(null);
  const [bAccepted, setAccepted] = useState(false);
  const [sDeletedId, setDeletedId] = useState<string | null>(null);
  const [bCommentOpen, setCommentOpen] = useState(false);
  const [bSettingsOpen, setSettingsOpen] = useState(false);

  const elRoot = useRef<HTMLDivElement>(null);
  const elSurface = useRef<HTMLDivElement>(null);
  const elTime = useRef<HTMLDivElement>(null);
  const elLive = useRef<HTMLDivElement>(null);
  const textNodeRef = useRef<Text | null>(null);
  const machineRef = useRef<TimerState>(initialTimerState);
  const settingsRef = useRef<Settings>(settings);
  const lastSolveRef = useRef<Solve | null>(null);

  const lastSolve = solves.find((s) => s.id === sLastSolveId) ?? null;

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Text shown when no attempt is in progress.
  const idleText = useCallback((): string => {
    const solve = lastSolveRef.current;
    return solve ? formatResult(solve.timeMs, solve.penalty) : "0.00";
  }, []);

  const setTimeText = useCallback((sText: string) => {
    const node = textNodeRef.current;
    if (node && node.data !== sText) node.data = sText;
  }, []);

  // Keep the idle text in sync with penalty edits, deletes and undo.
  useEffect(() => {
    lastSolveRef.current = lastSolve;
    const phase = machineRef.current.phase;
    if (phase === "idle" || phase === "result") setTimeText(idleText());
  }, [lastSolve, idleText, setTimeText]);

  // Scramble queue lifecycle and event changes.
  useEffect(() => {
    queue.start();
  }, [queue]);
  useEffect(() => {
    queue.setEvent(settings.eventId);
  }, [queue, settings.eventId]);

  // The timer engine: native listeners, no React state during an attempt.
  useEffect(() => {
    const elRootNode = elRoot.current;
    const elSurfaceNode = elSurface.current;
    const elTimeNode = elTime.current;
    if (!elRootNode || !elSurfaceNode || !elTimeNode) return;

    const textNode = document.createTextNode(idleText());
    elTimeNode.replaceChildren(textNode);
    textNodeRef.current = textNode;

    let nHoldTimeout: number | null = null;
    let nRaf: number | null = null;
    let nPrevInspectionElapsed = 0;

    const clearHoldTimeout = () => {
      if (nHoldTimeout !== null) window.clearTimeout(nHoldTimeout);
      nHoldTimeout = null;
    };

    const frame = () => {
      nRaf = null;
      const state = machineRef.current;
      const nNow = performance.now();
      if (state.phase === "running") {
        setTimeText(settingsRef.current.bHideTimeWhileRunning ? S_SOLVING : formatMs(nNow - state.nStart));
      } else {
        const nInspectionStart = inspectionStartOf(state);
        if (nInspectionStart === null) return;
        const nElapsed = nNow - nInspectionStart;
        const nWarning = crossedWarning(nPrevInspectionElapsed, nElapsed);
        nPrevInspectionElapsed = nElapsed;
        if (nWarning !== null) {
          elRootNode.dataset.warn = String(nWarning / 1000);
          playInspectionAlert(nWarning, settingsRef.current.inspectionAlert);
          triggerHaptic("warning");
        }
        setTimeText(formatInspection(nElapsed, settingsRef.current.bInspectionCountdown));
        dispatch({ type: "tick", t: nNow });
        if (inspectionStartOf(machineRef.current) === null && machineRef.current.phase !== "running") return;
      }
      nRaf = requestAnimationFrame(frame);
    };

    const ensureFrameLoop = () => {
      if (nRaf === null) nRaf = requestAnimationFrame(frame);
    };

    const recordAttempt = (result: SolveResult) => {
      const slot = queue.getSnapshot();
      const solve = store.add({
        timeMs: result.nTimeMs,
        penalty: result.penalty,
        scramble: slot.status === "ready" ? slot.scramble : "",
        event: settingsRef.current.eventId,
      });
      lastSolveRef.current = solve;
      const sText = formatResult(solve.timeMs, solve.penalty);
      setTimeText(sText);
      if (elLive.current) elLive.current.textContent = `Time: ${sText}`;
      // Deferred work runs only after the stop: React update, next scramble.
      setLastSolveId(solve.id);
      setAccepted(false);
      queue.advance();
      queue.resume();
    };

    const onPhaseChange = (prev: TimerState, next: TimerState) => {
      elRootNode.dataset.phase = next.phase;
      if (prev.phase === "holding") clearHoldTimeout();

      switch (next.phase) {
        case "holding":
          if (inspectionStartOf(next) === null) setTimeText(formatMs(0));
          nHoldTimeout = window.setTimeout(() => {
            nHoldTimeout = null;
            dispatch({ type: "tick", t: performance.now() });
          }, settingsRef.current.nHoldMs);
          break;
        case "ready":
          if (inspectionStartOf(next) === null) setTimeText(formatMs(0));
          triggerHaptic("ready");
          break;
        case "running":
          queue.pause();
          delete elRootNode.dataset.warn;
          setTimeText(settingsRef.current.bHideTimeWhileRunning ? S_SOLVING : formatMs(0));
          triggerHaptic("start");
          ensureFrameLoop();
          break;
        case "inspecting":
          if (prev.phase === "idle" || prev.phase === "result") {
            nPrevInspectionElapsed = 0;
            delete elRootNode.dataset.warn;
          }
          ensureFrameLoop();
          break;
        case "idle":
          delete elRootNode.dataset.warn;
          setTimeText(idleText());
          break;
        case "stopped":
        case "result":
          break;
      }

      if (isAttemptOver(next) && !isAttemptOver(prev)) {
        delete elRootNode.dataset.warn;
        triggerHaptic("stop");
        recordAttempt(next.result);
      }
    };

    function dispatch(event: TimerEvent) {
      const prev = machineRef.current;
      const s = settingsRef.current;
      const next = transition(prev, event, { nHoldMs: s.nHoldMs, bInspection: s.bInspection });
      if (next === prev) return;
      machineRef.current = next;
      if (next.phase !== prev.phase) onPhaseChange(prev, next);
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      unlockAudio();
      dispatch({ type: "press", t: eventTime(e), id: `p:${e.pointerId}` });
    };
    const onPointerUp = (e: PointerEvent) => {
      dispatch({ type: "release", t: eventTime(e), id: `p:${e.pointerId}` });
    };
    const onPointerCancel = (e: PointerEvent) => {
      dispatch({ type: "cancel", id: `p:${e.pointerId}` });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || isModalOpen()) return;
      const state = machineRef.current;
      if (e.code === "Escape") {
        dispatch({ type: "reset" });
        return;
      }
      const bSpace = e.code === "Space";
      if (!bSpace && state.phase !== "running") return;
      e.preventDefault();
      if (e.repeat) return;
      unlockAudio();
      dispatch({ type: "press", t: eventTime(e), id: `k:${e.code}` });
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const sId = `k:${e.code}`;
      if (!machineRef.current.pointers.includes(sId)) return;
      e.preventDefault();
      dispatch({ type: "release", t: eventTime(e), id: sId });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        // Releases are not delivered while hidden; drop all pointers (aborts a hold).
        dispatch({ type: "blur" });
        return;
      }
      void requestWakeLock();
      dispatch({ type: "tick", t: performance.now() });
      if (machineRef.current.phase === "running" || inspectionStartOf(machineRef.current) !== null) ensureFrameLoop();
    };
    const onWindowBlur = () => dispatch({ type: "blur" });
    const onContextMenu = (e: Event) => e.preventDefault();

    elSurfaceNode.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    document.addEventListener("visibilitychange", onVisibilityChange);
    elRootNode.addEventListener("contextmenu", onContextMenu);
    elRootNode.dataset.phase = machineRef.current.phase;
    void requestWakeLock();

    return () => {
      clearHoldTimeout();
      if (nRaf !== null) cancelAnimationFrame(nRaf);
      elSurfaceNode.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      elRootNode.removeEventListener("contextmenu", onContextMenu);
      void releaseWakeLock();
    };
  }, [idleText, queue, setTimeText, store]);

  const setPenalty = (penalty: Penalty) => {
    if (lastSolve) store.setPenalty(lastSolve.id, penalty);
  };
  const deleteLast = () => {
    if (!lastSolve) return;
    store.remove(lastSolve.id);
    setDeletedId(lastSolve.id);
  };
  const undoDelete = () => {
    if (sDeletedId) store.restore(sDeletedId);
    setDeletedId(null);
  };
  const dismissToast = useCallback(() => setDeletedId(null), []);

  const event = getEvent(settings.eventId);

  return (
    <>
      <div
        ref={elRoot}
        className="timer-root fixed inset-0 flex flex-col overflow-hidden"
        data-phase="idle"
        data-testid="timer-root"
      >
        {/* The full-screen touch surface sits below the controls. */}
        <div ref={elSurface} className="absolute inset-0" data-testid="timer-surface" />

        <header className="hide-when-active relative z-10 flex items-center justify-between gap-2 px-4 pt-3">
          <select
            aria-label="Event"
            className="rounded-lg bg-surface-2 px-3 py-2 text-sm"
            value={settings.eventId}
            onChange={(e) => {
              updateSettings({ eventId: e.target.value as EventId });
              e.target.blur();
            }}
          >
            {A_EVENTS.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="rounded-lg bg-surface-2 px-3 py-2 text-sm"
            onClick={() => setSettingsOpen(true)}
          >
            Settings
          </button>
        </header>

        <div className="hide-when-active relative z-10 mt-4">
          <ScrambleBar slot={scrambleSlot} nFontSize={settings.nScrambleFontSize} onRetry={() => queue.retry()} />
        </div>

        <div className="pointer-events-none relative z-10 flex flex-1 flex-col items-center justify-center gap-6">
          <div
            ref={elTime}
            data-testid="time"
            className="time-display text-[clamp(4rem,18vw,10rem)] leading-none font-semibold"
          />
          <div className="pointer-events-auto min-h-10">
            {lastSolve && !bAccepted && (
              <PostSolveActions
                penalty={lastSolve.penalty}
                onAccept={() => setAccepted(true)}
                onPenalty={setPenalty}
                onDelete={deleteLast}
                onComment={() => setCommentOpen(true)}
              />
            )}
          </div>
        </div>

        <footer className="hide-when-active relative z-10 flex items-end justify-between gap-4 px-4 pb-4">
          <p className="text-sm text-muted" data-testid="solve-count">
            Solves: {solves.length}
          </p>
          {settings.bShowScrambleImage && scrambleSlot.status === "ready" && (
            <ErrorBoundary name="Scramble image" bCompact>
              <ScramblePreview puzzle={event.puzzle} scramble={scrambleSlot.scramble} />
            </ErrorBoundary>
          )}
        </footer>

        <div ref={elLive} className="sr-only-live" aria-live="polite" role="status" />
      </div>

      {sDeletedId && <UndoToast key={sDeletedId} sMessage="Solve deleted." onUndo={undoDelete} onDismiss={dismissToast} />}
      <CommentDialog
        bOpen={bCommentOpen}
        sInitial={lastSolve?.comment ?? ""}
        onSave={(sComment) => {
          if (lastSolve) store.setComment(lastSolve.id, sComment);
        }}
        onClose={() => setCommentOpen(false)}
      />
      <ErrorBoundary name="Settings">
        <SettingsDialog bOpen={bSettingsOpen} settings={settings} onClose={() => setSettingsOpen(false)} />
      </ErrorBoundary>
    </>
  );
}
