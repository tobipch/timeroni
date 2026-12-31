"use client";
import { useCallback, useEffect, useRef } from "react";
import { useEventHistory } from "@/components/tools/play/useEventHistory";
import type { PlayAction } from "@/components/tools/play/usePlayRoom";
import { useData } from "@/lib/data/client";
import type { Session, Solve } from "@/lib/db/schema";
import type { PbClaim } from "@/lib/play/history";
import { claimsOf, isMisstart, withOwnSolve, type OwnHistory } from "@/lib/play/ownSolves";
import { N_LOG_MAX } from "@/lib/play/protocol";
import { isOfficialScramble } from "@/lib/records/records";
import { A_TIMED_EVENTS, type EventId } from "@/lib/scramble/events";
import type { Penalty } from "@/lib/timer/time";

/** Somebody else's scramble on the own timer ("Try this scramble"). */
export interface Dare {
  pid: string;
  id: string;
  sScramble: string;
}

/** A solve the room knows. */
interface Told {
  id: string;
  sSessionId: string;
  nTimeMs: number;
  penalty: Penalty;
  /** A scramble as in a competition; others are shown, but never a PB. */
  bCounts: boolean;
  bMisstart: boolean;
  before: OwnHistory | null;
}

/** A switch of the session is told once it has settled (paging through sessions is not news). */
const N_SETTLE_MS = 2500;

/** What the others see for a session; null = nothing with a time (FMC, MultiBLD, Timer Only). */
export function roomEvent(session: Session | null): EventId | null {
  if (!session || session.type === "timeronly") return null;
  return A_TIMED_EVENTS.find((e) => e.id === session.event)?.id ?? null;
}

/**
 * Tells the room about the solves of the timer screen: each new one with the PBs it sets, and what changes afterwards
 * (penalty, resumed time, deleted) wherever it was changed. `nVersion`: other solves were added (a race), read again.
 */
export function useTimerSolves(send: (action: PlayAction) => void, takeDare: (sScramble: string) => Dare | null, nVersion: number): (solve: Solve) => void {
  const data = useData();
  const session = data.activeSession;
  const event = roomEvent(session);
  const sSessionId = session?.id;
  const loaded = useEventHistory(event, { sSessionId }, nVersion);
  const ownRef = useRef<OwnHistory | null>(null);
  const toldRef = useRef<Told[]>([]);
  /** The event the room has for this person; undefined = not said yet. */
  const eventRef = useRef<EventId | null | undefined>(undefined);

  useEffect(() => {
    ownRef.current = loaded;
    if (!loaded) toldRef.current = [];
  }, [loaded]);

  const sayEvent = useCallback(
    (next: EventId | null) => {
      const own = ownRef.current;
      eventRef.current = next;
      send({ action: "event", event: next, best: own?.event === next ? own.history.bests.single : null });
    },
    [send],
  );
  const bLoaded = loaded !== null;
  useEffect(() => {
    if (!sSessionId || (event !== null && !bLoaded)) return;
    const nTimeout = window.setTimeout(() => sayEvent(event), eventRef.current === undefined ? 0 : N_SETTLE_MS);
    return () => window.clearTimeout(nTimeout);
  }, [event, sSessionId, bLoaded, sayEvent]);

  /** Judges a solve from what was known before it, and keeps what is known after it. */
  const judge = (told: Told): PbClaim[] => {
    told.before = ownRef.current;
    if (!told.bCounts || !told.before) return [];
    const pbs = claimsOf(told.before, told.nTimeMs, told.penalty, told.bMisstart);
    ownRef.current = withOwnSolve(told.before, told.nTimeMs, told.penalty, told.bMisstart);
    return pbs;
  };

  // Changed or deleted afterwards: judged again from there on (the later ones keep what they were told as).
  useEffect(() => {
    if (data.status !== "ready" || !data.bSolvesComplete) return;
    const aTold = toldRef.current;
    for (let i = 0; i < aTold.length; i++) {
      const told = aTold[i];
      if (!told || told.sSessionId !== sSessionId) continue;
      const now = data.solves.find((s) => s.id === told.id) ?? data.pending.find((s) => s.id === told.id && !s.deleted);
      if (now && now.penalty === told.penalty && now.timeMs === told.nTimeMs) continue;
      const bTime = now !== undefined && now.timeMs !== told.nTimeMs;
      if (!now || bTime) send({ action: "unsolve", id: told.id });
      ownRef.current = told.before;
      if (now) {
        told.nTimeMs = now.timeMs;
        told.penalty = now.penalty;
        const pbs = judge(told);
        const { id } = told;
        send(bTime ? { action: "solve", id, event: now.event as EventId, scramble: now.scramble, ms: now.timeMs, pen: now.penalty, pbs } : { action: "penalty", id, pen: now.penalty, pbs });
      } else aTold.splice(i, 1);
      for (const later of aTold.slice(now ? i + 1 : i)) judge(later);
      if (!now) i--;
      if (eventRef.current) sayEvent(eventRef.current);
    }
  }, [data, sSessionId, send, sayEvent]);

  return (solve) => {
    const solveEvent = A_TIMED_EVENTS.find((e) => e.id === solve.event)?.id;
    if (!solveEvent || solve.multi || !solve.scramble) return;
    if (eventRef.current !== solveEvent) sayEvent(solveEvent);
    const own = ownRef.current?.event === solveEvent ? ownRef.current : null;
    const bCounts = isOfficialScramble(solve) && own !== null;
    const told: Told = { id: solve.id, sSessionId: solve.sessionId, nTimeMs: solve.timeMs, penalty: solve.penalty, bCounts, bMisstart: own !== null && isMisstart(own, solve.timeMs, solve.penalty), before: null };
    const pbs = judge(told);
    toldRef.current = [...toldRef.current, told].slice(-N_LOG_MAX);
    const dare = takeDare(solve.scramble);
    send({ action: "solve", id: solve.id, event: solveEvent, scramble: solve.scramble, ms: solve.timeMs, pen: solve.penalty, pbs, ...(dare ? { dare: { pid: dare.pid, id: dare.id } } : {}) });
  };
}
