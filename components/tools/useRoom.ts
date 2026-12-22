"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { lastRoundOf, mergeRoomState, type RoomCallResult, type RoomIdentityBase, type RoomProblem, type RoomResponse, type RoomStateBase } from "@/lib/rooms/client";

/** Polling interval (the server is polled; 30 requests a minute per device). */
const N_ROOM_POLL_MS = 2000;
const N_POLL_MAX_MS = 15_000;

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
 * A joined room of a rooms tool (Manchester Prestige, Cube Battle): polls every 2 s while the page is
 * visible (at once when it becomes visible again, backing off on errors) and applies every answer. While
 * an attempt runs (`setPaused(true)`) answers are kept and shown only after the stop: no React work during
 * a solve. `act` sends an action built from the request base and the current state.
 */
export function useRoom<S extends RoomStateBase, Req>(
  call: (request: Req | RoomPoll | RoomJoin) => Promise<RoomCallResult<RoomResponse<S>>>,
  identity: RoomIdentityBase,
  initial: S,
  onGone: (problem: RoomProblem) => void,
) {
  const stateRef = useRef<S>(initial);
  const [state, setState] = useState<S>(initial);
  const [problem, setProblem] = useState<RoomProblem | null>(null);
  const pausedRef = useRef(false);
  const leftRef = useRef(false);
  const onGoneRef = useRef(onGone);
  const callRef = useRef(call);
  useEffect(() => {
    onGoneRef.current = onGone;
    callRef.current = call;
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
    stateRef.current = mergeRoomState(stateRef.current, result.response) ?? stateRef.current;
    if (!pausedRef.current) setState(stateRef.current);
    return true;
  }, []);

  const act = useCallback(
    async (build: (base: RoomRequestBase, current: S) => Req | RoomPoll): Promise<boolean> => {
      const base = { pid: identity.pid, token: identity.token, code: initial.code, nSinceRound: lastRoundOf(stateRef.current), nVersion: stateRef.current.nVersion };
      return handle(await callRef.current(build(base, stateRef.current)));
    },
    [identity.pid, identity.token, initial.code, handle],
  );

  useEffect(() => {
    let nTimeout: number | null = null;
    let bStopped = false;
    let bBusy = false;
    let nFails = 0;
    const schedule = (nMs: number) => {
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
      schedule(bOk ? N_ROOM_POLL_MS : Math.min(N_POLL_MAX_MS, N_ROOM_POLL_MS * 2 ** nFails));
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible") schedule(0);
    };
    schedule(N_ROOM_POLL_MS);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      bStopped = true;
      if (nTimeout !== null) window.clearTimeout(nTimeout);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [act]);

  const setPaused = useCallback((bPaused: boolean) => {
    pausedRef.current = bPaused;
    if (!bPaused) setState(stateRef.current);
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
