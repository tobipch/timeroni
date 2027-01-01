"use client";
import { useEffect, useRef, useState } from "react";
import type { RoomResult } from "@/components/tools/RoomTimer";
import type { useSaveToSession } from "@/components/tools/SaveToSession";
import { getDataStore } from "@/lib/data/client";
import type { SaveTool } from "@/lib/data/saveTimes";
import type { Solve } from "@/lib/db/schema";
import { tellPbs } from "@/lib/friends/timerLink";
import { newPlayId } from "@/lib/play/client";
import type { PbClaim } from "@/lib/play/history";
import { claimsOf, isMisstart, withOwnSolve, type OwnHistory } from "@/lib/play/ownSolves";
import type { PgGame } from "@/lib/play/protocol";
import type { EventId } from "@/lib/scramble/events";
import type { Penalty } from "@/lib/timer/time";
import { useEventHistory } from "./useEventHistory";
import type { PlayAction } from "./usePlayRoom";

interface OwnSolve {
  id: string;
  event: EventId;
  nTimeMs: number;
  penalty: Penalty;
  /** "3-2": the round it was solved in. */
  sRound: string;
  pbs: PbClaim[];
  /** Far too fast to be real (a false start): not told to the others as a PB. */
  bMisstart: boolean;
  /** What was known before it: a changed penalty is judged from there. */
  before: OwnHistory | null;
}

export const roundKey = (game: Pick<PgGame, "nId" | "nRound">): string => `${game.nId}-${game.nRound}`;

/**
 * The player's own solves in a race or a royale: each one goes to the own session, to the room and its PBs to the friends
 * (compared with every solve of the event on this device). The penalty of the newest one can still be changed.
 */
export function usePlaySolves(event: EventId | null, tool: SaveTool, save: ReturnType<typeof useSaveToSession>["save"], send: (action: PlayAction) => void) {
  const loaded = useEventHistory(event, { tool });
  /** The loaded history with the solves of this visit. */
  const ownRef = useRef<OwnHistory | null>(null);
  useEffect(() => {
    ownRef.current = loaded;
  }, [loaded]);
  const [last, setLast] = useState<OwnSolve | null>(null);
  const savedRef = useRef<{ id: string; pSaved: Promise<Solve | null> } | null>(null);

  const remember = (before: OwnHistory | null, nTimeMs: number, penalty: Penalty, bMisstart: boolean) => {
    if (before) ownRef.current = withOwnSolve(before, nTimeMs, penalty, bMisstart);
  };

  const add = (solveEvent: EventId, sScramble: string, { nTimeMs, penalty }: RoomResult, where: { game: PgGame; sNext: string | undefined }): void => {
    const own = ownRef.current;
    const before = own?.event === solveEvent ? own : null;
    const bMisstart = before !== null && isMisstart(before, nTimeMs, penalty);
    const pbs = claimsOf(before, nTimeMs, penalty, bMisstart);
    remember(before, nTimeMs, penalty, bMisstart);
    const id = newPlayId();
    savedRef.current = { id, pSaved: save(solveEvent, { timeMs: nTimeMs, penalty, scramble: sScramble }) };
    setLast({ id, event: solveEvent, nTimeMs, penalty, sRound: roundKey(where.game), pbs, bMisstart, before });
    if (pbs.length > 0) tellPbs(id, solveEvent, pbs);
    send({
      action: "solve",
      id,
      event: solveEvent,
      scramble: sScramble,
      ms: nTimeMs,
      pen: penalty,
      pbs,
      game: { nId: where.game.nId, nRound: where.game.nRound, next: where.sNext },
    });
  };

  const fix = (penalty: Penalty): void => {
    if (!last || last.penalty === penalty) return;
    const pbs = claimsOf(last.before, last.nTimeMs, penalty, last.bMisstart);
    remember(last.before, last.nTimeMs, penalty, last.bMisstart);
    setLast({ ...last, penalty, pbs });
    send({ action: "penalty", id: last.id, pen: penalty, pbs });
    if (pbs.length > 0 || last.pbs.length > 0) tellPbs(last.id, last.event, pbs);
    const saved = savedRef.current;
    if (saved?.id !== last.id) return;
    // After the solve itself is written.
    void saved.pSaved
      .then((solve) => (solve ? getDataStore().setPenalty(solve.id, penalty, solve) : false))
      .catch((cause: unknown) => getDataStore().logError("Race penalty", String(cause)));
  };

  return { last, add, fix };
}
