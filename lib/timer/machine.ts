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
export const N_MIN_PHASE_MS = 300;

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
  | { phase: "running"; pointers: Pointers; nStart: number; inspectionPenalty: Penalty; splits: readonly number[] }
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
  | { type: "reset" };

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

function startRunning(t: number, nInspectionStart: number | null): TimerState {
  if (isInspectionOver(nInspectionStart, t)) return inspectionDnf([]);
  const penalty = nInspectionStart === null ? "none" : inspectionPenalty(t - nInspectionStart);
  return { phase: "running", pointers: [], nStart: t, inspectionPenalty: penalty, splits: [] };
}

/** Idle and result behave the same: a press with no finger down starts a new attempt. */
function fromRest(state: Extract<TimerState, { phase: "idle" | "result" }>, event: TimerEvent, config: TimerConfig): TimerState {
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
  }
}

export function transition(state: TimerState, event: TimerEvent, config: TimerConfig): TimerState {
  switch (state.phase) {
    case "idle":
    case "result":
      return fromRest(state, event, config);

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
          if (event.t - state.nHoldStart >= config.nHoldMs) {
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

/** Elapsed solve time for the live display (not used for the stored result). */
export function runningElapsed(state: TimerState, nNow: number): number {
  return state.phase === "running" ? Math.max(0, nNow - state.nStart) : 0;
}

/** Inspection start if inspection is in progress (also while holding/ready). */
export function inspectionStartOf(state: TimerState): number | null {
  if (state.phase === "inspecting") return state.nInspectionStart;
  if (state.phase === "holding" || state.phase === "ready") return state.nInspectionStart;
  return null;
}
