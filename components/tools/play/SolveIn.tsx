"use client";
import { useState } from "react";
import { useData } from "@/lib/data/client";
import { raceSessions, S_TEMPORARY, suggestedSession } from "@/lib/play/raceSession";
import type { EventId } from "@/lib/scramble/events";
import { getSettings } from "@/lib/settings/settings";

/** The session a race goes to: suggested until another one is picked for this event. */
export function useSolveIn(event: EventId): { sSession: string; pick: (sId: string) => void } {
  const data = useData();
  const [picked, setPicked] = useState<{ event: EventId; sId: string } | null>(null);
  const sSession = picked?.event === event ? picked.sId : suggestedSession(data.sessions, data.activeSession?.id ?? null, getSettings().aRecentSessionIds, event);
  return { sSession, pick: (sId) => setPicked({ event, sId }) };
}

/** "Solve in": the fitting sessions, or a temporary one. */
export function SolveIn({ event, sSession, onPick, sClassName }: { event: EventId; sSession: string; onPick: (sId: string) => void; sClassName: string }) {
  const { sessions } = useData();
  return (
    <select aria-label="Solve in" className={sClassName} value={sSession} onChange={(e) => onPick(e.target.value)}>
      {raceSessions(sessions, event).map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
      <option value={S_TEMPORARY}>Temporary session</option>
    </select>
  );
}
