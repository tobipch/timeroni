"use client";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { isChristmasDue, markChristmasShown } from "@/lib/christmas/christmas";

// Loaded only on the day itself.
const ChristmasPopup = dynamic(() => import("./ChristmasPopup").then((m) => m.ChristmasPopup), { ssr: false });

const N_CHECK_MS = 1000;

/** The timer waits for a first touch: no attempt, no fresh result, no other dialog. */
export function isTimerIdle(): boolean {
  return document.querySelector("[data-testid=timer-root][data-phase=idle]:not([data-loading])") !== null && document.querySelector("dialog[open], [aria-modal='true']") === null;
}

/** Christmas popup on the timer screen (user request 2026-12-25), once per device and year. */
export function ChristmasGate() {
  const bTimer = usePathname() === "/";
  const [bShow, setShow] = useState(false);
  useEffect(() => {
    if (!bTimer || bShow || !isChristmasDue(new Date())) return;
    const id = window.setInterval(() => {
      const now = new Date();
      // Not due any more: another tab showed it, or the day is over.
      if (!isChristmasDue(now)) window.clearInterval(id);
      else if (isTimerIdle()) {
        window.clearInterval(id);
        setShow(true);
      }
    }, N_CHECK_MS);
    return () => window.clearInterval(id);
  }, [bTimer, bShow]);

  const onOpen = useCallback(() => markChristmasShown(new Date()), []);
  const onClose = useCallback(() => setShow(false), []);
  return bShow && bTimer ? <ChristmasPopup canOpen={isTimerIdle} onOpen={onOpen} onClose={onClose} /> : null;
}
