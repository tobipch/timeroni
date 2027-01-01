import type { Solve } from "@/lib/db/schema";
import type { PbClaim } from "@/lib/play/history";
import type { EventId } from "@/lib/scramble/events";
import type { TimerPhase } from "@/lib/timer/machine";
import type { WeeklyEventState } from "@/lib/weekly/protocol";
import type { FriendRoom } from "./protocol";

/*
 * Between the friends and the rest of the app: the timer says what it does, a tool which room is open. Small on purpose,
 * the timer loads it always; the friends themselves are a chunk of their own.
 */

/** An event of the Weekly Competition that goes to the normal timer. */
export interface WeeklyRun {
  /** As the event page had it. */
  state: WeeklyEventState;
  /** A session's id or S_TEMPORARY. */
  sSession: string;
}

interface FriendsView {
  /** The menu is open as a sheet. */
  bOpen: boolean;
  /** Only their settings are open (the Friends row in Settings); before the first choice the menu asks for it. */
  bSettings: boolean;
  /** On wide screens the menu stands beside the timer until it is closed (remembered on the device). */
  bPanel: boolean;
  /** Where the timer screen has room for the friends' line; null = another screen. */
  elSlot: HTMLElement | null;
  /** The room of a tool that is on the screen. */
  room: FriendRoom | null;
  weekly: WeeklyRun | null;
}

/** A solve with the PBs it sets; none = it has none (any more). */
type OnPbs = (sId: string, event: EventId, pbs: PbClaim[]) => void;
interface FriendsSide {
  onPhase: (phase: TimerPhase) => void;
  onSolve: (solve: Solve) => void;
  onPbs: OnPbs;
}

const S_KEY = "timeroni.friends.on";
const S_PANEL_KEY = "timeroni.friends.panel";
function read(sKey: string): boolean {
  try {
    return localStorage.getItem(sKey) === "1";
  } catch (cause: unknown) {
    // Storage blocked: it is not remembered.
    console.warn("Friends: storage not readable", cause);
    return false;
  }
}
function write(sKey: string, b: boolean): void {
  try {
    if (b) localStorage.setItem(sKey, "1");
    else localStorage.removeItem(sKey);
  } catch (cause: unknown) {
    // Storage blocked: it is not remembered.
    console.warn("Friends: storage not writable", cause);
  }
}

const START: FriendsView = { bOpen: false, bSettings: false, bPanel: false, elSlot: null, room: null, weekly: null };
let view = START;
const M_LISTENERS = new Set<() => void>();
let side: FriendsSide | null = null;

export const getFriendsView = (): FriendsView => view;
export const getServerFriendsView = (): FriendsView => START;
export function subscribeFriendsView(listener: () => void): () => void {
  M_LISTENERS.add(listener);
  return () => {
    M_LISTENERS.delete(listener);
  };
}
export function setFriendsView(patch: Partial<FriendsView>): void {
  if (Object.entries(patch).every(([sKey, value]) => view[sKey as keyof FriendsView] === value)) return;
  view = { ...view, ...patch };
  for (const listener of M_LISTENERS) listener();
}
export const setFriendsSlot = (elSlot: HTMLElement | null): void => setFriendsView({ elSlot });

export const S_WIDE = "(min-width: 1024px)";
export function openFriends(): void {
  if (!matchMedia(S_WIDE).matches) return setFriendsView({ bOpen: true });
  setFriendsView({ bPanel: true });
  write(S_PANEL_KEY, true);
}
export const openFriendsSettings = (): void => setFriendsView({ bSettings: true });
export function closeFriends(): void {
  if (view.bPanel) write(S_PANEL_KEY, false);
  setFriendsView({ bOpen: false, bPanel: false });
}
export const restorePanel = (): void => setFriendsView({ bPanel: read(S_PANEL_KEY) });

/** The friends listen to the timer until the returned function is called. */
export function connectFriends(next: FriendsSide): () => void {
  side = next;
  return () => {
    if (side === next) side = null;
  };
}
export const tellPhase = (phase: TimerPhase): void => side?.onPhase(phase);
export const tellSolve = (solve: Solve): void => side?.onSolve(solve);
/** From a Battle royale. */
export const tellPbs: OnPbs = (sId, event, pbs) => side?.onPbs(sId, event, pbs);

/** Signed in at the last visit: the line has its place before the account is known, so nothing moves. */
export const wasSignedIn = (): boolean => read(S_KEY);
export const rememberSignedIn = (bSignedIn: boolean): void => write(S_KEY, bSignedIn);
