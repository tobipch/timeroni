"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { SessionPicker } from "@/components/session/SessionPicker";
import { CommentDialog } from "@/components/timer/CommentDialog";
import { ManualEntry } from "@/components/timer/ManualEntry";
import { PostSolveActions } from "@/components/timer/PostSolveActions";
import { ScrambleBar } from "@/components/timer/ScrambleBar";
import { ScramblePreview } from "@/components/timer/ScramblePreview";
import { TimerStats } from "@/components/timer/TimerStats";
import { UndoToast } from "@/components/timer/UndoToast";
import { getDataStore, useData } from "@/lib/data/client";
import type { Session, Solve } from "@/lib/db/schema";
import { playInspectionAlert, unlockAudio } from "@/lib/platform/audio";
import { triggerHaptic } from "@/lib/platform/haptics";
import { releaseWakeLock, requestWakeLock } from "@/lib/platform/wakeLock";
import { generateScramble } from "@/lib/scramble/cubing";
import { getEvent } from "@/lib/scramble/events";
import { ScrambleQueue } from "@/lib/scramble/scrambleQueue";
import { getServerSettings, getSettings, subscribeSettings, type Settings } from "@/lib/settings/settings";
import { DNF } from "@/lib/stats/average";
import { buildRounds } from "@/lib/stats/compsim";
import { crossedWarning, formatInspection } from "@/lib/timer/inspection";
import {
  initialTimerState,
  inspectionStartOf,
  transition,
  type SolveResult,
  type TimerConfig,
  type TimerEvent,
  type TimerState,
  type TimerPhase,
} from "@/lib/timer/machine";
import { formatMs, formatResult, type Penalty } from "@/lib/timer/time";

const S_SOLVING = "Solving...";
const A_ACTIVE_PHASES: readonly TimerPhase[] = ["inspecting", "holding", "ready", "running"];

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

function timerConfig(session: Session | null): TimerConfig {
  if (!session) return { nHoldMs: 300, bInspection: false, nPhases: 1 };
  return {
    nHoldMs: session.settings.nHoldMs,
    bInspection: session.settings.bInspection,
    nPhases: session.type === "multiphase" ? (session.nPhases ?? 2) : 1,
  };
}

interface Shown {
  timeMs: number;
  penalty: Penalty;
}

function formatAverage(nMs: number | null): string {
  if (nMs === null) return "-";
  return nMs === DNF ? "DNF" : formatMs(nMs);
}

/** Split times per phase (differences of the cumulative split points). */
function phaseDurations(aCumulative: readonly number[]): number[] {
  return aCumulative.map((n, i) => n - (aCumulative[i - 1] ?? 0));
}

