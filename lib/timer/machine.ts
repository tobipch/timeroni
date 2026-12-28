import { inspectionPenalty, N_INSPECTION_DNF_MS } from "./inspection";
import { truncateSingle, type Penalty } from "./time";

/**
 * Pure timer state machine. No DOM, no clocks: every timestamp comes in with
 * the event (event.timeStamp in the UI, artificial values in tests).
 *
 * Pointers are tracked by string id ("p:<pointerId>" or "k:<key code>") so the
 * machine can enforce the stop guard and multi-touch rules.
 */

/** Multiphase: shortest phase after a split; presses earlier than this are ignored. */
const N_MIN_PHASE_MS = 300;

/** Resume (user request, e.g. a ticket check on the train during 5BLD): countdown before the timer runs on. */
export const N_RESUME_COUNTDOWN_MS = 3000;

export interface TimerConfig {
  nHoldMs: number;
  bInspection: boolean;
  /** Multiphase: number of phases; every press while running ends one phase. 1 = standard. */
  nPhases: number;
}

export interface SolveResult {
  nTimeMs: number;
  penalty: Penalty;
  /** Start/stop timestamps; both 0 when the attempt ended as DNF in inspection. */
  nStartTs: number;
  nStopTs: number;
  /** Multiphase: cumulative split times (truncated), last equals nTimeMs. Null for single-phase. */
  phasesMs: number[] | null;
}

type Pointers = readonly string[];

/**
 * bArmed (idle / result, inspection on): a single finger is down and inspection starts when it is lifted
 * (as CubeTime; user request). A second finger, a cancel or a blur disarms it.
 */
export type TimerState =
  | { phase: "idle"; pointers: Pointers; bArmed?: boolean }
  | { phase: "inspecting"; pointers: Pointers; nInspectionStart: number }
  | { phase: "holding"; pointers: Pointers; nHoldStart: number; nInspectionStart: number | null }
  | { phase: "ready"; pointers: Pointers; nInspectionStart: number | null }
  /**
   * bExternal: a connected timer (Bluetooth, Stackmat) started the attempt and only it stops it (screen presses still split
   * phases). bLost: its connection is gone, so the screen can stop it too.
   */
  | { phase: "running"; pointers: Pointers; nStart: number; inspectionPenalty: Penalty; splits: readonly number[]; bExternal?: boolean; bLost?: boolean }
  /** Resume: the timer runs on from nTimeMs once the countdown is over; a press cancels it. */
  | { phase: "countdown"; pointers: Pointers; nCountdownStart: number; nTimeMs: number; penalty: Penalty }
  | { phase: "stopped"; pointers: Pointers; result: SolveResult }
  | { phase: "result"; pointers: Pointers; result: SolveResult; bArmed?: boolean };

export type TimerPhase = TimerState["phase"];

export type TimerEvent =
  | { type: "press"; t: number; id: string }
  | { type: "release"; t: number; id: string }
  | { type: "cancel"; id: string }
  | { type: "tick"; t: number }
  /** All pointers are gone (page hidden, window blurred). */
  | { type: "blur" }
  /** Abort an attempt that has not started yet (e.g. Escape, event change). */
  | { type: "reset" }
  /** Resume a stopped single-phase attempt: countdown from t, then the timer runs on from nTimeMs. */
  | { type: "resume"; t: number; nTimeMs: number; penalty: Penalty }
  /** Bluetooth timer (GAN): hands on its pads, hands lifted before it was ready, ready, started, stopped, gone; reset: back at 0 while running. */
  | { type: "ext-hands-on"; t: number }
  | { type: "ext-hands-off" }
  | { type: "ext-ready" }
  | { type: "ext-start"; t: number }
  | { type: "ext-stop"; t: number; nTimeMs: number }
  | { type: "ext-detach" }
  | { type: "ext-reset" }
  /** Smart cube: the first turn after the scramble starts the attempt, the solved cube stops it (at the turn's time). */
  | { type: "cube-start"; t: number }
  | { type: "cube-stop"; t: number };

type ExternalEvent = Extract<TimerEvent, { type: `ext-${string}` }>;

function isExternalEvent(event: TimerEvent): event is ExternalEvent {
  return event.type.startsWith("ext-");
}

/** The pointer id of a Bluetooth timer's hands. */
export const S_EXTERNAL_ID = "x:timer";

export const initialTimerState: TimerState = { phase: "idle", pointers: [] };

function withPointer(pointers: Pointers, id: string): Pointers {
  return pointers.includes(id) ? pointers : [...pointers, id];
}

function withoutPointer(pointers: Pointers, id: string): Pointers {
  return pointers.filter((p) => p !== id);
}

