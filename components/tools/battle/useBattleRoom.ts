"use client";
import { useRoom } from "@/components/tools/useRoom";
import { callBattle, type CbIdentity } from "@/lib/battle/client";
import type { CbRoomState } from "@/lib/battle/protocol";
import type { RoomProblem } from "@/lib/rooms/client";
import type { EventId } from "@/lib/scramble/events";
import type { CbMode } from "@/lib/battle/rules";

/** A joined Cube Battle room (polling and pause as in every rooms tool) and its actions. */
export function useBattleRoom(identity: CbIdentity, initial: CbRoomState, onGone: (problem: RoomProblem) => void) {
  const room = useRoom(callBattle, identity, initial, onGone);
  const { act, leaveWith } = room;
  return {
    ...room,
    submit: (nMs: number) => act((base, state) => ({ action: "submit", ...base, nRound: state.nRound, ms: nMs })),
    sendScramble: (nRound: number, event: EventId, sScramble: string) => act((base) => ({ action: "scramble", ...base, nRound, event, scramble: sScramble })),
    setEvent: (event: EventId) => act((base) => ({ action: "event", ...base, event })),
    setMode: (mode: CbMode) => act((base) => ({ action: "mode", ...base, mode })),
    kick: (sTarget: string) => act((base) => ({ action: "leave", ...base, target: sTarget })),
    leave: () => leaveWith((base) => ({ action: "leave", ...base })),
  };
}
