"use client";
import { useEffect, useRef, useState } from "react";
import { getSettings, updateSettings } from "@/lib/settings/settings";

const N_TAPS = 13;
/** A longer pause between two taps starts the count again. */
const N_MAX_PAUSE_MS = 1000;
const N_NOTE_MS = 3000;

/** Title of Settings > About. Hidden: 13 quick taps on it switch the easter egg "13 Sterne" on or off. */
export function StarsTitle({ sTitle, sClassName }: { sTitle: string; sClassName: string }) {
  const tapsRef = useRef({ n: 0, nLastAt: 0 });
  const [note, setNote] = useState<{ bOn: boolean } | null>(null);
  useEffect(() => {
    if (!note) return;
    const id = window.setTimeout(() => setNote(null), N_NOTE_MS);
    return () => window.clearTimeout(id);
  }, [note]);

  const tap = (nAt: number) => {
    const taps = tapsRef.current;
    taps.n = nAt - taps.nLastAt > N_MAX_PAUSE_MS ? 1 : taps.n + 1;
    taps.nLastAt = nAt;
    if (taps.n < N_TAPS) return;
    taps.n = 0;
    const bOn = !getSettings().bThirteenStars;
    updateSettings({ bThirteenStars: bOn });
    setNote({ bOn });
  };
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h1 className={`${sClassName} touch-manipulation select-none`} onClick={(e) => tap(e.timeStamp)}>
        {sTitle}
      </h1>
      <span role="status" className="text-sm text-muted">
        {note && `13 Sterne ${note.bOn ? "on" : "off"}`}
      </span>
    </div>
  );
}
