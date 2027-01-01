import type { ReactNode } from "react";
import type { Solve } from "@/lib/db/schema";
import type { Penalty } from "@/lib/timer/time";

/*
 * A race in the normal timer (user decision 2027-01-01): the race (components/friends/RaceHost, loaded for it only) says
 * here what the timer shows, the timer gives back its solves. The own scrambles wait meanwhile. The Weekly Competition
 * uses it the same way (components/friends/WeeklyHost).
 */

export interface TimerRace {
  /** The race has the timer; false while the others are asked: the own solves go on. */
  bOn: boolean;
  /** This person may solve the open round now. */
  bTurn: boolean;
  /** The scramble everybody solves. */
  sScramble: string | null;
  /** In the place of the scramble. */
  wait: ReactNode;
  /** Below the time. */
  note: ReactNode;
  /** The last solve can still get a penalty: its buttons show by themselves. */
  bPenalty: boolean;
  /** Blind events of the Weekly Competition: never an inspection. */
  bNoInspection?: boolean;
  /** Nobody waits for this person: no dot on the Timer tab. */
  bNobodyWaits?: boolean;
  /** Everybody in the race and the way out of it. */
  onOpen: () => void;
  /** The own time of the round, at the stop. */
  onResult: (nTimeMs: number, penalty: Penalty) => void;
  /** It is a solve of the session now. */
  onSaved: (solve: Solve) => void;
}

let race: TimerRace | null = null;
const M_LISTENERS = new Set<() => void>();

export const getTimerRace = (): TimerRace | null => race;
export const getServerTimerRace = (): TimerRace | null => null;
export function setTimerRace(next: TimerRace | null): void {
  if (race === next) return;
  race = next;
  for (const listener of M_LISTENERS) listener();
}
export function subscribeTimerRace(listener: () => void): () => void {
  M_LISTENERS.add(listener);
  return () => {
    M_LISTENERS.delete(listener);
  };
}
/** For the dot on the Timer tab. */
export const isRaceTurn = (): boolean => race !== null && race.bTurn && !race.bNobodyWaits;
export const isTimerFree = (): boolean => race === null;

/** The timer stopped: the round has its time, and no second attempt can start before the race has answered. */
export function giveResult(nTimeMs: number, penalty: Penalty): void {
  const now = race;
  if (!now?.bTurn) return;
  setTimerRace({ ...now, bTurn: false });
  now.onResult(nTimeMs, penalty);
}
