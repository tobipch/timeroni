"use client";
import { useRoom } from "@/components/tools/useRoom";
import { callBattle, type CbIdentity } from "@/lib/battle/client";
import type { CbRoomState } from "@/lib/battle/protocol";
import type { RoomProblem } from "@/lib/rooms/client";
import type { EventId } from "@/lib/scramble/events";
import type { CbMode } from "@/lib/battle/rules";
import { openMatchOf, type CupDraw, type CupWins } from "@/lib/battle/tournament";

/** Other devices send the scramble only if the first player's did not arrive by then. */
export const N_SCRAMBLE_BACKUP_MS = 3000;

interface CupAt {
  nId: number;
  nCupRound: number;
  nIndex: number;
  nSolve: number;
}

/** A joined Cube Battle room (polling and pause as in every rooms tool) and its actions. */
export function useBattleRoom(identity: CbIdentity, initial: CbRoomState, onGone: (problem: RoomProblem) => void) {
  const room = useRoom(callBattle, identity, initial, onGone, (state) =>
    // Tournament: the own time is in, the other one's is awaited.
    state.mode === "cup" ? state.cup !== null && (openMatchOf(state.cup, identity.pid)?.match.nMyMs ?? null) !== null : state.nMyMs !== null,
  );
  const { act, leaveWith } = room;
  return {
    ...room,
    submit: (nMs: number) => act((base, state) => ({ action: "submit", ...base, nRound: state.nRound, ms: nMs })),
    sendScramble: (nRound: number, event: EventId, sScramble: string) => act((base) => ({ action: "scramble", ...base, nRound, event, scramble: sScramble })),
    setEvent: (event: EventId) => act((base) => ({ action: "event", ...base, event })),
    setMode: (mode: CbMode) => act((base) => ({ action: "mode", ...base, mode })),
    sendAverage: (event: EventId, nMs: number) => act((base) => ({ action: "cupAverage", ...base, event, ms: nMs })),
    startCup: (nTo: CupWins, draw: CupDraw) => act((base) => ({ action: "cupStart", ...base, nTo, draw })),
    sendCupScramble: (at: CupAt, sScramble: string) => act((base) => ({ action: "cupScramble", ...base, ...at, scramble: sScramble })),
    submitCup: (at: CupAt, nMs: number) => act((base) => ({ action: "cupSubmit", ...base, ...at, ms: nMs })),
    endCup: (nId: number) => act((base) => ({ action: "cupEnd", ...base, nId })),
    kick: (sTarget: string) => act((base) => ({ action: "leave", ...base, target: sTarget })),
    leave: () => leaveWith((base) => ({ action: "leave", ...base })),
  };
}

export type BattleActions = ReturnType<typeof useBattleRoom>;