export function TimerScreen() {
  const settings = useSyncExternalStore(subscribeSettings, getSettings, getServerSettings);
  const data = useData();
  const session = data.activeSession;
  const [queue] = useState(() => new ScrambleQueue(generateScramble, "333"));
  const scrambleSlot = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getSnapshot);

  const [sLastSolveId, setLastSolveId] = useState<string | null>(null);
  const [bAccepted, setAccepted] = useState(false);
  const [sDeletedId, setDeletedId] = useState<string | null>(null);
  const [bCommentOpen, setCommentOpen] = useState(false);

  const elRoot = useRef<HTMLDivElement>(null);
  const elSurface = useRef<HTMLDivElement>(null);
  const elTime = useRef<HTMLDivElement>(null);
  const elLive = useRef<HTMLDivElement>(null);
  const textNodeRef = useRef<Text | null>(null);
  const machineRef = useRef<TimerState>(initialTimerState);
  const settingsRef = useRef<Settings>(settings);
  const sessionRef = useRef<Session | null>(session);
  const shownRef = useRef<Shown | null>(null);
  const bAwaitingSaveRef = useRef(false);

  // A new session starts with a clean display (state adjusted during render, not in an effect).
  const [sShownSessionId, setShownSessionId] = useState<string | null>(null);
  if (session && session.id !== sShownSessionId) {
    setShownSessionId(session.id);
    setLastSolveId(null);
    setAccepted(false);
  }

  const savedSolve = sLastSolveId ? (data.solves.find((s) => s.id === sLastSolveId) ?? null) : null;
  const pendingSolve = sLastSolveId ? (data.pending.find((s) => s.id === sLastSolveId) ?? null) : null;
  const lastSolve: Solve | null = savedSolve ?? pendingSolve;
  const bManual = session?.settings.bManualEntry ?? false;
  const sEvent = session?.event ?? null;

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const idleText = useCallback((): string => {
    const shown = shownRef.current;
    return shown ? formatResult(shown.timeMs, shown.penalty) : "0.00";
  }, []);

  const setTimeText = useCallback((sText: string) => {
    const node = textNodeRef.current;
    if (node && node.data !== sText) node.data = sText;
  }, []);

  // The time is a Text node written directly (no React render per frame). The node is the one
  // rendered by React ("0.00", also in the static HTML for a fast first paint); React never
  // updates it because its rendered content never changes.
  useEffect(() => {
    const el = elTime.current;
    if (!el) return;
    let node = el.firstChild;
    if (!(node instanceof Text)) {
      node = document.createTextNode("");
      el.replaceChildren(node);
    }
    const textNode = node as Text;
    textNode.data = idleText();
    textNodeRef.current = textNode;
    return () => {
      textNodeRef.current = null;
    };
    // bManual: the time element is rendered in a different container in manual mode (new node).
  }, [idleText, bManual]);

  // Keep the shown result in sync with penalty edits, deletes and undo.
  useEffect(() => {
    if (bAwaitingSaveRef.current) return;
    shownRef.current = lastSolve ? { timeMs: lastSolve.timeMs, penalty: lastSolve.penalty } : null;
    const phase = machineRef.current.phase;
    if (phase === "idle" || phase === "result") setTimeText(idleText());
  }, [lastSolve, idleText, setTimeText]);


  useEffect(() => {
    if (sEvent) queue.setEvent(sEvent);
  }, [queue, sEvent]);

  const saveSolve = useCallback(
    async (result: { nTimeMs: number; penalty: Penalty; phasesMs: number[] | null }) => {
      const slot = queue.getSnapshot();
      bAwaitingSaveRef.current = true;
      shownRef.current = { timeMs: result.nTimeMs, penalty: result.penalty };
      const sText = formatResult(result.nTimeMs, result.penalty);
      setTimeText(sText);
      if (elLive.current) elLive.current.textContent = `Time: ${sText}`;
      setAccepted(false);
      queue.advance();
      queue.resume();
      getDataStore().resume();
      const saved = await getDataStore().addSolve({
        timeMs: result.nTimeMs,
        penalty: result.penalty,
        scramble: slot.status === "ready" ? slot.scramble : "",
        ...(result.phasesMs ? { phasesMs: result.phasesMs } : {}),
      });
      bAwaitingSaveRef.current = false;
      setLastSolveId(saved ? saved.solve.id : null);
    },
    [queue, setTimeText],
  );

  // The timer engine: native listeners, no React state during an attempt.
  useEffect(() => {
    const elRootNode = elRoot.current;
    const elSurfaceNode = elSurface.current;
    if (!elRootNode || !elSurfaceNode) return;
    const elHtml = document.documentElement;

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

    const onPhaseChange = (prev: TimerState, next: TimerState) => {
      elRootNode.dataset.phase = next.phase;
      if (A_ACTIVE_PHASES.includes(next.phase)) elHtml.dataset.solving = "";
      else delete elHtml.dataset.solving;
      if (prev.phase === "holding") clearHoldTimeout();

      switch (next.phase) {
        case "holding":
          if (inspectionStartOf(next) === null) setTimeText(formatMs(0));
          nHoldTimeout = window.setTimeout(() => {
            nHoldTimeout = null;
            dispatch({ type: "tick", t: performance.now() });
          }, timerConfig(sessionRef.current).nHoldMs);
          break;
        case "ready":
          if (inspectionStartOf(next) === null) setTimeText(formatMs(0));
          triggerHaptic("ready");
          break;
        case "running":
          // Nothing else may run on the main thread during the solve.
          queue.pause();
          getDataStore().pause();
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
        const result: SolveResult = next.result;
        void saveSolve(result);
      }
    };

    function dispatch(event: TimerEvent) {
      const prev = machineRef.current;
      const next = transition(prev, event, timerConfig(sessionRef.current));
      if (next === prev) return;
      machineRef.current = next;
      if (next.phase !== prev.phase) onPhaseChange(prev, next);
      else if (next.phase === "running" && prev.phase === "running" && next.splits.length > prev.splits.length) {
        triggerHaptic("start");
      }
    }

    // No attempt before the session is loaded: there would be nowhere to save it.
    const canStart = () => sessionRef.current !== null || machineRef.current.phase !== "idle";

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      if (!canStart()) return;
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
      if (e.repeat || !canStart()) return;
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
      // Leaving mid-attempt (e.g. switching to manual entry) must not leave anything paused.
      const state = machineRef.current;
      if (state.phase === "running") {
        queue.resume();
        getDataStore().resume();
      }
      machineRef.current = initialTimerState;
      elRootNode.dataset.phase = "idle";
      delete elHtml.dataset.solving;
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
  }, [bManual, idleText, queue, saveSolve, setTimeText]);

  const setPenalty = (penalty: Penalty) => {
    if (savedSolve) void getDataStore().setPenalty(savedSolve.id, penalty);
  };
  const deleteLast = async () => {
    if (!savedSolve) return;
    if (await getDataStore().deleteSolves([savedSolve.id])) setDeletedId(savedSolve.id);
  };
  const undoDelete = () => {
    if (sDeletedId) void getDataStore().restoreSolves([sDeletedId]);
    setDeletedId(null);
  };
  const dismissToast = useCallback(() => setDeletedId(null), []);

  const bCompsim = session?.type === "compsim";
  const currentRound = useMemo(() => (bCompsim ? (buildRounds(data.solves)[0] ?? null) : null), [bCompsim, data.solves]);
  const aPhaseMs = lastSolve?.phasesMs && lastSolve.phasesMs.length > 1 ? phaseDurations(lastSolve.phasesMs) : null;
  const event = getEvent(session?.event ?? "333");

  const timeElement = (
    <div ref={elTime} data-testid="time" className="time-display text-[clamp(4rem,18vw,10rem)] leading-none font-semibold">
      0.00
    </div>
  );

  const belowTime = (
    <>
      {aPhaseMs && (
        <p className="hide-when-active font-mono text-sm text-muted" data-testid="phases">
          {aPhaseMs.map((n, i) => `P${i + 1} ${formatMs(n)}`).join("  ")}
        </p>
      )}
      {currentRound && (
        <p className="hide-when-active text-sm text-muted" data-testid="round-info">
          Round {currentRound.nNumber} &middot;{" "}
          {currentRound.nResultMs === null
            ? `${currentRound.solves.length}/${currentRound.nSize}`
            : `${currentRound.format === "bo3" ? "Best" : currentRound.format === "ao5" ? "Ao5" : "Mo3"} ${formatAverage(currentRound.nResultMs)}`}
        </p>
      )}
      {bManual && session && (
        <ManualEntry
          onSubmit={(parsed) => {
            setTimeText(formatResult(parsed.nTimeMs, parsed.penalty));
            void saveSolve({ nTimeMs: parsed.nTimeMs, penalty: parsed.penalty, phasesMs: null });
          }}
        />
      )}
      <div className="pointer-events-auto">
        {savedSolve && !bAccepted && (
          <PostSolveActions
            penalty={savedSolve.penalty}
            bAlwaysVisible={bManual}
            onAccept={() => setAccepted(true)}
            onPenalty={setPenalty}
            onDelete={() => void deleteLast()}
            onComment={() => setCommentOpen(true)}
          />
        )}
      </div>
    </>
  );

  return (
    <>
      <div
        ref={elRoot}
        className="timer-root page-pad fixed inset-0 overflow-hidden"
        data-phase="idle"
        data-testid="timer-root"
      >
        {/* The full-screen touch surface sits below the controls (and below the hidden nav during a solve). */}
        {!bManual && <div ref={elSurface} className="absolute inset-0" data-testid="timer-surface" />}

        {/* Content area (excludes the navigation): header, scramble, middle, footer in normal flow.
            Header and footer have stable heights (stats always render the same rows), so the time,
            anchored in the centre of the middle area, does not move when content appears. */}
        <div className="pointer-events-none relative flex h-full w-full flex-col">
          <div className="pointer-events-auto relative z-10">
            <header className="hide-when-active flex items-center justify-between gap-2 px-4 pt-3">
              <SessionPicker />
              {session?.type === "multiphase" && <span className="text-xs text-muted">{session.nPhases ?? 2} phases</span>}
            </header>
            <div className="hide-when-active mt-4">
              <ScrambleBar slot={scrambleSlot} nFontSize={settings.nScrambleFontSize} onRetry={() => queue.retry()} />
            </div>
          </div>

          {bManual ? (
            // Manual entry: nothing is timed here, so plain flow; scrolls instead of overlapping on small screens.
            <div className="pointer-events-auto relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-4 py-2">
              {timeElement}
              {belowTime}
            </div>
          ) : (
            <div className="relative z-10 min-h-0 flex-1">
              <div className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">{timeElement}</div>
              <div className="absolute inset-x-0 top-[calc(50%+clamp(2rem,9vw,5rem)+0.75rem)] flex flex-col items-center gap-3 px-4">
                {belowTime}
              </div>
            </div>
          )}

          <footer className="hide-when-active relative z-10 flex items-end justify-between gap-4 px-4 pb-4">
            <div className="flex flex-col gap-2">
              {settings.bShowStatsOnTimer && (
                <ErrorBoundary name="Statistics" bCompact>
                  <TimerStats session={session} solves={data.solves} />
                </ErrorBoundary>
              )}
              <p className="text-sm text-muted" data-testid="solve-count">
                Solves: {data.solves.length}
              </p>
            </div>
            {settings.bShowScrambleImage && scrambleSlot.status === "ready" && (
              <div className="pointer-events-auto">
                <ErrorBoundary name="Scramble image" bCompact>
                  <ScramblePreview puzzle={event.puzzle} scramble={scrambleSlot.scramble} />
                </ErrorBoundary>
              </div>
            )}
          </footer>
        </div>

        <div ref={elLive} className="sr-only-live" aria-live="polite" role="status" />
      </div>

      {sDeletedId && <UndoToast key={sDeletedId} sMessage="Solve deleted." onUndo={undoDelete} onDismiss={dismissToast} />}
      <CommentDialog
        bOpen={bCommentOpen}
        sInitial={savedSolve?.comment ?? ""}
        onSave={(sComment) => {
          if (savedSolve) void getDataStore().setComment(savedSolve.id, sComment);
        }}
        onClose={() => setCommentOpen(false)}
      />
    </>
  );
}
