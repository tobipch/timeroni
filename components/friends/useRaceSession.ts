"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { sessionsRead } from "@/components/tools/SaveToSession";
import { getDataStore, useData } from "@/lib/data/client";
import type { Session } from "@/lib/db/schema";
import { fitsRace, raceSessions, S_TEMPORARY, suggestedSession } from "@/lib/play/raceSession";
import { eventName } from "@/lib/play/texts";
import type { EventId } from "@/lib/scramble/events";
import { getSettings } from "@/lib/settings/settings";

interface Temporary {
  sId: string;
  nSolves: number;
}

/**
 * The session of a race (or the Weekly Competition) on the timer: it is opened when the race starts (`bPlays`), and the one before comes back at its
 * end. A temporary one is a normal session from its first solve on, so nothing is lost; afterwards it is asked what to
 * do with it, and without an answer it stays.
 */
export function useRaceSession(event: EventId, sChosen: string, bPlays: boolean, sName = `Race ${eventName(event)}`) {
  const data = useData();
  const active = data.activeSession;
  /** Where the race runs; null = it does not, or not yet. */
  const [sRace, setRaceState] = useState<string | null>(null);
  const raceRef = useRef<string | null>(null);
  const beforeRef = useRef<string | null>(null);
  const tempRef = useRef<string | null>(null);
  const [temp, setTemp] = useState<Temporary | null>(null);
  const [bBusy, setBusy] = useState(false);
  /** One after the other, also when a race ends while its session is still being opened. */
  const chainRef = useRef<Promise<void>>(Promise.resolve());

  const setRace = (sId: string | null) => {
    raceRef.current = sId;
    setRaceState(sId);
  };
  const isThere = (sId: string | null): sId is string => getDataStore().getSnapshot().sessions.some((s) => s.id === sId && !s.deleted && fitsRace(s, event));

  const enter = useEffectEvent(async () => {
    const store = getDataStore();
    await sessionsRead(store);
    let sId = tempRef.current ?? sChosen;
    if (!isThere(sId)) {
      const created = await store.createSession({ name: sName, event, type: "standard" });
      // The store has shown why; the race can be left.
      if (!created) return;
      sId = created.id;
      tempRef.current = sId;
    }
    beforeRef.current = store.getSnapshot().activeSession?.id ?? null;
    await store.setActiveSession(sId);
    setRace(sId);
  });
  const leave = useEffectEvent(async () => {
    const store = getDataStore();
    const sWas = raceRef.current;
    const sBefore = beforeRef.current;
    setRace(null);
    // Somebody who changed the session in the race stays there.
    if (sWas && sBefore && sBefore !== sWas && store.getSnapshot().activeSession?.id === sWas) await store.setActiveSession(sBefore);
    const sTemp = tempRef.current;
    if (!sTemp) return;
    const nSolves = isThere(sTemp) ? (await store.getSessionSolves(sTemp)).filter((s) => !s.deleted).length : 0;
    if (nSolves > 0) return setTemp({ sId: sTemp, nSolves });
    tempRef.current = null;
    setTemp(null);
    await store.deleteSession(sTemp);
  });
  useEffect(() => {
    if (!bPlays) return;
    const queue = (what: () => Promise<void>) => {
      setBusy(true);
      const next = chainRef.current.then(what).catch((cause: unknown) => getDataStore().logError("Race session", String(cause)));
      chainRef.current = next;
      void next.then(() => {
        if (chainRef.current === next) setBusy(false);
      });
    };
    queue(() => enter());
    return () => queue(() => leave());
  }, [bPlays]);

  // Another session of the event in the middle of the race: it goes on there.
  const bElsewhere = bPlays && sRace !== null && active !== null && active.id !== sRace;
  const sAdopt = bElsewhere && fitsRace(active, event) ? active.id : null;
  if (sAdopt) setRaceState(sAdopt);
  useEffect(() => {
    if (!sRace || !raceRef.current || raceRef.current === sRace) return;
    raceRef.current = sRace;
    beforeRef.current = null;
  }, [sRace]);

  const aOthers = raceSessions(data.sessions, event).filter((s) => s.id !== temp?.sId);
  const sMoveTo = suggestedSession(aOthers, active?.id ?? null, getSettings().aRecentSessionIds, event);
  const settle = async (how: "move" | "trash"): Promise<boolean> => {
    if (!temp) return false;
    const store = getDataStore();
    const bOk = how === "move" ? (await store.mergeSessions(sMoveTo, [temp.sId])) !== null : await store.deleteSession(temp.sId);
    if (bOk) {
      tempRef.current = null;
      setTemp(null);
    }
    return bOk;
  };

  return {
    /** The timer is in the race's session. */
    bReady: sRace !== null && active?.id === sRace,
    /** Nothing is being opened or put back. */
    bAtRest: sRace === null && !bBusy,
    /** A session that does not fit was opened during the race. */
    stray: bElsewhere && !sAdopt ? active : null,
    backToRace: () => {
      if (sRace) void getDataStore().setActiveSession(sRace);
    },
    /** The temporary session after the race, with at least one solve. */
    temp: bPlays ? null : temp,
    moveTo: sMoveTo === S_TEMPORARY ? null : (aOthers.find((s) => s.id === sMoveTo) as Session),
    move: () => settle("move"),
    trash: () => settle("trash"),
    /** It stays as a session of its own. */
    keep: () => {
      tempRef.current = null;
      setTemp(null);
    },
  };
}