/** The state an aborted hold falls back to: inspection keeps running. */
function restState(nInspectionStart: number | null, pointers: Pointers): TimerState {
  if (nInspectionStart === null) return { phase: "idle", pointers };
  return { phase: "inspecting", pointers, nInspectionStart };
}

function inspectionDnf(pointers: Pointers): TimerState {
  const result: SolveResult = { nTimeMs: 0, penalty: "dnf", nStartTs: 0, nStopTs: 0, phasesMs: null };
  return pointers.length > 0 ? { phase: "stopped", pointers, result } : { phase: "result", pointers, result };
}

function isInspectionOver(nInspectionStart: number | null, t: number): boolean {
  return nInspectionStart !== null && t - nInspectionStart > N_INSPECTION_DNF_MS;
}

function beginHold(t: number, id: string, nInspectionStart: number | null, config: TimerConfig): TimerState {
  if (config.nHoldMs <= 0) return { phase: "ready", pointers: [id], nInspectionStart };
  return { phase: "holding", pointers: [id], nHoldStart: t, nInspectionStart };
}

function startRunning(t: number, nInspectionStart: number | null, bExternal = false): TimerState {
  if (isInspectionOver(nInspectionStart, t)) return inspectionDnf([]);
  const penalty = nInspectionStart === null ? "none" : inspectionPenalty(t - nInspectionStart);
  const running: TimerState = { phase: "running", pointers: [], nStart: t, inspectionPenalty: penalty, splits: [] };
  return bExternal ? { ...running, bExternal } : running;
}

/** Ends a running attempt with the Bluetooth timer's own time (the phone's clock is not used). */
function stopExternal(state: Extract<TimerState, { phase: "running" }>, t: number, nTimeMs: number, config: TimerConfig): TimerState {
  const nTime = truncateSingle(nTimeMs);
  const aSplits = state.splits.map((s) => truncateSingle(s - state.nStart)).filter((n) => n < nTime);
  const result: SolveResult = {
    nTimeMs: nTime,
    penalty: state.inspectionPenalty,
    nStartTs: state.nStart,
    nStopTs: t,
    phasesMs: config.nPhases > 1 ? [...aSplits, nTime] : null,
  };
  return { phase: "result", pointers: state.pointers, result };
}

/**
 * Bluetooth timer events. The timer is authoritative: a start or stop it reports is taken even if an
 * earlier event was missed, but it never ends an attempt the screen started.
 */
function externalTransition(state: TimerState, event: ExternalEvent, config: TimerConfig): TimerState {
  const bAttached = state.pointers.includes(S_EXTERNAL_ID);
  switch (event.type) {
    case "ext-hands-on":
      if (state.pointers.length > 0) return state;
      if (state.phase === "idle" || state.phase === "result") {
        return { phase: "holding", pointers: [S_EXTERNAL_ID], nHoldStart: event.t, nInspectionStart: null };
      }
      if (state.phase === "inspecting") {
        return { phase: "holding", pointers: [S_EXTERNAL_ID], nHoldStart: event.t, nInspectionStart: state.nInspectionStart };
      }
      return state;
    case "ext-hands-off":
      return detachHands(state, bAttached);
    case "ext-ready":
      return state.phase === "holding" && bAttached ? { phase: "ready", pointers: state.pointers, nInspectionStart: state.nInspectionStart } : state;
    case "ext-start":
      if (state.phase === "running" || state.phase === "stopped") return state;
      return startRunning(event.t, inspectionStartOf(state), true);
    case "ext-stop": {
      if (state.phase === "running") return state.bExternal ? stopExternal(state, event.t, event.nTimeMs, config) : state;
      if (state.phase === "stopped" || state.phase === "result") return state;
      // The start was missed: the attempt began nTimeMs before the stop.
      const running = startRunning(event.t - event.nTimeMs, inspectionStartOf(state), true);
      return running.phase === "running" ? stopExternal(running, event.t, event.nTimeMs, config) : running;
    }
    case "ext-detach":
      if (state.phase === "running" && state.bExternal) {
        return state.bLost ? state : { ...state, bLost: true };
      }
      return detachHands(state, bAttached);
    case "ext-reset":
      // The timer has no time any more: there is nothing to save.
      return state.phase === "running" && state.bExternal ? { phase: "idle", pointers: state.pointers } : state;
  }
}

/** The timer's hands are gone: an attempt it was holding is aborted (inspection keeps running). */
function detachHands(state: TimerState, bAttached: boolean): TimerState {
  if (!bAttached) return state;
  const pointers = withoutPointer(state.pointers, S_EXTERNAL_ID);
  if (state.phase === "holding" || state.phase === "ready") return restState(state.nInspectionStart, pointers);
  return { ...state, pointers };
}

