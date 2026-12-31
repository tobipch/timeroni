"use client";
import { useCallback, useEffect, useRef } from "react";
import { useRoom, type RoomRequestBase } from "@/components/tools/useRoom";
import { callPlay, newPlayId, type PlayIdentity, type PlayState } from "@/lib/play/client";
import type { Base, Fair } from "@/lib/play/game";
import type { PgRequest } from "@/lib/play/protocol";
import type { RoomProblem } from "@/lib/rooms/client";
import type { EventId } from "@/lib/scramble/events";

type Distribute<T, K extends string> = T extends unknown ? Omit<T, K> : never;
/** An action without what every request carries. */
export type PlayAction = Distribute<Exclude<PgRequest, { action: "create" | "join" | "rooms" | "poll" }>, keyof RoomRequestBase>;

const N_RETRY_MS = 3000;
/** About a minute without a connection; after that the round is over anyway. The solve itself is in the session. */
const N_TRIES = 20;

/** Something moves without the player: the others' results, a race about to start. */
const isWaiting = (sPid: string) => (state: PlayState) => {
  const { game } = state;
  if (!game || game.st === "end") return false;
  return game.st !== "solve" || game.cur.scramble === null || game.aDone.includes(sPid);
};

/**
 * A joined Playground or Battle royale room (polling and pause as in every rooms tool). `send` keeps the order of the
 * actions and tries again while there is no connection: a solve goes without a "Send" button, so nobody would notice.
 */
export function usePlayRoom(identity: PlayIdentity, initial: PlayState, onGone: (problem: RoomProblem) => void) {
  /** The server refused the last action as such: sending it again would not help. */
  const refusedRef = useRef(false);
  const call = async (request: PgRequest) => {
    const result = await callPlay(request);
    if (request.action !== "poll" && request.action !== "live") refusedRef.current = !result.bOk && result.code === "invalid";
    return result;
  };
  const room = useRoom<PlayState, PgRequest>(call, identity, initial, onGone, isWaiting(identity.pid));
  const { act, leaveWith } = room;
  const queueRef = useRef<{ action: PlayAction; nTries: number }[]>([]);
  const busyRef = useRef(false);
  const goneRef = useRef(false);
  useEffect(() => {
    goneRef.current = false;
    return () => {
      goneRef.current = true;
    };
  }, []);

  const drain = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    for (;;) {
      const first = queueRef.current[0];
      if (!first || goneRef.current) break;
      const bOk = await act((base) => ({ ...first.action, ...base }) as PgRequest);
      first.nTries++;
      if (bOk || refusedRef.current || first.nTries >= N_TRIES) queueRef.current.shift();
      else await new Promise((resolve) => setTimeout(resolve, N_RETRY_MS));
    }
    busyRef.current = false;
  }, [act]);

  const send = useCallback(
    (action: PlayAction) => {
      queueRef.current.push({ action, nTries: 0 });
      void drain();
    },
    [drain],
  );
  /** Only now or never (the own timer started): not worth a second try. */
  const sendOnce = useCallback((action: PlayAction) => act((base) => ({ ...action, ...base }) as PgRequest), [act]);

  return {
    ...room,
    send,
    sendOnce,
    say: (text: string) => send({ action: "say", id: newPlayId(), text }),
    race: (options: { event: EventId; fair: Fair; n: 0 | 1 | 3 | 5; base: Base | null; asked: string[] }) => send({ action: "race", ...options }),
    leave: () => leaveWith((base) => ({ action: "leave", ...base })),
  };
}
