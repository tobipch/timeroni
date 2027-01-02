"use client";
import { useState } from "react";
import { PuzzleIcon } from "@/components/PuzzleIcon";
import { S_PRIMARY } from "@/components/tools/RoomParts";
import { A_TIMED_EVENTS, getEvent, type EventId } from "@/lib/scramble/events";

export interface EventSheetTexts {
  /** Before and after an event is picked. */
  hint: string;
  pickedHint: string;
  pick: string;
  switchTo: (sName: string) => string;
}

/** Pick the event for everyone in a room (Cube Battle, Manchester Prestige); the round starts over, so it takes a second tap. */
export function EventSheet({ t, sEvent, sTestId, onSwitch }: { t: EventSheetTexts; sEvent: EventId; sTestId: string; onSwitch: (event: EventId) => void }) {
  const [picked, setPicked] = useState<EventId | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Event" data-testid={sTestId}>
        {A_TIMED_EVENTS.map((e) => {
          const bOn = e.id === (picked ?? sEvent);
          return (
            <button key={e.id} type="button" aria-pressed={bOn} className={`flex h-12 min-w-0 items-center gap-2.5 rounded-[14px] px-3 font-semibold ${bOn ? "bg-fg text-bg" : "bg-surface-2"}`} onClick={() => setPicked(e.id === sEvent ? null : e.id)}>
              <PuzzleIcon event={e.id} nSize={22} />
              <span className="truncate">{e.name}</span>
            </button>
          );
        })}
      </div>
      <div className="sticky bottom-0 -mx-4 bg-surface px-4 pt-2">
        <p className="mb-2 text-center text-sm text-muted">{picked ? t.pickedHint : t.hint}</p>
        <button type="button" className={S_PRIMARY} disabled={!picked} onClick={() => picked && onSwitch(picked)}>
          {picked ? t.switchTo(getEvent(picked).name) : t.pick}
        </button>
      </div>
    </div>
  );
}
