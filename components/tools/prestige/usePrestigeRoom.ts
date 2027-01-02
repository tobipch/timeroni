"use client";
import { useRoom } from "@/components/tools/useRoom";
import { callPrestige, type MpIdentity } from "@/lib/prestige/client";
import type { MpRoomState } from "@/lib/prestige/protocol";
import type { MpLevel, SecretStory } from "@/lib/prestige/story";
import type { RoomProblem } from "@/lib/rooms/client";
import type { EventId } from "@/lib/scramble/events";

/** A joined Manchester Prestige room (polling and pause as in every rooms tool) and its actions. */
export function usePrestigeRoom(identity: MpIdentity, initial: MpRoomState, onGone: (problem: RoomProblem) => void) {
  const room = useRoom(callPrestige, identity, initial, onGone);
  const { act, leaveWith } = room;
  return {
    ...room,
    submit: (nMs: number) => act((base, state) => ({ action: "submit", ...base, nRound: state.nRound, ms: nMs })),
    kick: (sTarget: string) => act((base) => ({ action: "leave", ...base, target: sTarget })),
    leave: () => leaveWith((base) => ({ action: "leave", ...base })),
    setStory: (bOn: boolean, level?: MpLevel, secret?: SecretStory) => act((base) => ({ action: "story", ...base, bOn, level, secret })),
    switchEvent: (event: EventId) => act((base) => ({ action: "event", ...base, event })),
    answerSpirit: (bUp: boolean) => act((base) => ({ action: "spirit", ...base, bUp })),
  };
}
