"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { callFriends, type FriendsProblem } from "@/lib/friends/client";
import { cleanDoing, type Doing, type FriendPrefs, type FriendsRequest, type FriendsState } from "@/lib/friends/protocol";
import { isHidden, lastEntry, mergeFriends, N_QUIET_MS, pollMs, type FriendsNow } from "@/lib/friends/view";
import { noteInput, quietMs, watchInput } from "@/lib/platform/lastInput";

type Distribute<T, K extends string> = T extends unknown ? Omit<T, K> : never;
/** An action without what every request carries. */
export type FriendsAction = Distribute<FriendsRequest, "nSince" | "doing" | "bRunning" | "bWatch">;

const N_RETRY_MS = 5000;
const N_TRIES = 20;
const N_BACKOFF_MAX_MS = 120_000;
/** Who is looked at, who is a friend and what is hidden changes what the feed shows: it is read again. */
const A_FRESH_FEED: readonly FriendsAction["action"][] = ["add", "accept", "remove", "blind", "prefs"];

/**
 * The friends of the signed-in person: one request every few seconds to minutes (lib/friends/view.ts pollMs) that says
 * what the own timer does and brings what the others do. While the own timer is in use (`setPaused`) answers are kept:
 * no React work during a solve.
 */
export function useFriends(getDoing: () => Doing, bRunning: () => boolean) {
  const nowRef = useRef<FriendsNow | null>(null);
  const [now, setNow] = useState<FriendsNow | null>(null);
  const [problem, setProblem] = useState<FriendsProblem | null>(null);
  const pausedRef = useRef(false);
  const watchingRef = useRef(false);
  const goneRef = useRef(false);
  /** What the server knows of the own timer. */
  const toldRef = useRef("");
  /** Plans the next request: after nMs, else when it is due from now on. */
  const replanRef = useRef<(nMs?: number) => void>(() => undefined);
  const queueRef = useRef<{ action: FriendsAction; nTries: number }[]>([]);
  const doingRef = useRef(getDoing);
  const runningRef = useRef(bRunning);
  useEffect(() => {
    doingRef.current = getDoing;
    runningRef.current = bRunning;
  });

  const show = useCallback(() => {
    if (!pausedRef.current) setNow(nowRef.current);
  }, []);

  /** One request; what the own timer does goes along unless it is hidden or the same as before. */
  const request = useCallback(
    async (action: FriendsAction): Promise<{ bOk: true; state: FriendsState } | { bOk: false; code: FriendsProblem }> => {
      const prefs = action.action === "prefs" ? action.prefs : (nowRef.current?.prefs ?? null);
      const bHidden = isHidden(prefs, Date.now()) || !prefs?.bOnline;
      const doing = cleanDoing(doingRef.current());
      const sDoing = bHidden ? "" : JSON.stringify(doing);
      const bFresh = A_FRESH_FEED.includes(action.action);
      const result = await callFriends({
        ...action,
        nSince: nowRef.current && !bFresh ? lastEntry(nowRef.current) : 0,
        ...(!bHidden && sDoing !== toldRef.current ? { doing } : {}),
        bRunning: !bHidden && runningRef.current(),
        bWatch: watchingRef.current && quietMs() < N_QUIET_MS,
      } as FriendsRequest);
      if (goneRef.current) return { bOk: false, code: "offline" };
      if (result.bOk) {
        toldRef.current = sDoing;
        const old = nowRef.current;
        // An answer from before a change of the own settings that is still on its way.
        const waiting = queueRef.current.findLast((q) => q.action.action === "prefs" && q.action !== action)?.action;
        const state = waiting?.action === "prefs" ? { ...result.state, prefs: waiting.prefs } : result.state;
        nowRef.current = mergeFriends(bFresh && old ? { ...old, feed: [] } : old, state, Date.now());
        show();
      }
      if (!pausedRef.current) setProblem(result.bOk || result.code === "invalid" || result.code === "full" || result.code === "gone" ? null : result.code);
      return result;
    },
    [show],
  );

  useEffect(() => {
    goneRef.current = false;
    let nTimeout = 0;
    let bBusy = false;
    let nFails = 0;
    /** Something to tell came up while a request was on its way. */
    let nNext: number | null = null;
    const plan = (nMs: number) => {
      window.clearTimeout(nTimeout);
      nTimeout = window.setTimeout(() => void tick(), nMs);
    };
    const normal = () => pollMs(nowRef.current, { bWatching: watchingRef.current, bRunning: runningRef.current(), nQuietMs: quietMs() });
    async function tick() {
      if (bBusy || goneRef.current || document.visibilityState === "hidden") return;
      bBusy = true;
      const { bOk } = await request({ action: "poll" });
      bBusy = false;
      if (goneRef.current) return;
      nFails = bOk ? 0 : nFails + 1;
      plan(bOk ? (nNext ?? normal()) : Math.min(N_BACKOFF_MAX_MS, N_RETRY_MS * 2 ** nFails));
      nNext = null;
    }
    replanRef.current = (nMs) => {
      if (bBusy) nNext = nMs ?? nNext;
      else if (nFails === 0 || nMs === 0) plan(nMs ?? Math.max(0, (nowRef.current?.nAnsweredAt ?? 0) + normal() - Date.now()));
    };
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      noteInput();
      plan(0);
    };
    // Somebody is back at a page that was left alone.
    let nQuietBefore = 0;
    const unwatch = watchInput(() => {
      const bBack = Date.now() - nQuietBefore >= N_QUIET_MS;
      nQuietBefore = Date.now();
      if (bBack) replanRef.current();
    });
    nQuietBefore = Date.now();
    plan(0);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      goneRef.current = true;
      window.clearTimeout(nTimeout);
      unwatch();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [request]);

  const drainingRef = useRef(false);
  /** In order, and again while there is no connection: nobody waits for the answer. */
  const send = useCallback(
    (action: FriendsAction) => {
      queueRef.current.push({ action, nTries: 0 });
      if (drainingRef.current) return;
      drainingRef.current = true;
      void (async () => {
        for (let first = queueRef.current[0]; first && !goneRef.current; first = queueRef.current[0]) {
          const result = await request(first.action);
          first.nTries++;
          if (result.bOk || result.code === "invalid" || result.code === "full" || result.code === "signin" || first.nTries >= N_TRIES) queueRef.current.shift();
          else await new Promise((resolve) => setTimeout(resolve, N_RETRY_MS));
        }
        drainingRef.current = false;
        replanRef.current();
      })();
    },
    [request],
  );

  /** Shown at once, so switches follow the finger. */
  const setPrefs = useCallback(
    (prefs: FriendPrefs) => {
      if (nowRef.current) nowRef.current = { ...nowRef.current, prefs };
      show();
      send({ action: "prefs", prefs });
    },
    [send, show],
  );

  const setPaused = useCallback(
    (bPaused: boolean) => {
      if (pausedRef.current === bPaused) return;
      pausedRef.current = bPaused;
      show();
    },
    [show],
  );
  /** The menu is open: quicker, and the newest right away. */
  const setWatching = useCallback((bWatching: boolean) => {
    if (watchingRef.current === bWatching) return;
    watchingRef.current = bWatching;
    replanRef.current(bWatching ? 0 : undefined);
  }, []);
  /**
   * The own timer started or ended, or there is a new time (after nMs). Told at once when a friend looks at their menu
   * right now; otherwise it goes along with the next request, which is rare during an attempt.
   */
  const tellNow = useCallback((nMs: number) => {
    noteInput();
    replanRef.current(nowRef.current?.bWatched ? nMs : undefined);
  }, []);

  return { now, problem, request, send, setPrefs, setPaused, setWatching, tellNow };
}
export type FriendsHook = ReturnType<typeof useFriends>;
