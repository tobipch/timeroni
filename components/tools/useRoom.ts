"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { quietMs, watchInput } from "@/lib/platform/lastInput";
import { lastRoundOf, mergeRoomState, type RoomCallResult, type RoomIdentityBase, type RoomProblem, type RoomResponse, type RoomStateBase } from "@/lib/rooms/client";

const N_ROOM_POLL_MS = 2000;
const N_ROOM_POLL_WAITING_MS = 1000;
/** Well below the server's N_INACTIVE_MS (90 s), also when one of them fails. */
const N_ROOM_POLL_ATTEMPT_MS = 25_000;
/** After an attempt the own result is usually on its way, and its answer brings everything. */
const N_AFTER_ATTEMPT_MS = 700;
/** Bigger groups stay at the normal interval: the server's limit per IP address (600 a minute) is for a whole club on one Wi-Fi. */
const N_FAST_POLL_PLAYERS_MAX = 8;
const N_POLL_MAX_MS = 15_000;

/**
 * Time between two polls of a room; each one counts for the hosting's free plan. Normally 2 s; 1 s while only the
 * others' results are missing (the next round should show at once), but not for long ones; during an own attempt the
 * poll only says that the player is there, answers wait for its end anyway. `nQuietMs`: since something last changed
 * in the room or somebody touched this page. A room that is left open must not go on asking every second.
 */
export function roomPollMs({ bAttempt, bWaiting, nQuietMs }: { bAttempt: boolean; bWaiting: boolean; nQuietMs: number }): number {
  if (bAttempt) return N_ROOM_POLL_ATTEMPT_MS;
  if (nQuietMs >= 10 * 60_000) return 30_000;
  if (nQuietMs >= 3 * 60_000) return 5000;
  return bWaiting && nQuietMs < 30_000 ? N_ROOM_POLL_WAITING_MS : N_ROOM_POLL_MS;
}

/** What every in-room request carries: who, which room, and what the client already has. */
export interface RoomRequestBase {
  pid: string;
  token: string;
  code: string;
  nSinceRound: number;
  nVersion: number;
}
type RoomPoll = { action: "poll" } & RoomRequestBase;
type RoomJoin = { action: "join"; pid: string; token: string; code: string; name: string };

/**
 * A joined room of a rooms tool (Manchester Prestige, Cube Battle, races, Battle royale): polls (`roomPollMs`) while the page is
 * visible (at once when it becomes visible again, backing off on errors) and applies every answer. While
 * an attempt runs (`setPaused(true)`) answers are kept and shown only after the stop: no React work during
 * a solve. `act` sends an action built from the request base and the current state.
 */
