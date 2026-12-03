"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { callBattle, lastBattleRound, mergeBattleState, type CbCallResult, type CbIdentity } from "@/lib/battle/client";
import type { CbErrorCode, CbRoomState } from "@/lib/battle/protocol";
import type { EventId } from "@/lib/scramble/events";

/** Polling interval (as Manchester Prestige: 30 requests a minute per device). */
export const N_CB_POLL_MS = 2000;
const N_POLL_MAX_MS = 15_000;

export type CbProblem = CbErrorCode | "offline";

/**
 * A joined Cube Battle room: polls every 2 s while the page is visible and offers the actions. While an
 * attempt runs (`setPaused(true)`) answers are kept and applied only after the stop.
 */
export function useBattleRoom(identity: CbIdentity, initial: CbRoomState, onGone: (problem: CbProblem) => void) {
  const stateRef = useRef<CbRoomState>(initial);
  const [state, setState] = useState<CbRoomState>(initial);
  const [problem, setProblem] = useState<CbProblem | null>(null);
  const pausedRef = useRef(false);
  const onGoneRef = useRef(onGone);
  useEffect(() => {
    onGoneRef.current = onGone;
  });

  const handle = useCallback((result: CbCallResult): boolean => {
    if (!result.bOk) {
      if (result.code === "room" || result.code === "auth") onGoneRef.current(result.code);
      else setProblem(result.code);
      return false;
    }
    setProblem(null);
    stateRef.current = mergeBattleState(stateRef.current, result.response) ?? stateRef.current;
    if (!pausedRef.current) setState(stateRef.current);
    return true;
  }, []);

  const base = useCallback(
    () => ({ pid: identity.pid, token: identity.token, code: initial.code, nSinceRound: lastBattleRound(stateRef.current), nVersion: stateRef.current.nVersion }),
    [identity.pid, identity.token, initial.code],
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
      const bOk = handle(await callBattle({ action: "poll", ...base() }));
      bBusy = false;
      if (bStopped) return;
      nFails = bOk ? 0 : nFails + 1;
      schedule(bOk ? N_CB_POLL_MS : Math.min(N_POLL_MAX_MS, N_CB_POLL_MS * 2 ** nFails));
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible") schedule(0);
    };
    schedule(N_CB_POLL_MS);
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

  const submit = useCallback(async (nMs: number) => handle(await callBattle({ action: "submit", ...base(), nRound: stateRef.current.nRound, ms: nMs })), [base, handle]);
  const sendScramble = useCallback(
    async (nRound: number, event: EventId, sScramble: string) => handle(await callBattle({ action: "scramble", ...base(), nRound, event, scramble: sScramble })),
    [base, handle],
  );
  const setEvent = useCallback(async (event: EventId) => handle(await callBattle({ action: "event", ...base(), event })), [base, handle]);
  const kick = useCallback(async (sTarget: string) => handle(await callBattle({ action: "leave", ...base(), target: sTarget })), [base, handle]);
  const leave = useCallback(async () => handle(await callBattle({ action: "leave", ...base() })), [base, handle]);
  const rejoin = useCallback(
    async () => handle(await callBattle({ action: "join", pid: identity.pid, token: identity.token, code: initial.code, name: identity.name })),
    [identity, initial.code, handle],
  );

  return { state, problem, setPaused, submit, sendScramble, setEvent, kick, leave, rejoin };
}
