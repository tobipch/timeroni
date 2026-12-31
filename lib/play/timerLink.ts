import type { Solve } from "@/lib/db/schema";
import type { TimerPhase } from "@/lib/timer/machine";

/*
 * Between the timer and the Playground (cube with friends while solving in the own sessions): the timer says what it
 * does, the room listens. Small on purpose, the timer loads it always; the room itself is a chunk of its own.
 */

interface PlaygroundView {
  /** In a room. */
  bOn: boolean;
  /** The sheet is wanted: the start sheet, or in a room the overview. */
  bOpen: boolean;
  /** Where the timer screen has room for the friends' line; null = another screen. */
  elSlot: HTMLElement | null;
}

interface RoomSide {
  onPhase: (phase: TimerPhase) => void;
  onSolve: (solve: Solve) => void;
}

const OFF: PlaygroundView = { bOn: false, bOpen: false, elSlot: null };
let view = OFF;
const M_LISTENERS = new Set<() => void>();
let room: RoomSide | null = null;
let bTaken = false;

export const getPlayground = (): PlaygroundView => view;
export const getServerPlayground = (): PlaygroundView => OFF;
export function subscribePlayground(listener: () => void): () => void {
  M_LISTENERS.add(listener);
  return () => {
    M_LISTENERS.delete(listener);
  };
}
export function setPlayground(patch: Partial<PlaygroundView>): void {
  if (Object.entries(patch).every(([sKey, value]) => view[sKey as keyof PlaygroundView] === value)) return;
  view = { ...view, ...patch };
  for (const listener of M_LISTENERS) listener();
}
export const setPlaygroundSlot = (elSlot: HTMLElement | null): void => setPlayground({ elSlot });

/** The room listens to the timer until the returned function is called. */
export function connectRoom(side: RoomSide): () => void {
  room = side;
  return () => {
    if (room === side) room = null;
  };
}
export const tellPhase = (phase: TimerPhase): void => room?.onPhase(phase);
export const tellSolve = (solve: Solve): void => room?.onSolve(solve);

/** A race covers the timer: a Bluetooth timer, a Stackmat or a key must not start it behind the race. */
export const setTimerTaken = (b: boolean): void => {
  bTaken = b;
};
export const isTimerTaken = (): boolean => bTaken;

const S_KEY = "timeroni.playground.on";
/** Away for longer: the next start is alone again (the room is still in the list). */
const N_RESUME_MS = 2 * 3_600_000;

/** The room was in use a moment ago (a reload, the app closed and opened again): back into it. */
export function isRoomFresh(nNow: number): boolean {
  try {
    const nSeen = Number(localStorage.getItem(S_KEY) ?? 0);
    return nSeen > nNow - N_RESUME_MS && nSeen <= nNow;
  } catch (cause: unknown) {
    // Storage blocked: the room is entered by hand.
    console.warn("Playground: storage not readable", cause);
    return false;
  }
}
export function markRoomSeen(nNow: number | null): void {
  try {
    if (nNow === null) localStorage.removeItem(S_KEY);
    else localStorage.setItem(S_KEY, String(nNow));
  } catch (cause: unknown) {
    // Storage blocked: after a reload the room is entered by hand.
    console.warn("Playground: storage not writable", cause);
  }
}