export function useRoom<S extends RoomStateBase & { nMyMs?: number | null; members: readonly { bActive: boolean }[] }, Req>(
  call: (request: Req | RoomPoll | RoomJoin) => Promise<RoomCallResult<RoomResponse<S>>>,
  identity: RoomIdentityBase,
  initial: S,
  onGone: (problem: RoomProblem) => void,
  /** Only the others' results are missing: polls are faster. Default: the own result of the open round is in. */
  isWaiting: (state: S) => boolean = (s) => typeof s.nMyMs === "number",
) {
  const stateRef = useRef<S>(initial);
  const [state, setState] = useState<S>(initial);
  const [problem, setProblem] = useState<RoomProblem | null>(null);
  const pausedRef = useRef(false);
  const leftRef = useRef(false);
  /** Plans the next poll again (the own attempt started or ended, the own result is in). */
  const replanRef = useRef<(nMs?: number) => void>(() => undefined);
  const changedAtRef = useRef(0);
  const onGoneRef = useRef(onGone);
  const callRef = useRef(call);
  const isWaitingRef = useRef(isWaiting);
  useEffect(() => {
    onGoneRef.current = onGone;
    callRef.current = call;
    isWaitingRef.current = isWaiting;
  });

  const handle = useCallback((result: RoomCallResult<RoomResponse<S>>): boolean => {
    // Left on purpose: a poll still on its way may find the empty room deleted, which is no problem to show.
    if (leftRef.current) return false;
    if (!result.bOk) {
      if (result.code === "room" || result.code === "auth") onGoneRef.current(result.code);
      else setProblem(result.code);
      return false;
    }
    setProblem(null);
    const before = stateRef.current;
    const bWaited = isWaitingRef.current(before);
    stateRef.current = mergeRoomState(before, result.response) ?? before;
    if (stateRef.current.nVersion !== before.nVersion) changedAtRef.current = Date.now();
    if (!bWaited && isWaitingRef.current(stateRef.current)) replanRef.current();
    if (!pausedRef.current) setState(stateRef.current);
    return true;
  }, []);

  const act = useCallback(
    async (build: (base: RoomRequestBase, current: S) => Req | RoomPoll): Promise<boolean> => {
      const base = { pid: identity.pid, token: identity.token, code: initial.code, nSinceRound: lastRoundOf(stateRef.current), nVersion: stateRef.current.nVersion };
      const bOk = handle(await callRef.current(build(base, stateRef.current)));
      // The newest state is here: the next poll counts from now.
      if (bOk) replanRef.current();
      return bOk;
    },
    [identity.pid, identity.token, initial.code, handle],
  );

  useEffect(() => {
    let nTimeout: number | null = null;
    let bStopped = false;
    let bBusy = false;
    let nFails = 0;
    const interval = () => {
      const { members } = stateRef.current;
      const bWaiting = isWaitingRef.current(stateRef.current) && members.filter((m) => m.bActive).length <= N_FAST_POLL_PLAYERS_MAX;
      return roomPollMs({ bAttempt: pausedRef.current, bWaiting, nQuietMs: Math.min(quietMs(), Date.now() - changedAtRef.current) });
    };
    let nDueAt = 0;
    const schedule = (nMs: number) => {
      nDueAt = Date.now() + nMs;
      if (nTimeout !== null) window.clearTimeout(nTimeout);
      nTimeout = window.setTimeout(() => void tick(), nMs);
    };
    async function tick() {
      nTimeout = null;
      if (bStopped || bBusy || document.visibilityState === "hidden") return;
      bBusy = true;
      const bOk = await act((base): RoomPoll => ({ action: "poll", ...base }));
      bBusy = false;
      if (bStopped) return;
      nFails = bOk ? 0 : nFails + 1;
      schedule(bOk ? interval() : Math.min(N_POLL_MAX_MS, N_ROOM_POLL_MS * 2 ** nFails));
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible") schedule(0);
    };
    // Not while a poll is on its way or waits after an error: that one plans the next itself.
    replanRef.current = (nMs) => {
      if (!bStopped && !bBusy && nFails === 0) schedule(nMs ?? interval());
    };
    // Somebody is back at a room that was left alone.
    const unwatch = watchInput(() => {
      if (!pausedRef.current && nDueAt - Date.now() > N_ROOM_POLL_MS) replanRef.current(0);
    });
    schedule(N_ROOM_POLL_MS);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      bStopped = true;
      unwatch();
      if (nTimeout !== null) window.clearTimeout(nTimeout);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [act]);

  const setPaused = useCallback((bPaused: boolean) => {
    if (pausedRef.current === bPaused) return;
    pausedRef.current = bPaused;
    if (!bPaused) setState(stateRef.current);
    replanRef.current(bPaused ? undefined : N_AFTER_ATTEMPT_MS);
  }, []);

  /** The own leaving: from here on answers are ignored (the screen closes whatever the server says). */
  const leaveWith = useCallback(
    (build: (base: RoomRequestBase) => Req) => {
      leftRef.current = true;
      return act(build);
    },
    [act],
  );

  const rejoin = useCallback(
    async () => handle(await callRef.current({ action: "join", pid: identity.pid, token: identity.token, code: initial.code, name: identity.name })),
    [identity.pid, identity.token, identity.name, initial.code, handle],
  );

  return { state, problem, setPaused, act, leaveWith, rejoin };
}
