"use client";
import { useEffect } from "react";
import { setFriendsView } from "@/lib/friends/timerLink";
import type { AskKind } from "@/lib/friends/protocol";

/** While a room is on the screen, friends see it and can join (if they may see what this person does). */
export function useReportRoom(kind: AskKind, sCode: string | null): void {
  useEffect(() => {
    if (sCode === null) return;
    setFriendsView({ room: { kind, code: sCode } });
    return () => setFriendsView({ room: null });
  }, [kind, sCode]);
}