/** Idle and result behave the same: a press with no finger down starts a new attempt. */
function fromRest(state: Extract<TimerState, { phase: "idle" | "result" }>, event: Exclude<TimerEvent, ExternalEvent | CubeEvent>, config: TimerConfig): TimerState {
  const rest = { ...state };
  delete rest.bArmed;
  switch (event.type) {
    case "press":
      if (state.pointers.length > 0) return { ...rest, pointers: withPointer(state.pointers, event.id) };
      // With inspection the press only arms it: inspection starts at the release.
      if (config.bInspection) return { ...rest, pointers: [event.id], bArmed: true };
      return beginHold(event.t, event.id, null, config);
    case "release":
      if (!state.pointers.includes(event.id)) return state;
      if (state.bArmed && state.pointers.length === 1) return { phase: "inspecting", pointers: [], nInspectionStart: event.t };
      return { ...rest, pointers: withoutPointer(state.pointers, event.id) };
    case "cancel":
      return state.pointers.includes(event.id) ? { ...rest, pointers: withoutPointer(state.pointers, event.id) } : state;
    case "blur":
      return state.pointers.length > 0 ? { ...rest, pointers: [] } : state;
    case "reset":
      return state.phase === "idle" && state.pointers.length === 0 ? state : initialTimerState;
    case "tick":
      return state;
    case "resume":
      if (state.pointers.length > 0 || config.nPhases > 1 || event.nTimeMs <= 0) return state;
      return { phase: "countdown", pointers: [], nCountdownStart: event.t, nTimeMs: event.nTimeMs, penalty: event.penalty };
  }
}

/** The countdown of a resume: over at its end (late ticks do not shift the time), a press cancels it. */
function fromCountdown(state: Extract<TimerState, { phase: "countdown" }>, event: Exclude<TimerEvent, ExternalEvent | CubeEvent>): TimerState {
  switch (event.type) {
    case "tick": {
      const nEnd = state.nCountdownStart + N_RESUME_COUNTDOWN_MS;
      if (event.t < nEnd) return state;
      return { phase: "running", pointers: state.pointers, nStart: nEnd - state.nTimeMs, inspectionPenalty: state.penalty, splits: [] };
    }
    case "press":
      return { phase: "idle", pointers: withPointer(state.pointers, event.id) };
    case "reset":
      return initialTimerState;
    case "release":
    case "cancel":
      return state.pointers.includes(event.id) ? { ...state, pointers: withoutPointer(state.pointers, event.id) } : state;
    case "blur":
      return state.pointers.length > 0 ? { ...state, pointers: [] } : state;
    case "resume":
      return state;
  }
}

/**
 * Smart cube events. The cube starts an attempt only from rest or inspection with no finger down (a hold on
 * the screen wins), and stops only an attempt that is running; the screen can still stop it too.
 */
function cubeTransition(state: TimerState, event: CubeEvent, config: TimerConfig): TimerState {
  if (event.type === "cube-start") {
    if (state.pointers.length > 0) return state;
    if (state.phase === "idle" || state.phase === "result") return startRunning(event.t, null);
    if (state.phase === "inspecting") return startRunning(event.t, state.nInspectionStart);
    return state;
  }
  if (state.phase !== "running" || (state.bExternal && !state.bLost) || event.t < state.nStart) return state;
  const nStart = state.nStart;
  const result: SolveResult = {
    nTimeMs: truncateSingle(event.t - nStart),
    penalty: state.inspectionPenalty,
    nStartTs: nStart,
    nStopTs: event.t,
    phasesMs: config.nPhases > 1 ? [...state.splits, event.t].map((t) => truncateSingle(t - nStart)) : null,
  };
  return state.pointers.length > 0 ? { phase: "stopped", pointers: state.pointers, result } : { phase: "result", pointers: [], result };
}

type CubeEvent = Extract<TimerEvent, { type: "cube-start" | "cube-stop" }>;

