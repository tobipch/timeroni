"use client";
import { useEffect, useRef } from "react";
import { useEventHistory } from "@/components/tools/play/useEventHistory";
import { useData } from "@/lib/data/client";
import type { Session, Solve } from "@/lib/db/schema";
import type { HeldPb } from "@/lib/friends/heldPbs";
import { N_TIMES_MAX, type Doing } from "@/lib/friends/protocol";
import { averagesAt, chosenAverages } from "@/lib/friends/times";
import type { PbClaim } from "@/lib/play/history";
import { claimsOf, withOwnSolve, type OwnHistory } from "@/lib/play/ownSolves";
import { isOfficialScramble } from "@/lib/records/records";
import { A_TIMED_EVENTS, type EventId } from "@/lib/scramble/events";
import { effectiveScrambleType } from "@/lib/scramble/scrambleTypes";
import type { Penalty } from "@/lib/timer/time";

/** A solve the friends were told about. */
interface Told {
  id: string;
  nCreatedAt: number;
  sSessionId: string;
  nTimeMs: number;
  penalty: Penalty;
  /** A scramble as in a competition; others are never a PB. */
  bCounts: boolean;
  before: OwnHistory | null;
  sPbs: string;
}

/** Older times say nothing about now. */
const N_FRESH_MS = 3 * 3_600_000;
const N_TOLD_MAX = 20;

/** What a session is for the others; null = nothing with a time (FMC, MultiBLD, Timer Only). */
export function timedEvent(session: Session | null): EventId | null {
  if (!session || session.type === "timeronly") return null;
  return A_TIMED_EVENTS.find((e) => e.id === session.event)?.id ?? null;
}

/** Its scramble type when it is not WCA, else ""; comp sim always has WCA scrambles. */
export const practiceType = (session: Session | null): string => (session && session.type !== "compsim" ? (effectiveScrambleType(session.event, session.scrambleType)?.id ?? "") : "");

/**
 * The solves of the timer screen: what the friends see of them (`doing`), and the PBs, also when a solve is changed or
 * deleted afterwards, wherever that happens. A PB that is still held back (`isHeld`) does not show in `doing` either. Nothing of a private session (`bPrivate`: the open one is). `nVersion`: other solves were added (a race).
 */
export function useTimerSolves(onPbs: (sId: string, event: EventId, pbs: PbClaim[], solve: HeldPb["solve"]) => void, isHeld: (sId: string) => boolean, bPrivate: boolean, nVersion: number): { onSolve: (solve: Solve) => void; doing: () => Omit<Doing, "room"> } {
  const data = useData();
  const session = data.activeSession;
  const event = bPrivate ? null : timedEvent(session);
  const sSessionId = session?.id;
  const loaded = useEventHistory(event, { sSessionId }, nVersion);
  const ownRef = useRef<OwnHistory | null>(null);
  const toldRef = useRef<Told[]>([]);
  const onPbsRef = useRef(onPbs);
  useEffect(() => {
    onPbsRef.current = onPbs;
  });
  useEffect(() => {
    ownRef.current = loaded;
    if (!loaded) toldRef.current = [];
  }, [loaded]);

  /** Judges a solve from what was known before it, keeps what is known after it, and tells what is new. */
  const judge = (told: Told, solveEvent: EventId): void => {
    told.before = ownRef.current;
    const pbs = told.bCounts && told.before ? claimsOf(told.before, told.nTimeMs, told.penalty) : [];
    if (told.bCounts && told.before) ownRef.current = withOwnSolve(told.before, told.nTimeMs, told.penalty);
    const sPbs = JSON.stringify(pbs);
    if (sPbs !== told.sPbs) onPbsRef.current(told.id, solveEvent, pbs, { sessionId: told.sSessionId, createdAt: told.nCreatedAt, timeMs: told.nTimeMs, penalty: told.penalty });
    told.sPbs = sPbs;
  };

  // Changed or deleted afterwards: judged again from there on.
  useEffect(() => {
    if (data.status !== "ready" || !data.bSolvesComplete || !event) return;
    const aTold = toldRef.current;
    for (let i = 0; i < aTold.length; i++) {
      const told = aTold[i];
      if (!told || told.sSessionId !== sSessionId) continue;
      const now = data.solves.find((s) => s.id === told.id) ?? data.pending.find((s) => s.id === told.id && !s.deleted);
      if (now && now.penalty === told.penalty && now.timeMs === told.nTimeMs) continue;
      ownRef.current = told.before;
      if (now) {
        told.nTimeMs = now.timeMs;
        told.penalty = now.penalty;
        judge(told, event);
      } else {
        if (told.sPbs !== "[]") onPbsRef.current(told.id, event, [], null);
        aTold.splice(i, 1);
      }
      for (const later of aTold.slice(now ? i + 1 : i)) judge(later, event);
      if (!now) i--;
    }
  }, [data, sSessionId, event]);

  return {
    onSolve: (solve) => {
      if (!event || solve.event !== event || solve.multi || !solve.scramble) return;
      const own = ownRef.current?.event === event ? ownRef.current : null;
      const told: Told = { id: solve.id, nCreatedAt: solve.createdAt, sSessionId: solve.sessionId, nTimeMs: solve.timeMs, penalty: solve.penalty, bCounts: isOfficialScramble(solve) && own !== null, before: null, sPbs: "[]" };
      judge(told, event);
      toldRef.current = [...toldRef.current, told].slice(-N_TOLD_MAX);
    },
    doing: () => {
      const type = event ? practiceType(session) : "";
      // Only times with the scrambles that are told: PLL times must not look like 3x3 solves, or the other way round.
      const aNewest = event ? data.solves.filter((s) => s.event === event && (s.scrambleType ?? "") === type && !s.multi && s.createdAt > Date.now() - N_FRESH_MS).slice(0, N_TIMES_MAX) : [];
      const aStats = event ? chosenAverages(session) : [];
      const mPbs = new Map(toldRef.current.map((t) => [t.id, t.sPbs !== "[]" && !isHeld(t.id)]));
      const own = toldRef.current.find((t) => t.sPbs !== "[]" && isHeld(t.id))?.before ?? ownRef.current;
      return {
        event,
        type,
        // The PB is one with WCA scrambles: beside other times it would mislead.
        best: own?.event === event && isOfficialScramble(type ? { scrambleType: type } : {}) ? own.history.bests.single : null,
        log: aNewest.map((s) => ({ id: s.id, ms: s.timeMs, pen: s.penalty, bPb: mPbs.get(s.id) ?? false, aAvg: averagesAt(aStats, data.solves, data.solves.indexOf(s)), scramble: s.scramble || null })).reverse(),
        aStats,
        scramble: null,
      };
    },
  };
}
