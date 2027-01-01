"use client";
import { useEffect, useState } from "react";
import { sessionsRead } from "@/components/tools/SaveToSession";
import { getDataStore } from "@/lib/data/client";
import { loadSaveChoice, targetSession, type SaveTool } from "@/lib/data/saveTimes";
import { baseFor, eventHistory } from "@/lib/play/history";
import { sinceSlip, type OwnHistory } from "@/lib/play/ownSolves";
import type { Base, Fair } from "@/lib/play/game";
import { isOfficialScramble } from "@/lib/records/records";
import { useRecords } from "@/lib/records/client";
import type { Solve } from "@/lib/db/schema";
import type { EventId } from "@/lib/scramble/events";
import { effectiveMs } from "@/lib/stats/average";

/** Which session the solves go to: the timer's (`sSessionId`) or the one a tool saves to. */
interface Target {
  sSessionId?: string | undefined;
  tool?: SaveTool | undefined;
}

/** Every solve of the event with a competition scramble, session by session. */
async function readHistory(event: EventId, { sSessionId, tool }: Target): Promise<OwnHistory> {
  const store = getDataStore();
  await sessionsRead(store);
  const { sessions, activeSession } = store.getSnapshot();
  const choice = tool && loadSaveChoice(tool);
  const sTarget = sSessionId ?? (choice?.bOn ? targetSession(sessions, activeSession, event, choice.mSessions[event])?.id : undefined);
  const aSessions = [];
  let aTail: Solve[] = [];
  for (const session of sessions) {
    // A playground session changes its event as it likes, the others have one.
    if (session.deleted || session.type === "timeronly" || (session.event !== event && session.type !== "playground")) continue;
    const aSolves = (await store.getSessionSolves(session.id)).filter((s) => !s.deleted && s.event === event && isOfficialScramble(s));
    aSessions.push(aSolves);
    if (session.id === sTarget) aTail = aSolves.slice(-12);
  }
  return { event, history: eventHistory(aSessions, Date.now()), aTail: aTail.map(effectiveMs), nSinceSlip: sinceSlip(aTail, aSessions.flat()) };
}

/** What this device knows about the event; null while it is being read. Another `nVersion` reads it again. */
export function useEventHistory(event: EventId | null, { sSessionId, tool }: Target = {}, nVersion = 0): OwnHistory | null {
  const [own, setOwn] = useState<OwnHistory | null>(null);
  useEffect(() => {
    if (!event) return;
    let bCancelled = false;
    readHistory(event, { sSessionId, tool }).then(
      (next) => {
        if (!bCancelled) setOwn(next);
      },
      (cause: unknown) => {
        getDataStore().logError("Event history", String(cause));
        // Unknown: no PBs are sent, and a fair race asks for the usual time.
        if (!bCancelled) setOwn({ event, history: eventHistory([], 0), aTail: [], nSinceSlip: Infinity });
      },
    );
    return () => {
      bCancelled = true;
    };
  }, [event, sSessionId, tool, nVersion]);
  return own?.event === event ? own : null;
}

/** The own number for a fair race: undefined while it is being read, null = unknown (it is typed in). */
export function useBase(event: EventId | null, fair: Fair): Base | null | undefined {
  const own = useEventHistory(event);
  const records = useRecords();
  if (!own || !event) return undefined;
  return baseFor(fair, own.history, records?.personal?.[event]?.average);
}
