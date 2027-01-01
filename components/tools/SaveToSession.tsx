"use client";
import { useState } from "react";
import { getDataStore, useData } from "@/lib/data/client";
import type { DataStore, NewSolveInput } from "@/lib/data/dataStore";
import type { Solve } from "@/lib/db/schema";
import { loadSaveChoice, S_NEW_SESSION, sessionsFor, storeSaveChoice, targetSession, type SaveChoice, type SaveTool } from "@/lib/data/saveTimes";
import { getEvent, type EventId } from "@/lib/scramble/events";

/* Own results of a tool into a normal session ("Add to my session"): Cube Battle, Weekly Competition, Battle royale, races between friends. */

const M_TOOL_NAME: Record<SaveTool, string> = { battle: "Cube Battle", weekly: "Weekly", playground: "Battle royale", race: "Race" };
const newName = (tool: SaveTool, sEvent: EventId): string => `${M_TOOL_NAME[tool]} ${getEvent(sEvent).name}`;

/** Right after a reload the sessions may not be read yet; without them a new session would be made. */
export function sessionsRead(store: DataStore): Promise<void> {
  return new Promise((resolve) => {
    if (store.getSnapshot().status !== "loading") return resolve();
    const unsubscribe = store.subscribe(() => {
      if (store.getSnapshot().status === "loading") return;
      unsubscribe();
      resolve();
    });
  });
}

/** The choice of this device, and saving a result (does nothing while it is off). */
export function useSaveToSession(tool: SaveTool) {
  const [choice, setChoice] = useState<SaveChoice>(() => loadSaveChoice(tool));
  const [sStatus, setStatus] = useState<string | null>(null);
  const change = (next: SaveChoice) => {
    setChoice(next);
    storeSaveChoice(tool, next);
    setStatus(null);
  };
  /** The saved solve; null = saving is off or it failed. */
  const save = async (sEvent: EventId, input: NewSolveInput): Promise<Solve | null> => {
    if (!choice.bOn) return null;
    const store = getDataStore();
    await sessionsRead(store);
    const snap = store.getSnapshot();
    let target = targetSession(snap.sessions, snap.activeSession, sEvent, choice.mSessions[sEvent]);
    if (!target) {
      target = await store.createSession({ name: newName(tool, sEvent), event: sEvent, type: "standard" });
      if (!target) {
        setStatus("Could not create the session.");
        return null;
      }
      // A race looks for a fitting session every time (and finds this one).
      if (tool !== "race") change({ ...choice, mSessions: { ...choice.mSessions, [sEvent]: target.id } });
    }
    const saved = await store.addSolve(input, target.id);
    setStatus(saved?.bSaved ? `Saved to ${target.name}.` : "Not saved yet: it is retried (see the banner).");
    return saved?.solve ?? null;
  };
  return { choice, change, sStatus, save };
}

interface SelectProps {
  tool: SaveTool;
  sEvent: EventId;
  choice: SaveChoice;
  onChoice: (c: SaveChoice) => void;
  sClassName: string;
}

/** Which session this event's results go to (per device and event). */
export function SessionSelect({ tool, sEvent, choice, onChoice, sClassName }: SelectProps) {
  const data = useData();
  const target = targetSession(data.sessions, data.activeSession, sEvent, choice.mSessions[sEvent]);
  return (
    <select
      aria-label="Session for my times"
      className={sClassName}
      value={target?.id ?? S_NEW_SESSION}
      onChange={(e) => onChoice({ ...choice, mSessions: { ...choice.mSessions, [sEvent]: e.target.value } })}
    >
      {sessionsFor(data.sessions, sEvent).map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
      <option value={S_NEW_SESSION}>New: {newName(tool, sEvent)}</option>
    </select>
  );
}
