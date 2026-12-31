"use client";
import { useEffect, useRef, useState } from "react";
import type { RoomResult } from "@/components/tools/RoomTimer";
import type { useSaveToSession } from "@/components/tools/SaveToSession";
import { getDataStore } from "@/lib/data/client";
import type { Solve } from "@/lib/db/schema";
import { newPlayId } from "@/lib/play/client";
import { pbClaims, withSolve, type PbClaim } from "@/lib/play/history";
import type { PgGame } from "@/lib/play/protocol";
import type { EventId } from "@/lib/scramble/events";
import { effectiveMs } from "@/lib/stats/average";
import { isLikelyMisstart } from "@/lib/stats/misstart";
import type { Penalty } from "@/lib/timer/time";
import { useEventHistory, type OwnHistory } from "./useEventHistory";
import type { PlayAction } from "./usePlayRoom";

/** Whose scramble it was ("Try this scramble"). */
export interface Dare {
  pid: string;
  id: string;
  name: string;
  sResult: string;
  sScramble: string;
}

export interface OwnSolve {
  id: string;
  event: EventId;
  nTimeMs: number;
  penalty: Penalty;
  /** "3-2": the round of a game it was solved in; null = an own solve. */
  sRound: string | null;
  pbs: PbClaim[];
  /** Far too fast to be real (a false start): not told to the others as a PB. */
  bMisstart: boolean;
  /** What was known before it: a changed penalty is judged from there. */
  before: OwnHistory | null;
}

export const roundKey = (game: Pick<PgGame, "nId" | "nRound">): string => `${game.nId}-${game.nRound}`;

/** Enough of a solve for the false start check. */
const asSolve = (event: EventId, nMs: number, i: number): Solve => ({ id: String(i), sessionId: "", timeMs: Number.isFinite(nMs) ? nMs : 0, penalty: Number.isFinite(nMs) ? "none" : "dnf", scramble: "", event, createdAt: 0, updatedAt: 0, deleted: false });

/**
 * The player's own solves in a room: each one goes to the own session and to the room at once, with the PBs it sets
 * (compared with every solve of the event on this device). The penalty of the newest one can still be changed.
 */
export function usePlaySolves(event: EventId | null, save: ReturnType<typeof useSaveToSession>["save"], send: (action: PlayAction) => void) {
  const loaded = useEventHistory(event);
  /** The loaded history with the solves of this visit. */
  const ownRef = useRef<OwnHistory | null>(null);
  useEffect(() => {
    ownRef.current = loaded;
  }, [loaded]);
  const [last, setLast] = useState<OwnSolve | null>(null);
  const savedRef = useRef<{ id: string; pSaved: Promise<Solve | null> } | null>(null);

  const claims = (before: OwnHistory | null, nTimeMs: number, penalty: Penalty, bMisstart: boolean): PbClaim[] =>
    before && !bMisstart ? pbClaims(before.history.bests, before.history.nSolves, before.aTail, effectiveMs({ timeMs: nTimeMs, penalty })) : [];
  const remember = (before: OwnHistory | null, nTimeMs: number, penalty: Penalty, bMisstart: boolean) => {
    if (!before) return;
    const nValue = effectiveMs({ timeMs: nTimeMs, penalty });
    ownRef.current = { ...before, history: bMisstart ? before.history : withSolve(before.history, before.aTail, nValue), aTail: [...before.aTail, nValue].slice(-12) };
  };

  const add = (solveEvent: EventId, sScramble: string, { nTimeMs, penalty }: RoomResult, where: { game: PgGame; sNext: string | undefined } | null, dare: Dare | null): void => {
    const own = ownRef.current;
    const before = own?.event === solveEvent ? own : null;
    const bMisstart = before !== null && isLikelyMisstart([{ ...asSolve(solveEvent, nTimeMs, 0), penalty }, ...before.aTail.map((n, i) => asSolve(solveEvent, n, i + 1)).reverse()]);
    const pbs = claims(before, nTimeMs, penalty, bMisstart);
    remember(before, nTimeMs, penalty, bMisstart);
    const id = newPlayId();
    savedRef.current = { id, pSaved: save(solveEvent, { timeMs: nTimeMs, penalty, scramble: sScramble }) };
    setLast({ id, event: solveEvent, nTimeMs, penalty, sRound: where ? roundKey(where.game) : null, pbs, bMisstart, before });
    send({
      action: "solve",
      id,
      event: solveEvent,
      scramble: sScramble,
      ms: nTimeMs,
      pen: penalty,
      pbs,
      ...(dare ? { dare: { pid: dare.pid, id: dare.id } } : {}),
      ...(where ? { game: { nId: where.game.nId, nRound: where.game.nRound, next: where.sNext } } : {}),
    });
  };

  const fix = (penalty: Penalty): void => {
    if (!last || last.penalty === penalty) return;
    const pbs = claims(last.before, last.nTimeMs, penalty, last.bMisstart);
    remember(last.before, last.nTimeMs, penalty, last.bMisstart);
    setLast({ ...last, penalty, pbs });
    send({ action: "penalty", id: last.id, pen: penalty, pbs });
    const saved = savedRef.current;
    if (saved?.id !== last.id) return;
    // After the solve itself is written.
    void saved.pSaved
      .then((solve) => (solve ? getDataStore().setPenalty(solve.id, penalty, solve) : false))
      .catch((cause: unknown) => getDataStore().logError("Playground penalty", String(cause)));
  };

  return { last, add, fix, nBest: loaded ? loaded.history.bests.single : null, bLoaded: loaded !== null };
}
