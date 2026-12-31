"use client";
import { useEffect, useState } from "react";
import { sessionsRead } from "@/components/tools/SaveToSession";
import { getDataStore } from "@/lib/data/client";
import { loadSaveChoice, targetSession } from "@/lib/data/saveTimes";
import { baseFor, eventHistory, type EventHistory } from "@/lib/play/history";
import type { Base, Fair } from "@/lib/play/game";
import { isOfficialScramble } from "@/lib/records/records";
import { useRecords } from "@/lib/records/client";
import type { EventId } from "@/lib/scramble/events";
import { effectiveMs } from "@/lib/stats/average";

export interface OwnHistory {
  event: EventId;
  history: EventHistory;
  /** Values of the session the solves go to, oldest first (the running ao5 and ao12). */
  aTail: number[];
}

/** Every solve of the event with a competition scramble, session by session. */
async function readHistory(event: EventId): Promise<OwnHistory> {
  const store = getDataStore();
  await sessionsRead(store);
  const { sessions, activeSession } = store.getSnapshot();
  const { bOn, mSessions } = loadSaveChoice("playground");
  const sTarget = bOn ? targetSession(sessions, activeSession, event, mSessions[event])?.id : undefined;
  const aSessions = [];
  let aTail: number[] = [];
  for (const session of sessions) {
    // A playground session changes its event as it likes, the others have one.
    if (session.deleted || session.type === "timeronly" || (session.event !== event && session.type !== "playground")) continue;
    const aSolves = (await store.getSessionSolves(session.id)).filter((s) => !s.deleted && s.event === event && isOfficialScramble(s));
    aSessions.push(aSolves);
    if (session.id === sTarget) aTail = aSolves.slice(-12).map(effectiveMs);
  }
  return { event, history: eventHistory(aSessions, Date.now()), aTail };
}

/** What this device knows about the event; null while it is being read. */
export function useEventHistory(event: EventId | null): OwnHistory | null {
  const [own, setOwn] = useState<OwnHistory | null>(null);
  useEffect(() => {
    if (!event) return;
    let bCancelled = false;
    readHistory(event).then(
      (next) => {
        if (!bCancelled) setOwn(next);
      },
      (cause: unknown) => {
        getDataStore().logError("Playground history", String(cause));
        // Unknown: no PBs are sent, and a fair race asks for the usual time.
        if (!bCancelled) setOwn({ event, history: eventHistory([], 0), aTail: [] });
      },
    );
    return () => {
      bCancelled = true;
    };
  }, [event]);
  return own?.event === event ? own : null;
}

/** The own number for a fair race: undefined while it is being read, null = unknown (it is typed in). */
export function useBase(event: EventId | null, fair: Fair): Base | null | undefined {
  const own = useEventHistory(event);
  const records = useRecords();
  if (!own || !event) return undefined;
  return baseFor(fair, own.history, records?.personal?.[event]?.average);
}