export function transition(state: TimerState, event: TimerEvent, config: TimerConfig): TimerState {
  if (event.type === "cube-start" || event.type === "cube-stop") return cubeTransition(state, event, config);
  if (isExternalEvent(event)) return externalTransition(state, event, config);
  if (event.type === "resume") return state.phase === "idle" || state.phase === "result" ? fromRest(state, event, config) : state;
  switch (state.phase) {
    case "idle":
    case "result":
      return fromRest(state, event, config);
    case "countdown":
      return fromCountdown(state, event);

    case "inspecting":
      switch (event.type) {
        case "tick":
          return isInspectionOver(state.nInspectionStart, event.t) ? inspectionDnf(state.pointers) : state;
        case "press":
          if (isInspectionOver(state.nInspectionStart, event.t)) return inspectionDnf(withPointer(state.pointers, event.id));
          if (state.pointers.length > 0) return { ...state, pointers: withPointer(state.pointers, event.id) };
          return beginHold(event.t, event.id, state.nInspectionStart, config);
        case "release":
        case "cancel":
          return state.pointers.includes(event.id) ? { ...state, pointers: withoutPointer(state.pointers, event.id) } : state;
        case "blur":
          return state.pointers.length > 0 ? { ...state, pointers: [] } : state;
        case "reset":
          return initialTimerState;
      }

    case "holding":
      switch (event.type) {
        case "tick":
          if (isInspectionOver(state.nInspectionStart, event.t)) return inspectionDnf(state.pointers);
          // A Bluetooth timer has its own hold time and reports when it is ready.
          if (event.t - state.nHoldStart >= config.nHoldMs && !state.pointers.includes(S_EXTERNAL_ID)) {
            return { phase: "ready", pointers: state.pointers, nInspectionStart: state.nInspectionStart };
          }
          return state;
        case "press":
          // A second finger aborts the hold; all fingers must lift before a new one.
          return restState(state.nInspectionStart, withPointer(state.pointers, event.id));
        case "release":
          if (!state.pointers.includes(event.id)) return state;
          // The release timestamp decides, so a late tick cannot block a valid start.
          if (event.t - state.nHoldStart >= config.nHoldMs) return startRunning(event.t, state.nInspectionStart);
          return restState(state.nInspectionStart, withoutPointer(state.pointers, event.id));
        case "cancel":
          if (!state.pointers.includes(event.id)) return state;
          return restState(state.nInspectionStart, withoutPointer(state.pointers, event.id));
        case "blur":
          return restState(state.nInspectionStart, []);
        case "reset":
          return initialTimerState;
      }

    case "ready":
      switch (event.type) {
        case "tick":
          return isInspectionOver(state.nInspectionStart, event.t) ? inspectionDnf(state.pointers) : state;
        case "press":
          return restState(state.nInspectionStart, withPointer(state.pointers, event.id));
        case "release":
          if (!state.pointers.includes(event.id)) return state;
          return startRunning(event.t, state.nInspectionStart);
        case "cancel":
          if (!state.pointers.includes(event.id)) return state;
          return restState(state.nInspectionStart, withoutPointer(state.pointers, event.id));
        case "blur":
          return restState(state.nInspectionStart, []);
        case "reset":
          return initialTimerState;
      }

    case "running":
      switch (event.type) {
        case "press": {
          const pointers = withPointer(state.pointers, event.id);
          // Multiphase guard (user request: phase 2 ended at 0.01 by accident): after a split, a press only
          // counts once every finger is lifted and N_MIN_PHASE_MS have passed. A second hand or a bouncing
          // finger therefore never ends the next phase right away.
          const nLastSplit = state.splits.at(-1);
          if (nLastSplit !== undefined && (state.pointers.length > 0 || event.t - nLastSplit < N_MIN_PHASE_MS)) {
            return { ...state, pointers };
          }
          if (state.splits.length + 1 < config.nPhases) {
            return { ...state, pointers, splits: [...state.splits, event.t] };
          }
          if (state.bExternal && !state.bLost) return { ...state, pointers };
          // Stop on the press itself; the finger must lift before anything else happens.
          const nStart = state.nStart;
          const phasesMs = config.nPhases > 1 ? [...state.splits, event.t].map((t) => truncateSingle(t - nStart)) : null;
          const result: SolveResult = {
            nTimeMs: truncateSingle(event.t - nStart),
            penalty: state.inspectionPenalty,
            nStartTs: nStart,
            nStopTs: event.t,
            phasesMs,
          };
          return { phase: "stopped", pointers, result };
        }
        case "release":
        case "cancel":
          return state.pointers.includes(event.id) ? { ...state, pointers: withoutPointer(state.pointers, event.id) } : state;
        case "blur":
          return state.pointers.length > 0 ? { ...state, pointers: [] } : state;
        case "tick":
        case "reset":
          return state;
      }

    case "stopped":
      switch (event.type) {
        case "press":
          return { ...state, pointers: withPointer(state.pointers, event.id) };
        case "release":
        case "cancel": {
          if (!state.pointers.includes(event.id)) return state;
          const pointers = withoutPointer(state.pointers, event.id);
          return pointers.length === 0 ? { phase: "result", pointers, result: state.result } : { ...state, pointers };
        }
        case "blur":
          return { phase: "result", pointers: [], result: state.result };
        case "tick":
        case "reset":
          return state;
      }
  }
}

/** Inspection start if inspection is in progress (also while holding/ready). */
export function inspectionStartOf(state: TimerState): number | null {
  if (state.phase === "inspecting") return state.nInspectionStart;
  if (state.phase === "holding" || state.phase === "ready") return state.nInspectionStart;
  return null;
}
