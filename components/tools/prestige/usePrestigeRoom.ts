"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { callPrestige, lastRoundOf, mergeState, type MpCallResult, type MpIdentity } from "@/lib/prestige/client";
import type { MpErrorCode, MpRoomState } from "@/lib/prestige/protocol";
import type { MpLevel } from "@/lib/prestige/story";

/** Polling interval (variant A: the server is polled; 30 requests a minute per device). */
export const N_POLL_MS = 2000;
const N_POLL_MAX_MS = 15_000;

export type MpProblem = MpErrorCode | "offline";

/**
 * A joined room: polls every 2 s while the page is visible (at once when it becomes visible again),
 * applies every answer and offers the actions. While an attempt runs (`setPaused(true)`) answers are
 * kept and shown only after the stop: no React work during a solve.
 */
export function usePrestigeRoom(identity: MpIdentity, initial: MpRoomState, onGone: (problem: MpProblem) => void) {
  const stateRef = useRef<MpRoomState>(initial);
  const [state, setState] = useState<MpRoomState>(initial);
  const [problem, setProblem] = useState<MpProblem | null>(null);
  const pausedRef = useRef(false);
  const onGoneRef = useRef(onGone);
  useEffect(() => {
    onGoneRef.current = onGone;
  });

  const handle = useCallback((result: MpCallResult): boolean => {
    if (!result.bOk) {
      if (result.code === "room" || result.code === "auth") onGoneRef.current(result.code);
      else setProblem(result.code);
      return false;
    }
    setProblem(null);
    stateRef.current = mergeState(stateRef.current, result.response) ?? stateRef.current;
    if (!pausedRef.current) setState(stateRef.current);
    return true;
  }, []);

  const base = useCallback(() => ({ pid: identity.pid, token: identity.token, code: initial.code, nSinceRound: lastRoundOf(stateRef.current), nVersion: stateRef.current.nVersion }), [identity, initial.code]);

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
      if (bStopped || bBusy) return;
      if (document.visibilityState === "hidden") return;
      bBusy = true;
      const bOk = handle(await callPrestige({ action: "poll", ...base() }));
      bBusy = false;
      if (bStopped) return;
      nFails = bOk ? 0 : nFails + 1;
      schedule(bOk ? N_POLL_MS : Math.min(N_POLL_MAX_MS, N_POLL_MS * 2 ** nFails));
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible") schedule(0);
    };
    schedule(N_POLL_MS);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      bStopped = true;
      if (nTimeout !== null) window.clearTimeout(nTimeout);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [base, handle]);

  const setPaused = useCallback((bPaused: boolean) => {
    pausedRef.current = bPaused;
    if (!bPaused) setState(stateRef.current);
  }, []);

  const submit = useCallback(async (nMs: number) => handle(await callPrestige({ action: "submit", ...base(), nRound: stateRef.current.nRound, ms: nMs })), [base, handle]);
  const kick = useCallback(async (sTarget: string) => handle(await callPrestige({ action: "leave", ...base(), target: sTarget })), [base, handle]);
  const leave = useCallback(async () => handle(await callPrestige({ action: "leave", ...base() })), [base, handle]);
  const setStory = useCallback(async (bOn: boolean, level?: MpLevel) => handle(await callPrestige({ action: "story", ...base(), bOn, level })), [base, handle]);
  const rejoin = useCallback(async () => handle(await callPrestige({ action: "join", pid: identity.pid, token: identity.token, code: initial.code, name: identity.name })), [identity, initial.code, handle]);

  return { state, problem, setPaused, submit, kick, leave, setStory, rejoin };
}
