"use client";
import { useRef, useState } from "react";
import { callWeekly, loadOpenAttempt, saveOpenAttempt, type OpenAttempt, type WeeklyProblem } from "@/lib/weekly/client";
import type { WeeklyEventState, WeeklyRequest } from "@/lib/weekly/protocol";
import type { WeeklyEventId } from "@/lib/weekly/rules";

/** One event of a week as the server has it, and the open attempt as this device has it (event page and normal timer). */
export function useWeeklyEvent(nWeek: number, event: WeeklyEventId, initial: WeeklyEventState | null = null) {
  const [state, setState] = useState(initial);
  const [open, setOpenState] = useState<OpenAttempt | null>(() => (initial?.open ? loadOpenAttempt(nWeek, event, initial.open.n) : null));
  const [problem, setProblem] = useState<WeeklyProblem | null>(null);
  const [bBusy, setBusy] = useState(false);
  /** Server clock minus this device's clock (the FMC hour). */
  const [nClockOffset, setClockOffset] = useState(0);
  const openRef = useRef(open);

  const setOpen = (next: OpenAttempt | null) => {
    openRef.current = next;
    setOpenState(next);
  };
  /** Kept on the device: a reload goes on with the same attempt. */
  const keep = (patch: Partial<OpenAttempt>) => {
    if (!openRef.current) return;
    setOpen({ ...openRef.current, ...patch });
    saveOpenAttempt(event, openRef.current);
  };
  const show = (next: WeeklyEventState) => {
    setClockOffset(next.nNow - Date.now());
    setState(next);
    setProblem(null);
    setOpen(next.open ? loadOpenAttempt(nWeek, event, next.open.n) : null);
    if (!next.open) saveOpenAttempt(event, null);
  };
  const send = async (request: WeeklyRequest & { action: "event" | "start" | "result" }): Promise<WeeklyEventState | null> => {
    setBusy(true);
    const answer = await callWeekly(request);
    setBusy(false);
    if (answer.bOk) {
      show(answer.state);
      return answer.state;
    }
    setProblem(answer.code);
    // Somewhere else the event went on, or the week ended while the page was open: show how it stands now.
    if (answer.code === "changed" || answer.code === "over") {
      const now = await callWeekly({ action: "event", week: nWeek, event });
      if (now.bOk) show(now.state);
      setProblem(answer.code);
    }
    return null;
  };
  return {
    state,
    open,
    problem,
    bBusy,
    nClockOffset,
    /** The open attempt as it is right now, for handlers. */
    openNow: () => openRef.current,
    keep,
    send,
    clearProblem: () => setProblem(null),
  };
}
